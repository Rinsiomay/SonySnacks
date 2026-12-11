import { HttpException } from '../exceptions/http-exception.js';
import { businessDateToday } from '../utils/business-date.js';
import { findReplay, hashRequest, lockIdempotencyKey, saveResult } from '../utils/idempotency.js';
import { calculateSale, calculateSaleLine, discountError, saleWarnings } from '../utils/sale-calculation.js';
import { defaultSalePreviewStore } from '../utils/sale-preview.js';

// Catat penjualan (FS-06, kontrak §6 / PRD FR-08..FR-10). previewSale dan bookSale dipakai
// bersama oleh dashboard (POST /sales/calculate-preview, POST /sales) dan bot WhatsApp
// (FS-08, channel whatsapp, operasi sales:whatsapp), supaya aturan hitung dan simpan
// penjualan hanya ada di satu tempat.

const MAX_RUPIAH = 9223372036854775807n;
const DIRECT_BUYER_NAME = 'Pembeli langsung';

function unprocessable(code, detail, errors) {
    return new HttpException({ status: 422, title: 'Unprocessable Entity', code, detail, errors });
}
function conflict(code, detail, errors) {
    return new HttpException({ status: 409, title: 'Conflict', code, detail, errors });
}
function invalid(path, message) {
    return unprocessable('VALIDATION_ERROR', message, [{ path, message }]);
}
const previewExpired = () => conflict('PREVIEW_EXPIRED', 'Pratinjau kedaluwarsa. Periksa ulang sebelum menyimpan.');
const previewChanged = () => conflict('PREVIEW_CHANGED',
    'Harga atau proyeksi stok berubah. Periksa kembali sebelum menyimpan.');

const toDiscount = (discount) => (discount ? { type: discount.type, value: discount.value } : null);

// Draft dengan urutan key tetap dari hasil Joi, dasar hash pratinjau dan idempotensi.
export function normalizeSaleDraft(input) {
    const { ymd: today } = businessDateToday();
    if (input.transaction_date > today) {
        throw unprocessable('VALIDATION_ERROR', 'Tanggal transaksi tidak boleh di masa depan.', [{
            path: '/transaction_date', message: 'Pilih tanggal hari ini atau sebelumnya.',
        }]);
    }
    const seen = new Set();
    const items = input.items.map((item, index) => {
        if (seen.has(item.product_id)) {
            throw invalid(`/items/${index}/product_id`, 'Produk ini sudah ada di transaksi.');
        }
        seen.add(item.product_id);
        return {
            product_id: item.product_id,
            quantity: item.quantity,
            price_mode: item.price_mode,
            sale_price: item.price_mode === 'manual' ? item.sale_price : null,
            discount: toDiscount(item.discount),
        };
    });
    const buyer = input.buyer.type === 'partner'
        ? { type: 'partner', partner_id: input.buyer.partner_id }
        : { type: 'direct', name: input.buyer.name ? input.buyer.name : null };
    return {
        transaction_date: input.transaction_date,
        buyer,
        items,
        discount: toDiscount(input.discount),
        note: input.note ? input.note : null,
    };
}

