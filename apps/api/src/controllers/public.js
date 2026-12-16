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
// Profil usaha publik (kontrak §2: GET /public/business-profile). Sumbernya konfigurasi publik Sony Snack di env,
// bukan database, karena alamat, URL Maps, dan nomor kontak yang sah masih menunggu Q-07 (PRD). Dibaca per
// permintaan. Mengembalikan null bila ada field kosong atau tidak sah, supaya katalog tidak menampilkan kontak
// setengah jadi. Aturan sah sama dengan parser web (apps/web/src/lib/public-catalog.ts).
export function readBusinessProfile(env = process.env) {
    const text = (key) => String(env[key] ?? '').trim();
    const profile = {
        name: text('PUBLIC_BUSINESS_NAME'),
        address: text('PUBLIC_BUSINESS_ADDRESS'),
        maps_url: text('PUBLIC_BUSINESS_MAPS_URL'),
        contact_name: text('PUBLIC_CONTACT_NAME'),
        whatsapp_number: text('PUBLIC_WHATSAPP_NUMBER').replace(/\D/g, ''),
    };
    if (!profile.name || !profile.address || !profile.contact_name) return null;
    if (!/^[1-9]\d{7,14}$/.test(profile.whatsapp_number)) return null;
    if (URL.parse(profile.maps_url)?.protocol !== 'https:') return null;
    return profile;
}
// Logika baca katalog publik: baca Prisma, susun respons sesuai kontrak.
export function createPublicController({ prisma, env = process.env }) {
    return {
        // GET /public/business-profile — tanpa sesi. 404 NOT_FOUND selama konfigurasi belum lengkap.
        businessProfile(req, res) {
            const profile = readBusinessProfile(env);
            if (!profile) {
                return sendProblem(res, {
                    status: 404,
                    title: 'Not Found',
                    code: 'NOT_FOUND',
                    detail: 'Profil usaha belum dikonfigurasi.',
                });
            }
            return res.status(200).json(profile);
        },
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