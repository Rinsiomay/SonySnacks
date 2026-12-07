import { Prisma } from '@prisma/client';
import { HttpException } from '../exceptions/http-exception.js';

// Kelola pilihan produk (FS-10, kontrak §3 "Kelola pilihan produk", PRD FR-19).
// Satu controller untuk dua daftar: kategori dan satuan. Nama tabel/kolom SQL hanya
// diambil dari konstanta di bawah, tidak pernah dari input.
export const CATEGORY = Object.freeze({
    model: 'productCategory', table: 'product_categories', productColumn: 'category', label: 'Kategori',
});
export const UNIT = Object.freeze({
    model: 'productUnit', table: 'product_units', productColumn: 'unit', label: 'Satuan',
});

function duplicateName(kind, name) {
    const message = `${kind.label} ${name} sudah ada.`;
    return new HttpException({
        status: 409, title: 'Conflict', code: 'DUPLICATE_NAME',
        detail: message, errors: [{ path: '/name', message }],
    });
}

function notFound(kind) {
    return new HttpException({
        status: 404, title: 'Not Found', code: 'NOT_FOUND',
        detail: `${kind.label} tidak ditemukan.`,
    });
}

function optionInUse(kind, name, productCount, action) {
    const message = `${kind.label} ${name} dipakai ${productCount} produk, tidak dapat ${action}.`;
    return new HttpException({
        status: 409, title: 'Conflict', code: 'OPTION_IN_USE',
        detail: message, errors: [{ path: '/name', message, product_count: productCount }],
    });
}

export function createProductOptionController({ prisma, kind }) {
    const table = Prisma.raw(`"${kind.table}"`);
    const column = Prisma.raw(`"${kind.productColumn}"`);

    // Opsi dianggap dipakai bila ada produk mana pun (aktif atau arsip) dengan nama
    // yang sama setelah trim dan tanpa beda kapital.
    async function countProducts(tx, name) {
        const rows = await tx.$queryRaw`
            SELECT count(*)::int AS n FROM products
            WHERE lower(btrim(${column})) = lower(btrim(${name}))`;
        return rows[0].n;
    }

    async function findDuplicate(tx, name, excludeId = null) {
        const rows = await tx.$queryRaw`
            SELECT id FROM ${table}
            WHERE lower(btrim(name)) = lower(btrim(${name}))
              AND (${excludeId}::uuid IS NULL OR id <> ${excludeId}::uuid)
            LIMIT 1`;
        return rows.length > 0;
    }

    // Kunci baris opsi supaya hitung pemakaian dan ubah/hapus tidak berbalapan.
    async function lockOption(tx, name) {
        const rows = await tx.$queryRaw`SELECT id, name FROM ${table} WHERE name = ${name} FOR UPDATE`;
        if (rows.length === 0) throw notFound(kind);
        return rows[0];
    }

    function mapUniqueViolation(err, name) {
        if (err?.code === 'P2002') return duplicateName(kind, name);
        return err;
    }

    return {
        // GET — daftar { name, product_count } urut nama, format daftar kontrak §1.
        async list(req, res, next) {
            try {
                const { page, page_size: pageSize } = req.validatedQuery;
                const [total, rows] = await Promise.all([
                    prisma[kind.model].count(),
                    prisma.$queryRaw`
                        SELECT o.id, o.name, count(p.id)::int AS product_count
                        FROM ${table} o
                        LEFT JOIN products p ON lower(btrim(p.${column})) = lower(btrim(o.name))
                        GROUP BY o.id, o.name
                        ORDER BY o.name, o.id
                        LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
                ]);
                return res.status(200).json({
                    data: rows.map((r) => ({ name: r.name, product_count: r.product_count })),
                    page,
                    page_size: pageSize,
                    total,
                });
            } catch (err) {
                return next(err);
            }
        },

        // POST — 201 { name }; duplikat ternormalisasi 409 DUPLICATE_NAME.
        async create(req, res, next) {
            const { name } = req.validatedBody;
            try {
                if (await findDuplicate(prisma, name)) throw duplicateName(kind, name);
                const created = await prisma[kind.model].create({ data: { name } });
                return res.status(201).json({ name: created.name });
            } catch (err) {
                return next(mapUniqueViolation(err, name));
            }
        },

        // PATCH /{name} — 200 { name }; dipakai produk 409 OPTION_IN_USE.
        async rename(req, res, next) {
            const { name } = req.validatedBody;
            try {
                const updated = await prisma.$transaction(async (tx) => {
                    const option = await lockOption(tx, req.validatedParams.name);
                    const productCount = await countProducts(tx, option.name);
                    if (productCount > 0) throw optionInUse(kind, option.name, productCount, 'diubah namanya');
                    if (await findDuplicate(tx, name, option.id)) throw duplicateName(kind, name);
                    return tx[kind.model].update({ where: { id: option.id }, data: { name } });
                });
                return res.status(200).json({ name: updated.name });
            } catch (err) {
                return next(mapUniqueViolation(err, name));
            }
        },

        // DELETE /{name} — 204; dipakai produk 409 OPTION_IN_USE.
        async remove(req, res, next) {
            try {
                await prisma.$transaction(async (tx) => {
                    const option = await lockOption(tx, req.validatedParams.name);
                    const productCount = await countProducts(tx, option.name);
                    if (productCount > 0) throw optionInUse(kind, option.name, productCount, 'dihapus');
                    await tx[kind.model].delete({ where: { id: option.id } });
                });
                return res.status(204).end();
            } catch (err) {
                return next(err);
            }
        },
    };
}