// Baca produk, mitra, dan harga acuan lalu hitung draft. lock: kunci mitra (FOR SHARE) lalu
// produk dalam urutan ID tetap (FOR UPDATE), urutan yang sama dengan simpan harga acuan.
// Mengembalikan { result, products, partner }; result = isi pratinjau tanpa token.
export async function evaluateSale(tx, draft, { lock = false } = {}) {
    const ids = draft.items.map((item) => item.product_id);
    let partner = null;
    if (draft.buyer.type === 'partner') {
        const partnerRows = lock
            ? await tx.$queryRaw`SELECT id, name, active FROM partners
                WHERE id = ${draft.buyer.partner_id}::uuid FOR SHARE`
            : await tx.$queryRaw`SELECT id, name, active FROM partners
                WHERE id = ${draft.buyer.partner_id}::uuid`;
        partner = partnerRows[0] ?? null;
    }
    const productRows = lock
        ? await tx.$queryRaw`
            SELECT id, sku, name, unit, stock, purchase_price, normal_sale_price, active FROM products
            WHERE id = ANY(${ids}::uuid[]) ORDER BY id FOR UPDATE`
        : await tx.$queryRaw`
            SELECT id, sku, name, unit, stock, purchase_price, normal_sale_price, active FROM products
            WHERE id = ANY(${ids}::uuid[]) ORDER BY id`;
    const products = new Map(productRows.map((row) => [row.id, row]));

    draft.items.forEach((item, index) => {
        if (!products.get(item.product_id)?.active) {
            throw invalid(`/items/${index}/product_id`, 'Produk ini sudah tidak aktif. Pilih produk lain.');
        }
    });
    const shortages = draft.items.flatMap((item, index) => {
        const product = products.get(item.product_id);
        if (item.quantity <= product.stock) return [];
        return [{
            path: `/items/${index}/quantity`,
            message: `Stok ${product.name} tersisa ${product.stock} ${product.unit}.`,
            available_quantity: product.stock,
        }];
    });
    if (shortages.length) throw conflict('STOCK_INSUFFICIENT', shortages[0].message, shortages);
    if (partner && !partner.active) partner = null;
    if (draft.buyer.type === 'partner' && !partner) {
        throw invalid('/buyer/partner_id', 'Pilih toko atau sales aktif.');
    }

    const partnerPrices = new Map();
    if (partner) {
        const rows = await tx.partnerPrice.findMany({
            where: { partnerId: partner.id, productId: { in: ids } },
            select: { productId: true, salePrice: true },
        });
        for (const row of rows) partnerPrices.set(row.productId, row.salePrice);
    }

    const missingPrices = [];
    const badDiscounts = [];
    const lines = [];
    const rows = [];
    draft.items.forEach((item, index) => {
        const product = products.get(item.product_id);
        let salePrice = null;
        let priceSource = null;
        if (item.price_mode === 'manual') {
            salePrice = BigInt(item.sale_price);
            priceSource = 'manual';
        } else if (item.price_mode === 'auto' && partnerPrices.has(product.id)) {
            salePrice = partnerPrices.get(product.id);
            priceSource = 'mitra';
        } else if (product.normal_sale_price !== null) {
            salePrice = product.normal_sale_price;
            priceSource = 'normal';
        }
        if (salePrice === null) {
            missingPrices.push({
                path: `/items/${index}/sale_price`,
                message: 'Harga jual belum tersedia. Pilih dan isi harga manual.',
            });
            return;
        }
        const line = calculateSaleLine({
            productId: product.id, quantity: item.quantity, salePrice,
            purchasePrice: product.purchase_price, discount: item.discount,
        });
        const error = discountError(item.discount, line.itemDiscount, line.gross, `/items/${index}/discount`);
        if (error) {
            badDiscounts.push(error);
            return;
        }
        lines.push(line);
        rows.push({
            product_id: product.id,
            name: product.name,
            sku: product.sku,
            unit: product.unit,
            quantity: item.quantity,
            purchase_price: String(product.purchase_price),
            stock_change: { before: product.stock, after: product.stock - item.quantity },
            sale_price: String(salePrice),
            price_source: priceSource,
            discount: item.discount,
        });
    });
    if (missingPrices.length) throw unprocessable('PRICE_REQUIRED', missingPrices[0].message, missingPrices);
    if (badDiscounts.length) throw unprocessable('DISCOUNT_EXCEEDS_BASE', badDiscounts[0].message, badDiscounts);
    const sale = calculateSale(lines, draft.discount);
    if (sale.error) throw unprocessable('DISCOUNT_EXCEEDS_BASE', sale.error.message, [sale.error]);
    if (BigInt(sale.totals.gross_sales) > MAX_RUPIAH || BigInt(sale.totals.cost_of_goods) > MAX_RUPIAH) {
        throw invalid('/items', 'Nilai transaksi melebihi batas rupiah.');
    }

    const buyer = partner
        ? { type: 'partner', partner_id: partner.id, name: partner.name }
        : { type: 'direct', partner_id: null, name: draft.buyer.name ?? DIRECT_BUYER_NAME };
    const result = {
        buyer,
        transaction_date: draft.transaction_date,
        items: rows.map((row, index) => ({ ...row, ...sale.items[index] })),
        totals: sale.totals,
        warnings: saleWarnings(sale.totals),
    };
    return { result, products, partner, lines };
}

// Pratinjau tanpa mengubah atau memesan stok. Mengembalikan { status, body }.
export async function previewSale(prisma, { recorder, draft, previews = defaultSalePreviewStore }) {
    const { result } = await evaluateSale(prisma, draft);
    const { token, expiresAt } = previews.issue({
        adminId: recorder.id, draftHash: hashRequest(draft), impactHash: hashRequest(result),
    });
    return { status: 200, body: { preview_token: token, expires_at: expiresAt.toISOString(), ...result } };
}

