import { sendProblem } from '../utils/problem.js';
// Satu satunya field yang boleh tampil ke publik (kontrak §2: PublicProduct).
const PUBLIC_PRODUCT_SELECT = {
    id: true,
    name: true,
    description: true,
    photoUrl: true,
};
function toPublicProduct(row) {
    return {
        id: row.id,
        name: row.name,
        description: row.description,
        photo_url: row.photoUrl,
    };
}
// Logika baca katalog publik: baca Prisma, susun respons sesuai kontrak.
export function createPublicController({ prisma }) {
    return {
        // GET /public/products — hanya produk aktif, urut nama, id pemecah seri.
        async listProducts(req, res, next) {
            try {
                const { page, page_size: pageSize } = req.validatedQuery;
                const where = { active: true };
                const [total, rows] = await Promise.all([
                    prisma.product.count({ where }),
                    prisma.product.findMany({
                        where,
                        select: PUBLIC_PRODUCT_SELECT,
                        orderBy: [{ name: 'asc' }, { id: 'asc' }],
                        skip: (page - 1) * pageSize,
                        take: pageSize,
                    }),
                ]);
                return res.status(200).json({
                    data: rows.map(toPublicProduct),
                    page,
                    page_size: pageSize,
                    total,
                });
            } catch (err) {
                return next(err);
            }
        },
        // GET /public/products/{id} — produk aktif, atau 404 (termasuk nonaktif).
        async detailProduct(req, res, next) {
            try {
                const product = await prisma.product.findFirst({
                    where: { id: req.validatedParams.id, active: true },
                    select: PUBLIC_PRODUCT_SELECT,
                });
                if (!product) {
                    return sendProblem(res, {
                        status: 404,
                        title: 'Not Found',
                        code: 'NOT_FOUND',
                        detail: 'Produk tidak ditemukan.',
                    });
                }
                return res.status(200).json(toPublicProduct(product));
            } catch (err) {
                return next(err);
            }
        },
    };
}