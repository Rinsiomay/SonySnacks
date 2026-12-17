import { Prisma } from '@prisma/client';
import { HttpException } from '../exceptions/http-exception.js';
import { sendProblem } from '../utils/problem.js';
import { findReplay, hashRequest, lockIdempotencyKey, saveResult } from '../utils/idempotency.js';
import { businessDateToday } from '../utils/business-date.js';
import {
    claimUpload, photoUrl, readPhoto, releaseUpload, saveUpload, sniffMime,
} from '../utils/product-photo.js';

// Produk, pilihan terpakai, mutasi stok, dan foto (FS-04, kontrak §3).
// Semua operasi tulis berada dalam satu transaksi database, termasuk barang masuk awal.
const PRODUCT_SELECT = {
    id: true,
    sku: true,
    name: true,
    category: true,
    description: true,
    photoUrl: true,
    unit: true,
    stock: true,
    purchasePrice: true,
    normalSalePrice: true,
    active: true,
    updatedAt: true,
};

const OPTION_TABLE = { 
    category: Prisma.raw('"product_categories"'), 
    unit: Prisma.raw('"product_units"') 
};
const TITLES = { 400: 'Bad Request', 404: 'Not Found', 409: 'Conflict', 422: 'Unprocessable Entity' };

function toProduct(row) {
    return {
        id: row.id,
        sku: row.sku,
        name: row.name,
        category: row.category,
        description: row.description,
        photo_url: row.photoUrl,
        unit: row.unit,
        stock: row.stock,
        purchase_price: row.purchasePrice.toString(),
        normal_sale_price: row.normalSalePrice === null ? null : row.normalSalePrice.toString(),
        active: row.active,
        updated_at: row.updatedAt.toISOString(),
    };
}

function problem(status, code, detail, errors) {
    return new HttpException({ status, title: TITLES[status], code, detail, errors });
}

function duplicateName(name) {
    return problem(409, 'DUPLICATE_NAME', `Produk ${name} sudah ada.`, [{ path: '/name', message: `Produk ${name} sudah ada.`}]);
}

function productNotFound() {
    return problem(404, 'NOT_FOUND', 'Produk tidak ditemukan.');
}

function invalidField(field, message) {
    return problem(422, 'VALIDATION_ERROR', message, [{ path: `/${field}`, message }]);
}

// Pilihan wajib ada di daftar tersimpan; kunci baris FOR SHARE supaya tidak bisa
// diubah namanya atau dihapus selama produk disimpan (aturan README apps/api).
async function requireOption(tx, kind, value) {
    const rows = await tx.$queryRaw`SELECT name FROM ${OPTION_TABLE[kind]}
        WHERE lower(btrim(name)) = lower(btrim(${value})) FOR SHARE`;
    if (rows.length === 0) {
        throw invalidField(kind, `${kind === 'category' ? 'Kategori' : 'Satuan'} harus dipilih dari daftar tersimpan.`);
    }
    return rows[0].name;
}


// Nomor SKU dan barang masuk berurutan; advisory lock mencegah dua permintaan
// mendapat nomor sama.
async function nextSku(tx) {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('products_sku'))::text AS locked`;
    const [{ next }] = await tx.$queryRaw`
        SELECT (COALESCE(MAX(substring(sku FROM 5)::int), 0) + 1)::int AS next
        FROM products WHERE sku ~ '^SKU-[0-9]+$'`;
    return `SKU-${String(next).padStart(4, '0')}`;
}

async function findDuplicateName(tx, name, excludeId = null) {
    const rows = await tx.$queryRaw`
        SELECT id FROM products
        WHERE lower(btrim(name)) = lower(btrim(${name}))
          AND (${excludeId}::uuid IS NULL OR id <> ${excludeId}::uuid)
        LIMIT 1`;
    return rows.length > 0;
}

async function nextStockInNumber(tx) {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('transactions_number_barang_masuk'))::text AS locked`;
    const [{ next }] = await tx.$queryRaw`
        SELECT (COALESCE(MAX(substring(number FROM 4)::int), 0) + 1)::int AS next
        FROM transactions WHERE type = 'barang_masuk'`;
    return `BM-${String(next).padStart(3, '0')}`;
}

// Barang masuk awal: transaksi + item + mutasi 0 -> opening_stock.
async function createOpeningStock(tx, { product, userId, quantity, unit }) {
    const number = await nextStockInNumber(tx);
    const { date } = businessDateToday();
    const trx = await tx.transaction.create({
        data: {
            number,
            type: 'barang_masuk',
            date,
            stockInSource: 'opening_stock',
            channel: 'dashboard',
            recordedBy: userId,
            items: {
                create: {
                    productId: product.id,
                    productName: product.name,
                    quantity,
                    unit,
                    purchasePrice: product.purchasePrice,
                },
            },
        },
        include: { items: true },
    });
    await tx.stockMovement.create({
        data: {
            transactionId: trx.id,
            transactionItemId: trx.items[0].id,
            direction: 'in',
            quantity,
            stockBefore: 0,
            stockAfter: quantity,
            createdBy: userId,
        },
    });
    return trx.id;
}

