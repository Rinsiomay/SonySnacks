import { HttpException } from '../exceptions/http-exception.js';
import { businessDateToday } from '../utils/business-date.js';
import { findReplay, hashRequest, lockIdempotencyKey, saveResult } from '../utils/idempotency.js';

// Barang masuk manual dari pabrik (FS-04, kontrak §5 / PRD FR-05). Satu penerimaan = satu transaksi
// berisi satu atau beberapa item, dibukukan atomik: semua item tersimpan atau tidak ada yang berubah.
// Dipakai bersama oleh POST /stock-in (dashboard) dan bot WhatsApp (FS-08, kontrak §12 butir 5),
// supaya aturan pembukuan barang masuk hanya ada di satu tempat.

const MAX_STOCK = 2147483647;

// errors: [{ path, message }]; detail merangkum semua pesan supaya bot bisa menyampaikannya apa adanya.
function invalid(errors) {
    return new HttpException({
        status: 422,
        title: 'Unprocessable Entity',
        code: 'VALIDATION_ERROR',
        detail: [...new Set(errors.map((e) => e.message))].join(' '),
        errors,
    });
}

// Aturan yang bisa diperiksa tanpa database: tanggal dan produk yang muncul dua kali.
function assertBatch(items, transactionDate) {
    const errors = [];
    if (transactionDate > businessDateToday().ymd) {
        errors.push({ path: '/transaction_date', message: 'Tanggal transaksi tidak boleh di masa depan.' });
    }
    const seen = new Set();
    items.forEach((item, index) => {
        if (seen.has(item.product_id)) {
            errors.push({ path: `/items/${index}/product_id`, message: 'Produk ini sudah ada di penerimaan ini.' });
        }
        seen.add(item.product_id);
    });
    if (errors.length) throw invalid(errors);
}

// Semua item bermasalah dilaporkan sekaligus, supaya pengelola memperbaiki batch dalam satu kali jalan.
function assertProducts(items, products) {
    const errors = items.flatMap((item, index) => {
        const product = products.get(item.product_id);
        if (!product) return [{ path: `/items/${index}/product_id`, message: 'Produk tidak ditemukan. Pilih produk lain.' }];
        if (!product.active) {
            return [{ path: `/items/${index}/product_id`, message: `Produk ${product.name} sudah diarsipkan. Pilih produk lain.` }];
        }
        if (product.stock + item.quantity > MAX_STOCK) {
            return [{ path: `/items/${index}/quantity`, message: `Jumlah ${product.name} membuat stok melewati batas 2.147.483.647.` }];
        }
        return [];
    });
    if (errors.length) throw invalid(errors);
}

// items: [{ product_id, quantity }] dengan product_id huruf kecil. Mengembalikan { status, body }.
export async function bookStockIn(prisma, {
    recorder, items: rawItems, transactionDate, note: rawNote, channel, operation, requestKey,
}) {
    const userId = recorder.id;
    const note = rawNote ? rawNote : null;
    // Urutan key tetap: dasar hash idempotensi.
    const items = rawItems.map(({ product_id, quantity }) => ({ product_id, quantity }));
    assertBatch(items, transactionDate);
    const idem = {
        userId, operation, requestKey,
        requestHash: hashRequest({ items, transaction_date: transactionDate, note }),
    };
    return prisma.$transaction(async (tx) => {
        await lockIdempotencyKey(tx, idem);
        const replay = await findReplay(tx, idem);
        if (replay) return replay;
        // Dikunci urut ID, sama dengan penjualan, supaya batch yang bersamaan tidak saling mengunci.
        const rows = await tx.$queryRaw`
            SELECT id, sku, name, unit, stock, purchase_price, active FROM products
            WHERE id = ANY(${items.map((item) => item.product_id)}::uuid[]) ORDER BY id FOR UPDATE`;
        const products = new Map(rows.map((row) => [row.id, row]));
        assertProducts(items, products);

        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('transactions_number_barang_masuk'))::text AS locked`;
        const [{ next: nextNumber }] = await tx.$queryRaw`
            SELECT (COALESCE(MAX(substring(number FROM 4)::int), 0) + 1)::int AS next
            FROM transactions WHERE type = 'barang_masuk'`;
        const trx = await tx.transaction.create({
            data: {
                number: `BM-${String(nextNumber).padStart(3, '0')}`,
                type: 'barang_masuk',
                date: new Date(`${transactionDate}T00:00:00Z`),
                stockInSource: 'pabrik',
                channel,
                note,
                recordedBy: userId,
                items: {
                    create: items.map(({ product_id, quantity }) => {
                        const product = products.get(product_id);
                        return {
                            productId: product.id, productName: product.name,
                            quantity, unit: product.unit, purchasePrice: product.purchase_price,
                        };
                    }),
                },
            },
            include: { items: true },
        });
        const itemByProduct = new Map(trx.items.map((item) => [item.productId, item]));
        // Satu query untuk semua stok dan satu untuk semua mutasi: kiriman truk bisa berisi puluhan item.
        await tx.$executeRaw`
            UPDATE products AS p SET stock = p.stock + i.quantity, updated_at = now()
            FROM transaction_items AS i WHERE i.transaction_id = ${trx.id}::uuid AND i.product_id = p.id`;
        await tx.stockMovement.createMany({
            data: [...products.values()].map((product) => {
                const item = itemByProduct.get(product.id);
                return {
                    transactionId: trx.id,
                    transactionItemId: item.id,
                    direction: 'in',
                    quantity: item.quantity,
                    stockBefore: product.stock,
                    stockAfter: product.stock + item.quantity,
                    createdBy: userId,
                };
            }),
        });
        // TransactionDetail jenis barang_masuk (kontrak §7): tanpa diskon/totals. item_count dari kontrak §5.
        const body = {
            id: trx.id,
            number: trx.number,
            type: trx.type,
            transaction_date: transactionDate,
            created_at: trx.createdAt.toISOString(),
            recorded_by: { id: userId, name: recorder.name },
            revision: trx.revision,
            buyer: null,
            source: 'pabrik',
            channel: trx.channel,
            note: trx.note,
            item_count: items.length,
            items: items.map(({ product_id }) => {
                const product = products.get(product_id);
                const item = itemByProduct.get(product_id);
                const stockChange = { before: product.stock, after: product.stock + item.quantity };
                return {
                    id: item.id,
                    product_id,
                    name: item.productName,
                    sku: product.sku,
                    unit: item.unit,
                    quantity: item.quantity,
                    purchase_price: String(item.purchasePrice),
                    stock_change: stockChange,
                    original_stock_change: stockChange,
                };
            }),
            discount: null,
            totals: null,
        };
        await saveResult(tx, { ...idem, status: 201, body });
        return { status: 201, body };
    });
}

export function createStockInController({ prisma }) {
    return {
        async create(req, res, next) {
            try {
                const input = req.validatedBody;
                const result = await bookStockIn(prisma, {
                    recorder: { id: req.user.id, name: req.user.name },
                    items: input.items,
                    transactionDate: input.transaction_date,
                    note: input.note,
                    channel: 'dashboard',
                    operation: 'stock-in',
                    requestKey: req.idempotencyKey,
                });
                return res.status(result.status).json(result.body);
            } catch (err) {
                return next(err);
            }
        },
    };
}
