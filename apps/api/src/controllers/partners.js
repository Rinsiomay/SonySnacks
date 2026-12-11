import { HttpException } from '../exceptions/http-exception.js';

// Mitra dan harga acuan per mitra (FS-05, kontrak §4).
const PARTNER_SELECT = {
    id: true,
    code: true,
    name: true,
    type: true,
    contact: true,
    termsNote: true,
    active: true,
    updatedAt: true,
};

const TITLES = { 404: 'Not Found', 409: 'Conflict', 422: 'Unprocessable Entity' };

function problem(status, code, detail, errors) {
    return new HttpException({ status, title: TITLES[status], code, detail, errors });
}

function partnerNotFound() {
    return problem(404, 'NOT_FOUND', 'Mitra tidak ditemukan.');
}

function duplicateName(name) {
    return problem(409, 'DUPLICATE_NAME', `Mitra ${name} sudah ada.`, [
        { path: '/name', message: `Mitra ${name} sudah ada.` },
    ]);
}

function toPartner(row) {
    return {
        id: row.id,
        code: row.code,
        name: row.name,
        type: row.type,
        contact: row.contact,
        terms_note: row.termsNote,
        active: row.active,
        updated_at: row.updatedAt.toISOString(),
    };
}

function toPriceReference(row) {
    return {
        product_id: row.productId,
        name: row.product.name,
        unit: row.product.unit,
        sale_price: row.salePrice.toString(),
        updated_at: row.updatedAt.toISOString(),
    };
}