function mapDbError(err, name) {
    if (err?.code === 'P2002') {
        const target = Array.isArray(err.meta?.target) ? err.meta.target.join(',') : String(err.meta?.target);
        if (target.includes('name')) return duplicateName(name ?? 'itu');
    }
    return err;
}

export function createProductController({ prisma }) {
    // Arsip dan aktifkan kembali: hanya kolom active (dan updated_at otomatis) yang ditulis.
    // Syarat active di WHERE membuat permintaan ulang tidak menulis apa pun, dan UPDATE menunggu
    // kunci FOR UPDATE penjualan/barang masuk tanpa menimpa stok yang baru dibukukan.
    const setActive = (active) => async (req, res, next) => {
        try {
            const { id } = req.validatedParams;
            await prisma.product.updateMany({ where: { id, active: !active }, data: { active } });
            const product = await prisma.product.findUnique({ where: { id }, select: PRODUCT_SELECT });
            if (!product) throw productNotFound();
            return res.status(200).json(toProduct(product));
        } catch (err) {
            return next(err);
        }
    };

    return {
        // GET /products — produk aktif (atau arsip lewat status=archived) urut nama + options untuk filter dan form.
        async list(req, res, next) {
            try {
                const { q, category, status, page, page_size: pageSize } = req.validatedQuery;
                const where = { active: status === 'active' };
                if (q) where.name = { contains: q, mode: 'insensitive' };
                if (category) where.category = { equals: category, mode: 'insensitive' };
                const [total, rows, categories, units] = await Promise.all([
                    prisma.product.count({ where }),
                    prisma.product.findMany({
                        where, select: PRODUCT_SELECT,
                        orderBy: [{ name: 'asc' }, { id: 'asc' }],
                        skip: (page - 1) * pageSize, take: pageSize,
                    }),
                    prisma.productCategory.findMany({ select: { name: true }, orderBy: { name: 'asc' } }),
                    prisma.productUnit.findMany({ select: { name: true }, orderBy: { name: 'asc' } }),
                ]);
                return res.status(200).json({
                    data: rows.map(toProduct), page, page_size: pageSize, total,
                    options: { categories: categories.map((c) => c.name), units: units.map((u) => u.name) },
                });
            } catch (err) {
                return next(err);
            }
        },

        // GET /products/{id}
        async detail(req, res, next) {
            try {
                const product = await prisma.product.findUnique({ where: { id: req.validatedParams.id }, select: PRODUCT_SELECT });
                if (!product) throw productNotFound();
                return res.status(200).json(toProduct(product));
            } catch (err) {
                return next(err);
            }
        },

        // POST /products — 201 { product, opening_transaction_id }
        async create(req, res, next) {
            const body = req.validatedBody;
            const userId = req.user.id;
            const idem = {
                userId,
                operation: 'products',
                requestKey: req.idempotencyKey,
                requestHash: hashRequest({
                    name: body.name,
                    category: body.category,
                    unit: body.unit,
                    opening_stock: body.opening_stock,
                    purchase_price: body.purchase_price,
                    normal_sale_price: body.normal_sale_price ?? null,
                    description: body.description ?? null,
                    photo_upload_id: body.photo_upload_id ?? null,
                }),
            };
            let consumedUpload = null;
            try {
                const result = await prisma.$transaction(async (tx) => {
                    await lockIdempotencyKey(tx, idem);
                    const replay = await findReplay(tx, idem);
                    if (replay) return replay;

                    const category = await requireOption(tx, 'category', body.category);
                    const unit = await requireOption(tx, 'unit', body.unit);
                    if (await findDuplicateName(tx, body.name)) throw duplicateName(body.name);

                    const file = body.photo_upload_id ? await claimUpload(body.photo_upload_id, userId) : null;
                    const sku = await nextSku(tx);
                    const product = await tx.product.create({
                        data: {
                            sku,
                            name: body.name,
                            category,
                            unit,
                            description: body.description ?? null,
                            photoUrl: file ? photoUrl(file) : null,
                            purchasePrice: BigInt(body.purchase_price),
                            normalSalePrice: body.normal_sale_price == null ? null : BigInt(body.normal_sale_price),
                            stock: body.opening_stock,
                        },
                        select: PRODUCT_SELECT,
                    });
                    const openingTransactionId = body.opening_stock > 0
                        ? await createOpeningStock(tx, { product, userId, quantity: body.opening_stock, unit })
                        : null;
                    if (body.photo_upload_id) consumedUpload = body.photo_upload_id;
                    const responseBody = { product: toProduct(product), opening_transaction_id: openingTransactionId };
                    await saveResult(tx, { ...idem, status: 201, body: responseBody });
                    return { status: 201, body: responseBody };
                });
                if (consumedUpload) await releaseUpload(consumedUpload);
                return res.status(result.status).json(result.body);
            } catch (err) {
                return next(mapDbError(err, body.name));
            }
        },

        // PATCH /products/{id} — satuan dan stok tidak bisa diubah di sini.
        async update(req, res, next) {
            const { id } = req.validatedParams;
            const body = req.validatedBody;
            const userId = req.user.id;
            let consumedUpload = null;
            try {
                const product = await prisma.$transaction(async (tx) => {
                    const current = await tx.product.findUnique({ where: { id }, select: PRODUCT_SELECT });
                    if (!current) throw productNotFound();
                    const patch = {};
                    if (body.name !== undefined) {
                        if (await findDuplicateName(tx, body.name, id)) throw duplicateName(body.name);
                        patch.name = body.name;
                    }
                    if (body.category !== undefined) patch.category = await requireOption(tx, 'category', body.category);
                    if (body.description !== undefined) patch.description = body.description ?? null;
                    if (body.purchase_price !== undefined) patch.purchasePrice = BigInt(body.purchase_price);
                    if (body.normal_sale_price !== undefined) {
                        patch.normalSalePrice = body.normal_sale_price === null ? null : BigInt(body.normal_sale_price);
                    }
                    if (body.photo_upload_id !== undefined) {
                        if (body.photo_upload_id === null) {
                            patch.photoUrl = null;
                        } else {
                            patch.photoUrl = photoUrl(await claimUpload(body.photo_upload_id, userId));
                            consumedUpload = body.photo_upload_id;
                        }
                    }
                    if (Object.keys(patch).length === 0) return current;
                    return tx.product.update({ where: { id }, data: patch, select: PRODUCT_SELECT });
                });
                if (consumedUpload) await releaseUpload(consumedUpload);
                return res.status(200).json(toProduct(product));
            } catch (err) {
                return next(mapDbError(err, body.name));
            }
        },

        // POST /products/{id}/archive dan /restore — 200 Product terbaru, idempoten.
        archive: setActive(false),
        restore: setActive(true),

        // GET /products/{id}/stock-movements — sequence terbaru dulu.
        async stockMovements(req, res, next) {
            try {
                const { id } = req.validatedParams;
                const { page, page_size: pageSize } = req.validatedQuery;
                const exists = await prisma.product.findUnique({ where: { id }, select: { id: true } });
                if (!exists) throw productNotFound();
                const where = { transactionItem: { productId: id } };
                const [total, rows] = await Promise.all([
                    prisma.stockMovement.count({ where }),
                    prisma.stockMovement.findMany({
                        where, 
                        include: { transaction: { select: { number: true } } },
                        orderBy: { sequence: 'desc' }, 
                        skip: (page - 1) * pageSize, 
                        take: pageSize,
                    }),
                ]);
                return res.status(200).json({
                    data: rows.map((row) => ({
                        movement_id: row.id, 
                        sequence: row.sequence.toString(),
                        transaction_id: row.transactionId, 
                        transaction_number: row.transaction.number,
                        correction_id: row.correctionLogId, 
                        direction: row.direction,
                        quantity: row.quantity, 
                        stock_before: row.stockBefore, 
                        stock_after: row.stockAfter,
                        created_at: row.createdAt.toISOString(),
                    })),
                    page, page_size: pageSize, total,
                });
            } catch (err) {
                return next(err);
            }  
        },        

        // POST /products/photo-uploads — 201 { upload_id, expires_at }
        async photoUpload(req, res, next) {
            try {
                if (!req.file) throw invalidField('file', 'Foto wajib diunggah pada field file.');
                if (!sniffMime(req.file.buffer)) throw invalidField('file', 'Foto harus berformat JPEG, PNG, atau WebP.');
                const saved = await saveUpload({ 
                    userId: req.user.id, 
                    sessionId: req.session.id, 
                    buffer: req.file.buffer });
                return res.status(201).json(saved);
            } catch (err) {
                return next(err);
            }
        },

        // GET /uploads/products/{berkas} — hanya foto yang dipakai produk aktif.
        async photo(req, res, next) {
            try {
                const buffer = await readPhoto(req.params.file);
                if (!buffer) return sendProblem(res, { status: 404, title: 'Not Found', code: 'NOT_FOUND', detail: 'Foto tidak ditemukan.' });
                const used = await prisma.product.count({ where: { photoUrl: photoUrl(req.params.file), active: true } });
                if (used === 0) return sendProblem(res, { status: 404, title: 'Not Found', code: 'NOT_FOUND', detail: 'Foto tidak ditemukan.' });
                res.set('Content-Type', sniffMime(buffer) || 'application/octet-stream');
                res.set('Cache-Control', 'public, max-age=86400');
                res.set('X-Content-Type-Options', 'nosniff');
                return res.status(200).send(buffer);
            } catch (err) {
                return next(err);
            }
        },
    };
}