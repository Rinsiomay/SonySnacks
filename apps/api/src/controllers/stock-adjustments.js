import { HttpException } from '../exceptions/http-exception.js';
import { businessDateToday } from '../utils/business-date.js';
import { findReplay, hashRequest, saveResult } from '../utils/idempotency.js';

// Penyesuaian stok (FS-10, kontrak §3 "Penyesuaian stok"). Satu transaksi database:
// kunci produk, idempotensi, cek stok, transaksi PS-### + satu item + satu mutasi,
// stok baru = counted_stock, dan hasil idempotensi. Transaksi lama tidak disentuh.
export function createStockAdjustmentController({ prisma }) {
    return {
        async create(req, res, next) {
            try {
                const productId = req.validatedParams.id;
                const {
                    counted_stock: counted, reason, expected_stock_before: expected, note: rawNote,
                } = req.validatedBody;
                const note = rawNote ? rawNote : null;
                const userId = req.user.id;
                const idem = {
                    userId,
                    operation: `stock-adjustments:${productId}`,
                    requestKey: req.idempotencyKey,
                    requestHash: hashRequest({ counted_stock: counted, reason, expected_stock_before: expected, note }),
                };

                const result = await prisma.$transaction(async (tx) => {
                    // Kunci produk dulu: permintaan identik yang bersamaan menunggu di sini,
                    // lalu mendapat respons tersimpan.
                    const products = await tx.$queryRaw`
                        SELECT id, sku, name, unit, stock, purchase_price, active FROM products
                        WHERE id = ${productId}::uuid FOR UPDATE`;
                    // Hasil tersimpan diulang sebelum cek arsip: kiriman ulang yang sudah tercatat tetap
                    // sukses walau produknya diarsipkan sesudahnya (kontrak §1).
                    const replay = await findReplay(tx, idem);
                    if (replay) return replay;

                    // Produk nonaktif diperlakukan sama seperti produk tidak ada (keputusan pemilik kontrak).
                    if (products.length === 0 || !products[0].active) {
                        throw new HttpException({
                            status: 404, title: 'Not Found', code: 'NOT_FOUND', detail: 'Produk tidak ditemukan.',
                        });
                    }
                    const product = products[0];

                    if (product.stock !== expected) {
                        throw new HttpException({
                            status: 409, title: 'Conflict', code: 'PREVIEW_CHANGED',
                            detail: `Stok ${product.name} berubah menjadi ${product.stock} ${product.unit}. Periksa ulang hasil hitung.`,
                            errors: [{
                                path: '/expected_stock_before',
                                message: `Stok tercatat sekarang ${product.stock} ${product.unit}.`,
                                current_stock: product.stock,
                            }],
                        });
                    }
                    if (counted === product.stock) {
                        throw new HttpException({
                            status: 422, title: 'Unprocessable Entity', code: 'NO_CHANGES',
                            detail: 'Jumlah hitung sama dengan stok tercatat, tidak ada yang disesuaikan.',
                            errors: [{ path: '/counted_stock', message: 'Jumlah hitung sama dengan stok tercatat.' }],
                        });
                    }

                    // Nomor PS-### berurutan; kunci advisory mencegah dua penyesuaian mendapat nomor sama.
                    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('transactions_number_penyesuaian_stok'))::text AS locked`;
                    const [{ next: nextNumber }] = await tx.$queryRaw`
                        SELECT (COALESCE(MAX(substring(number FROM 4)::int), 0) + 1)::int AS next
                        FROM transactions WHERE type = 'penyesuaian_stok'`;
                    const number = `PS-${String(nextNumber).padStart(3, '0')}`;

                    const delta = counted - product.stock;
                    const quantity = Math.abs(delta);
                    const { ymd, date } = businessDateToday();

                    const trx = await tx.transaction.create({
                        data: {
                            number,
                            type: 'penyesuaian_stok',
                            adjustmentReason: reason,
                            date,
                            channel: 'dashboard',
                            note,
                            recordedBy: userId,
                            items: {
                                create: {
                                    productId,
                                    productName: product.name,
                                    quantity,
                                    unit: product.unit,
                                    purchasePrice: product.purchase_price,
                                },
                            },
                        },
                        include: { items: true },
                    });
                    const item = trx.items[0];
                    await tx.product.update({ where: { id: productId }, data: { stock: counted } });
                    await tx.stockMovement.create({
                        data: {
                            transactionId: trx.id,
                            transactionItemId: item.id,
                            direction: delta > 0 ? 'in' : 'out',
                            quantity,
                            stockBefore: product.stock,
                            stockAfter: counted,
                            createdBy: userId,
                        },
                    });

                    // TransactionDetail jenis penyesuaian_stok (kontrak §7).
                    const stockChange = { before: product.stock, after: counted };
                    const body = {
                        id: trx.id,
                        number: trx.number,
                        type: trx.type,
                        transaction_date: ymd,
                        created_at: trx.createdAt.toISOString(),
                        recorded_by: { id: userId, name: req.user.name },
                        revision: trx.revision,
                        buyer: null,
                        source: null,
                        channel: trx.channel,
                        note: trx.note,
                        adjustment_reason: trx.adjustmentReason,
                        items: [{
                            id: item.id,
                            product_id: productId,
                            name: item.productName,
                            sku: product.sku,
                            unit: item.unit,
                            quantity: item.quantity,
                            purchase_price: String(item.purchasePrice),
                            stock_change: stockChange,
                            original_stock_change: stockChange,
                        }],
                        discount: null,
                        totals: null,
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
