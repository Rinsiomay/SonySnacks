import express from 'express';
import swaggerUi from 'swagger-ui-express';
import { createApiRouter } from './routes/api.js';
import { buildOpenApi } from './docs/openapi.js';
import { sendProblem } from './utils/problem.js';
import { HttpException } from './exceptions/http-exception.js';

export function createApp({ prisma, bot, salePreviews }) {
    const app = express();
    app.disable('x-powered-by');
    // Body mentah disimpan untuk verifikasi tanda tangan webhook (FS-08).
    app.use(express.json({ verify: (req, _res, buf) => { req.rawBody = buf; } }));

    const apiRouter = createApiRouter({ prisma, bot, salePreviews });
    // Dokumentasi yang bisa dicoba langsung (Swagger UI), dibangkitkan dari router di atas.
    // API_DOCS=off mematikannya (misalnya di produksi bila tidak ingin dibuka publik).
    if (process.env.API_DOCS !== 'off') {
        const { spec } = buildOpenApi(apiRouter);
        app.get('/api/v1/openapi.json', (req, res) => res.json(spec));
        app.use('/api/v1/docs', swaggerUi.serve, swaggerUi.setup(spec, {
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