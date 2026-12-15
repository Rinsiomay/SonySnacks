import { HttpException } from '../exceptions/http-exception.js';
import { hashSessionToken, readSessionToken } from '../utils/session.js';

// Daftar Origin yang boleh mengubah data. Klien non-browser tanpa header Origin tetap boleh.
export const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || 'http://localhost:5173,http://localhost:3000')
    .split(',').map((s) => s.trim()).filter(Boolean);

export function noStore(req, res, next) {
    res.set('Cache-Control', 'no-store');
    return next();
}

export function checkOrigin(req, res, next) {
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
    const origin = req.headers.origin;
    if (!origin) return next();
    if (!ALLOWED_ORIGINS.includes(origin)) {
        return next(new HttpException({
            status: 403,
            title: 'Forbidden',
            code: 'FORBIDDEN',
            detail: 'Asal permintaan tidak diizinkan.',
        }));
    }
    return next();
}

// Pabrik middleware: Prisma disuntikkan, identitas selalu berasal dari sesi.
export function requireAuth({ prisma }) {
    return Object.assign(async (req, res, next) => {
        try {
            const token = readSessionToken(req);
            if (!token) {
                throw new HttpException({
                    status: 401, title: 'Unauthorized',
                    code: 'AUTH_REQUIRED', detail: 'Sesi tidak ditemukan.',
                });
            }
            const session = await prisma.authSession.findUnique({
                where: { tokenHash: hashSessionToken(token) },
                include: {
                    user: { select: { id: true, username: true, name: true, role: true } },
                },
            });
            if (!session || session.revokedAt || session.expiresAt <= new Date()) {
                throw new HttpException({
                    status: 401, title: 'Unauthorized',
                    code: 'AUTH_REQUIRED', detail: 'Sesi tidak sah atau sudah kedaluwarsa.',
                });
            }
            req.session = { id: session.id, expiresAt: session.expiresAt };
            req.user = session.user;
            return next();
        } catch (err) {
            return next(err);
        }
    }, { openapi: { auth: true } });
}