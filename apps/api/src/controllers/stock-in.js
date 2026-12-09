import { HttpException } from '../exceptions/http-exception.js';
import { businessDateToday } from '../utils/business-date.js';
import { findReplay, hashRequest, lockIdempotencyKey, saveResult } from '../utils/idempotency.js';

// Barang masuk manual dari pabrik (FS-04, kontrak §5 / PRD FR-05). Satu transaksi
// database: idempotensi, kunci produk, BM-### + item + mutasi, stok baru, hasil idempotensi.
export function createStockInController({ prisma }) {
    return {
        async create(req, res, next) {
            try {
                const input = req.validatedBody;
                const userId = req.user.id;
                const note = input.note ? input.note : null;
                const { ymd: today } = businessDateToday();
                if (input.transaction_date > today) {
                    throw new HttpException({
                        status: 422, 
                        title: 'Unprocessable Entity', 
                        code: 'VALIDATION_ERROR',
                        detail: 'Tanggal transaksi tidak boleh di masa depan.',
                        errors: [{ 
                            path: '/transaction_date', 
                            message: 'Pilih tanggal hari ini atau sebelumnya.' 
                        }],
                    });
                }

                const idem = {
                    userId, operation: 'stock-in', requestKey: req.idempotencyKey,
                    requestHash: hashRequest({
                        product_id: input.product_id, 
                        quantity: input.quantity,
                        transaction_date: input.transaction_date, 
                        note,
                    }),
                };

                const result = await prisma.$transaction(async (tx) => {
                    await lockIdempotencyKey(tx, idem);
                    const replay = await findReplay(tx, idem);
                    if (replay) return replay;

                    const rows = await tx.$queryRaw`
                        SELECT id, sku, name, unit, stock, purchase_price, active FROM products
                        WHERE id = ${input.product_id}::uuid FOR UPDATE`;
                    if (rows.length === 0 || !rows[0].active) {
                        throw new HttpException({
                            status: 404, title: 'Not Found', code: 'NOT_FOUND', detail: 'Produk tidak ditemukan.',
                        });
                    }
                    const product = rows[0];
                    if (product.stock + input.quantity > 2147483647) {
                        throw new HttpException({
                            status: 422, 
                            title: 'Unprocessable Entity', 
                            code: 'VALIDATION_ERROR',
                            detail: 'Stok melebihi batas maksimum.',
                            errors: [{ 
                                path: '/quantity', 
                                message: 'Jumlah membuat stok melewati batas 2.147.483.647.' 
                            }],
                        });
                    }

                    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('transactions_number_barang_masuk'))::text AS locked`;
                    const [{ next: nextNumber }] = await tx.$queryRaw`
                        SELECT (COALESCE(MAX(substring(number FROM 4)::int), 0) + 1)::int AS next
                        FROM transactions WHERE type = 'barang_masuk'`;
                    const number = `BM-${String(nextNumber).padStart(3, '0')}`;

                    const stockAfter = product.stock + input.quantity;
                    const trx = await tx.transaction.create({
                        data: {
                            number, 
                            type: 'barang_masuk',
                            date: new Date(`${input.transaction_date}T00:00:00Z`),
                            stockInSource: 'pabrik', 
                            channel: 'dashboard', 
                            note, 
                            recordedBy: userId,
                            items: {
                                create: {
                                    productId: product.id, productName: product.name,
                                    quantity: input.quantity, unit: product.unit, purchasePrice: product.purchase_price,
                                },
                            },
                        },
                        include: { items: true },
                    });
                    const item = trx.items[0];
                    await tx.product.update({ where: { id: product.id }, data: { stock: stockAfter } });
                    await tx.stockMovement.create({
                        data: {
                            transactionId: trx.id, 
                            transactionItemId: item.id, 
                            direction: 'in',
                            quantity: input.quantity, 
                            stockBefore: product.stock, 
                            stockAfter, 
                            createdBy: userId,
                        },
                    });

                    // TransactionDetail jenis barang_masuk (kontrak §7): tanpa diskon/totals.
                    const stockChange = { before: product.stock, after: stockAfter };
                    const body = {
                        id: trx.id, 
                        number: trx.number, 
                        type: trx.type,
                        transaction_date: input.transaction_date, 
                        created_at: trx.createdAt.toISOString(),
                        recorded_by: { 
                            id: userId, 
                            name: req.user.name 
                        }, 
                        revision: trx.revision,
                        buyer: null, 
                        source: 'pabrik', 
                        channel: trx.channel, 
                        note: trx.note,
                        items: [{
                            id: item.id, 
                            product_id: product.id, 
                            name: item.productName, 
                            sku: product.sku,
                            unit: item.unit, 
                            quantity: item.quantity,
                            purchase_price: String(item.purchasePrice),
                            stock_change: stockChange, 
                            original_stock_change: stockChange,
                        }],
                        discount: null, totals: null,
                    };
                    await saveResult(tx, { ...idem, status: 201, body });
                    return { status: 201, body };
                });
                return res.status(result.status).json(result.body);
            } catch (err) {
                return next(err);
            }
        },
    };
}