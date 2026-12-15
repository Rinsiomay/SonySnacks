import express from 'express';
import swaggerUi from 'swagger-ui-express';
import { createApiRouter } from './routes/api.js';
import { buildOpenApi } from './docs/openapi.js';
import { sendProblem } from './utils/problem.js';
import { HttpException } from './exceptions/http-exception.js';
import { ALLOWED_ORIGINS, requireAuth } from './middlewares/auth.js';

const READINESS_CACHE_MS = 5_000;

export function resolveDocsMode(value, nodeEnv) {
    const mode = String(value || '').trim().toLowerCase();
    if (mode === 'off' || mode === 'admin' || mode === 'open') return mode;
    return nodeEnv === 'production' ? 'admin' : 'open';
}
function requireAdmin(req, res, next) {
    if (req.user?.role === 'admin') return next();
    return next(new HttpException({
        status: 403, title: 'Forbidden', code: 'FORBIDDEN', detail: 'Hanya admin yang boleh membuka dokumentasi.',
    }));
}
// CORS hanya bila CORS_ALLOW_CREDENTIALS=true (frontend lintas origin). Origin harus ada di ALLOWED_ORIGINS, tanpa wildcard.
function corsMiddleware(req, res, next) {
    if (process.env.CORS_ALLOW_CREDENTIALS !== 'true') return next();
    const origin = req.headers.origin;
    if (!origin || !ALLOWED_ORIGINS.includes(origin)) return next();
    res.set('Access-Control-Allow-Origin', origin);
    res.set('Access-Control-Allow-Credentials', 'true');
    res.vary('Origin');
    if (req.method === 'OPTIONS') {
        res.set('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
        res.set('Access-Control-Allow-Headers', 'Content-Type, Idempotency-Key');
        res.set('Access-Control-Max-Age', '600');
        return res.status(204).end();
    }
    return next();
}
// TRUST_PROXY: jumlah hop proxy tepercaya di depan api (Caddy = 1) agar req.ip memakai X-Forwarded-For.
// Kosong, false, atau bukan angka positif = mati (bawaan Express): X-Forwarded-For diabaikan.
export function resolveTrustProxy(value) {
    const hops = Number(String(value ?? '').trim());
    return Number.isInteger(hops) && hops > 0 ? hops : false;
}
export function createApp({ prisma, bot, salePreviews }) {
    const app = express();
    app.disable('x-powered-by');
    app.set('trust proxy', resolveTrustProxy(process.env.TRUST_PROXY));
    // Body mentah disimpan untuk verifikasi tanda tangan webhook (FS-08).
    app.use(express.json({ verify: (req, _res, buf) => { req.rawBody = buf; } }));

    app.use(corsMiddleware);
    // Pemeriksaan hidup untuk proxy dan verifikasi deploy; di luar router versi agar tidak masuk OpenAPI.
    app.get('/healthz', (req, res) => {
        res.set('Cache-Control', 'no-store').json({ status: 'ok' });
    });
    let readinessResult;
    let readinessProbe;
    async function checkDatabase() {
        let ready;
        try {
            await prisma.$queryRaw`SELECT 1`;
            ready = true;
        } catch {
            ready = false;
        }
        readinessResult = { ready, expiresAt: Date.now() + READINESS_CACHE_MS };
        return ready;
    }

    app.get('/readyz', async (req, res) => {
        res.set('Cache-Control', 'no-store');
        let ready;
        if (readinessResult && Date.now() < readinessResult.expiresAt) {
            ready = readinessResult.ready;
        } else {
            readinessProbe ??= checkDatabase().finally(() => { readinessProbe = undefined; });
            ready = await readinessProbe;
        }
        return ready ? res.json({ status: 'ok' }) : res.status(503).json({ status: 'unavailable' });
    });
    const apiRouter = createApiRouter({ prisma, bot, salePreviews });
    // Dokumentasi yang bisa dicoba langsung (Swagger UI), dibangkitkan dari router di atas.
    // API_DOCS: off = tidak dipasang; admin = hanya untuk sesi admin yang sah; open = terbuka.
    // Kosong: admin bila NODE_ENV=production, selain itu open (dev dan tes).
    const docsMode = resolveDocsMode(process.env.API_DOCS, process.env.NODE_ENV);
    if (docsMode !== 'off') {
        const { spec } = buildOpenApi(apiRouter);
        const gate = docsMode === 'admin' ? [requireAuth({ prisma }), requireAdmin] : [];
        app.get('/api/v1/openapi.json', ...gate, (req, res) => res.json(spec));
        app.use('/api/v1/docs', ...gate, swaggerUi.serve, swaggerUi.setup(spec, {
            customSiteTitle: 'Sony Snack API',
            swaggerOptions: { withCredentials: true, persistAuthorization: true },
        }));
    }
    app.use('/api/v1', apiRouter);

    app.use((req, res) => {
        sendProblem(res, {
            status: 404,
            title: 'Not Found',
            code: 'NOT_FOUND',
            detail: 'Endpoint tidak ditemukan',
        });
    });

    app.use((err, req, res, next) => {
        if (res.headersSent) return next(err);
        if (err instanceof HttpException) {
            return sendProblem(res, {
                status: err.status,
                title: err.title,
                code: err.code,
                detail: err.detail,
                errors: err.errors,
            });
        }
        const status = Number(err.status || err.statusCode) || 0;
        if (status === 400) {
            return sendProblem(res, {
                status: 400,
                title: 'Bad Request',
                code: 'INVALID_REQUEST',
                detail: 'Body atau header permintaan tidak valid',
            });
        }
        console.error(err); // log internal saja, tidak dikirim ke klien
        return sendProblem(res, {
            status: 500,
            title: 'Internal Server Error',
            code: 'INTERNAL_ERROR',
            detail: 'Terjadi kesalahan pada server',
        });
    });

    return app;
}
