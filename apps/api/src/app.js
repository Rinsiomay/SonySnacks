import express from 'express';
import { createApiRouter } from './routes/api.js';
import { sendProblem } from './utils/problem.js';

export function createApp({ prisma }) {
    const app = express();
    app.disable('x-powered-by');
    app.use(express.json());

    app.use('/api/v1', createApiRouter({ prisma }));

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
        const status = Number(err.status || err.statusCode) || 0;
        console.error(err);
        if (status === 400 ) {
            return sendProblem(res, {
                status: 400,
                title: 'Bad Request',
                code: 'INVALID_REQUEST',
                detail: 'Body atau header permintaan tidak valid',
            });
        }
        return sendProblem(res, {
            status: 500,
            title: 'Internal Server Error',
            code: 'INTERNAL_ERROR',
            detail: 'Terjadi kesalahan pada server',
        });
    });

    return app;
}