// Kode mitra berurutan (MTR-0001, dst.); advisory lock mencegah tabrakan kode.
async function nextPartnerCode(tx) {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('partners_code'))::text AS locked`;
    const [{ next }] = await tx.$queryRaw`
        SELECT (COALESCE(MAX(substring(code FROM 5)::int), 0) + 1)::int AS next
        FROM partners WHERE code ~ '^MTR-[0-9]+$'`;
    return `MTR-${String(next).padStart(4, '0')}`;
}

async function findDuplicateName(tx, name, excludeId = null) {
    const rows = await tx.$queryRaw`
        SELECT id FROM partners
        WHERE lower(btrim(name)) = lower(btrim(${name}))
          AND (${excludeId}::uuid IS NULL OR id <> ${excludeId}::uuid)
        LIMIT 1`;
    return rows.length > 0;
}

function mapDbError(err, name) {
    if (err?.code === 'P2002') {
        const target = Array.isArray(err.meta?.target) ? err.meta.target.join(',') : String(err.meta?.target);
        if (target.includes('name')) return duplicateName(name ?? 'itu');
    }
    return err;
}

export function createPartnerController({ prisma }) {
    return {
        // GET /partners — hanya mitra aktif, urut nama, id pemecah seri.
        async list(req, res, next) {
            try {
                const { q, type, page, page_size: pageSize } = req.validatedQuery;
                const where = { active: true };
                if (q) where.name = { contains: q, mode: 'insensitive' };
                if (type) where.type = type;

                const [total, rows] = await Promise.all([
                    prisma.partner.count({ where }),
                    prisma.partner.findMany({
                        where,
                        select: PARTNER_SELECT,
                        orderBy: [{ name: 'asc' }, { id: 'asc' }],
                        skip: (page - 1) * pageSize,
                        take: pageSize,
                    }),
                ]);
                return res.status(200).json({
                    data: rows.map(toPartner),
                    page,
                    page_size: pageSize,
                    total,
                });
            } catch (err) {
                return next(err);
            }
        },

        // POST /partners — 201 Partner.
        async create(req, res, next) {
            const body = req.validatedBody;
            try {
                const partner = await prisma.$transaction(async (tx) => {
                    if (await findDuplicateName(tx, body.name)) throw duplicateName(body.name);
                    const code = await nextPartnerCode(tx);
                    return tx.partner.create({
                        data: {
                            code,
                            name: body.name,
                            type: body.type,
                            contact: body.contact || null,
                            termsNote: body.terms_note || null,
                        },
                        select: PARTNER_SELECT,
                    });
                });
                return res.status(201).json(toPartner(partner));
            } catch (err) {
                return next(mapDbError(err, body.name));
            }
        },

        // GET /partners/{id}
        async detail(req, res, next) {
            try {
                const partner = await prisma.partner.findFirst({
                    where: { id: req.validatedParams.id, active: true },
                    select: PARTNER_SELECT,
                });
                if (!partner) throw partnerNotFound();
                return res.status(200).json(toPartner(partner));
            } catch (err) {
                return next(err);
            }
        },

        // PATCH /partners/{id}
        async update(req, res, next) {
            const { id } = req.validatedParams;
            const body = req.validatedBody;
            try {
                const partner = await prisma.$transaction(async (tx) => {
                    const current = await tx.partner.findFirst({
                        where: { id, active: true },
                        select: PARTNER_SELECT,
                    });
                    if (!current) throw partnerNotFound();

                    const patch = {};
                    if (body.name !== undefined) {
                        if (await findDuplicateName(tx, body.name, id)) throw duplicateName(body.name);
                        patch.name = body.name;
                    }
                    if (body.type !== undefined) patch.type = body.type;
                    if (body.contact !== undefined) patch.contact = body.contact || null;
                    if (body.terms_note !== undefined) patch.termsNote = body.terms_note || null;

                    if (Object.keys(patch).length === 0) return current;
                    return tx.partner.update({
                        where: { id },
                        data: patch,
                        select: PARTNER_SELECT,
                    });
                });
                return res.status(200).json(toPartner(partner));
            } catch (err) {
                return next(mapDbError(err, body.name));
            }
        },

        // GET /partners/{id}/price-references — daftar acuan urut nama produk.
        async listPriceReferences(req, res, next) {
            try {
                const { id } = req.validatedParams;
                const { product_id: productId, page, page_size: pageSize } = req.validatedQuery;

                const partner = await prisma.partner.findFirst({
                    where: { id, active: true },
                    select: { id: true },
                });
                if (!partner) throw partnerNotFound();

                const where = { partnerId: id };
                if (productId) where.productId = productId;

                const [total, rows] = await Promise.all([
                    prisma.partnerPrice.count({ where }),
                    prisma.partnerPrice.findMany({
                        where,
                        include: { product: { select: { name: true, unit: true } } },
                        orderBy: [{ product: { name: 'asc' } }, { productId: 'asc' }],
                        skip: (page - 1) * pageSize,
                        take: pageSize,
                    }),
                ]);
                return res.status(200).json({
                    data: rows.map(toPriceReference),
                    page,
                    page_size: pageSize,
                    total,
                });
            } catch (err) {
                return next(err);
            }
        },

        // PATCH /partners/{id}/price-references — simpan batch acuan dalam satu transaksi.
        async updatePriceReferences(req, res, next) {
            try {
                const { id } = req.validatedParams;
                const { items } = req.validatedBody;

                const saved = await prisma.$transaction(async (tx) => {
                    const partnerRows = await tx.$queryRaw`
                        SELECT id FROM partners WHERE id = ${id}::uuid AND active = true FOR SHARE`;
                    if (partnerRows.length === 0) throw partnerNotFound();

                    const counts = new Map();
                    for (const item of items) {
                        counts.set(item.product_id, (counts.get(item.product_id) ?? 0) + 1);
                    }
                    const uniqueIds = [...counts.keys()];
                    // Kunci produk yang sama dengan simpan penjualan (kontrak §6), urutan ID tetap.
                    await tx.$queryRaw`
                        SELECT id FROM products WHERE id = ANY(${uniqueIds}::uuid[]) ORDER BY id FOR UPDATE`;
                    const [products, existingPrices] = await Promise.all([
                        tx.product.findMany({
                            where: { id: { in: uniqueIds } },
                            select: { id: true, active: true },
                        }),
                        tx.partnerPrice.findMany({
                            where: { partnerId: id, productId: { in: uniqueIds } },
                            select: { productId: true },
                        }),
                    ]);

                    const productMap = new Map(products.map((p) => [p.id, p]));
                    const existingSet = new Set(existingPrices.map((p) => p.productId));
                    const errors = [];

                    items.forEach((item, index) => {
                        if ((counts.get(item.product_id) ?? 0) > 1) {
                            errors.push({
                                path: `/items/${index}/product_id`,
                                message: 'Produk sudah dipilih di baris lain.',
                            });
                            return;
                        }
                        const product = productMap.get(item.product_id);
                        if (!product || (!product.active && !existingSet.has(item.product_id))) {
                            errors.push({
                                path: `/items/${index}/product_id`,
                                message: 'Pilih produk yang tersedia.',
                            });
                        }
                    });
                    if (errors.length > 0) {
                        throw problem(422, 'VALIDATION_ERROR', 'Perbaiki isian yang ditandai.', errors);
                    }

                    const results = [];
                    for (const item of items) {
                        const row = await tx.partnerPrice.upsert({
                            where: { partnerId_productId: { partnerId: id, productId: item.product_id } },
                            create: {
                                partnerId: id,
                                productId: item.product_id,
                                salePrice: BigInt(item.sale_price),
                            },
                            update: { salePrice: BigInt(item.sale_price) },
                            include: { product: { select: { name: true, unit: true } } },
                        });
                        results.push(toPriceReference(row));
                    }
                    return results;
                });

                return res.status(200).json({ items: saved });
            } catch (err) {
                return next(err);
            }
        },
    };
}