// Simpan penjualan dalam satu transaksi database: idempotensi, cek pratinjau, kunci mitra
// dan produk, TRX-### + item + mutasi out, stok baru, hasil idempotensi. { status, body }.
export async function bookSale(prisma, {
    recorder, draft, previewToken, channel, operation, requestKey, previews = defaultSalePreviewStore,
}) {
    const userId = recorder.id;
    const idem = {
        userId, operation, requestKey,
        requestHash: hashRequest({ ...draft, preview_token: previewToken }),
    };
    const saved = await prisma.$transaction(async (tx) => {
        await lockIdempotencyKey(tx, idem);
        const replay = await findReplay(tx, idem);
        if (replay) return { ...replay, replayed: true };
        const preview = previews.find(previewToken, userId);
        if (!preview) throw previewExpired();
        if (preview.draftHash !== hashRequest(draft)) throw previewChanged();
        let evaluated;
        try {
            evaluated = await evaluateSale(tx, draft, { lock: true });
        } catch (err) {
            if (err instanceof HttpException && err.code !== 'STOCK_INSUFFICIENT') throw previewChanged();
            throw err;
        }
        const { result, products, partner, lines } = evaluated;
        if (hashRequest(result) !== preview.impactHash) throw previewChanged();

        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('transactions_number_penjualan'))::text AS locked`;
        const [{ next: nextNumber }] = await tx.$queryRaw`
            SELECT (COALESCE(MAX(substring(number FROM 5)::int), 0) + 1)::int AS next
            FROM transactions WHERE type = 'penjualan'`;
        const number = `TRX-${String(nextNumber).padStart(3, '0')}`;
        const trx = await tx.transaction.create({
            data: {
                number,
                type: 'penjualan',
                date: new Date(`${draft.transaction_date}T00:00:00Z`),
                partnerId: partner ? partner.id : null,
                partnerName: partner ? partner.name : null,
                buyerName: partner ? null : draft.buyer.name,
                note: draft.note,
                channel,
                discountType: draft.discount ? draft.discount.type : null,
                discountValue: draft.discount ? draft.discount.value : null,
                discountAmount: BigInt(result.totals.transaction_discount),
                recordedBy: userId,
                items: {
                    create: result.items.map((item, index) => ({
                        productId: item.product_id,
                        productName: item.name,
                        quantity: item.quantity,
                        unit: item.unit,
                        salePrice: BigInt(item.sale_price),
                        purchasePrice: BigInt(item.purchase_price),
                        priceSource: item.price_source,
                        discountType: item.discount ? item.discount.type : null,
                        discountValue: item.discount ? item.discount.value : null,
                        discountAmount: lines[index].itemDiscount,
                        allocatedTransactionDiscount: BigInt(item.allocated_transaction_discount),
                    })),
                },
            },
            include: { items: true },
        });
        const itemIds = new Map(trx.items.map((item) => [item.productId, item.id]));
        // Stok dan mutasi dalam urutan ID produk, sama dengan urutan kunci.
        for (const product of products.values()) {
            const item = result.items.find((row) => row.product_id === product.id);
            const stockAfter = product.stock - item.quantity;
            await tx.product.update({ where: { id: product.id }, data: { stock: stockAfter } });
            await tx.stockMovement.create({
                data: {
                    transactionId: trx.id,
                    transactionItemId: itemIds.get(product.id),
                    direction: 'out',
                    quantity: item.quantity,
                    stockBefore: product.stock,
                    stockAfter,
                    createdBy: userId,
                },
            });
        }
        // TransactionDetail jenis penjualan (kontrak §7).
        const body = {
            id: trx.id,
            number: trx.number,
            type: trx.type,
            transaction_date: draft.transaction_date,
            created_at: trx.createdAt.toISOString(),
            recorded_by: { id: userId, name: recorder.name },
            revision: trx.revision,
            buyer: result.buyer,
            source: null,
            channel: trx.channel,
            note: trx.note,
            items: result.items.map((item) => ({
                id: itemIds.get(item.product_id),
                product_id: item.product_id,
                name: item.name,
                sku: item.sku,
                unit: item.unit,
                quantity: item.quantity,
                purchase_price: item.purchase_price,
                stock_change: item.stock_change,
                original_stock_change: item.stock_change,
                sale_price: item.sale_price,
                price_source: item.price_source,
                discount: item.discount,
                gross_sales: item.gross_sales,
                item_discount: item.item_discount,
                allocated_transaction_discount: item.allocated_transaction_discount,
                net_sales: item.net_sales,
                cost_of_goods: item.cost_of_goods,
                profit: item.profit,
            })),
            discount: draft.discount,
            totals: result.totals,
        };
        await saveResult(tx, { ...idem, status: 201, body });
        return { status: 201, body };
    });
    if (!saved.replayed) previews.remove(previewToken);
    return { status: saved.status, body: saved.body };
}

export function createSalesController({ prisma, salePreviews = defaultSalePreviewStore }) {
    const recorderOf = (req) => ({ id: req.user.id, name: req.user.name });
    return {
        async preview(req, res, next) {
            try {
                const result = await previewSale(prisma, {
                    recorder: recorderOf(req),
                    draft: normalizeSaleDraft(req.validatedBody),
                    previews: salePreviews,
                });
                return res.status(result.status).json(result.body);
            } catch (err) {
                return next(err);
            }
        },
        async create(req, res, next) {
            try {
                const input = req.validatedBody;
                const result = await bookSale(prisma, {
                    recorder: recorderOf(req),
                    draft: normalizeSaleDraft(input),
                    previewToken: input.preview_token,
                    channel: 'dashboard',
                    operation: 'sales',
                    requestKey: req.idempotencyKey,
                    previews: salePreviews,
                });
                return res.status(result.status).json(result.body);
            } catch (err) {
                return next(err);
            }
        },
    };
}
