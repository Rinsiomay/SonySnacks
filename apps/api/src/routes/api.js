import { Router } from 'express';
import Joi from 'joi';
import { validateQuery, validateParams, validateBody } from '../middlewares/validate.js';
import { createPublicController } from '../controllers/public.js';
import { createAuthController } from '../controllers/auth.js';
import { createDashboardController } from '../controllers/dashboard.js';
import { checkOrigin, noStore, requireAuth } from '../middlewares/auth.js';

// Peta seluruh endpoint API — kontrak: docs/kontrak-api.md, base /api/v1.
// Satu tempat untuk melihat seluruh permukaan API; logika ada di controllers/.

// ---------- Skema validasi per endpoint (kontrak §1) ----------

// Katalog publik: page mulai 1, page_size default 20, maks 100.
const listQuerySchema = Joi.object({
    page: Joi.number().integer().min(1).default(1),
    page_size: Joi.number().integer().min(1).max(100).default(20),
});

const idParamSchema = Joi.object({
    id: Joi.string().trim().guid().required(),
});


const loginBodySchema = Joi.object({
    username: Joi.string().trim().min(1).max(50).required(),
    password: Joi.string().min(1).max(200).required(),
});

const periodQuerySchema = Joi.object({
    from: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/),
    to: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/),
});

// ---------- Deklarasi endpoint ----------

export function createApiRouter({ prisma }) {
    const router = Router();
    const publicController = createPublicController({ prisma });
    const authController = createAuthController({ prisma });
    const dashboardController = createDashboardController({ prisma });

    // Katalog publik (FS-02)
    router.get('/public/products', validateQuery(listQuerySchema), publicController.listProducts);
    router.get('/public/products/:id', validateParams(idParamSchema), publicController.detailProduct);

     // Login dan dashboard privat (FS-03).
    router.post('/auth/login', checkOrigin, noStore, validateBody(loginBodySchema), authController.login);
    router.get('/auth/me', noStore, requireAuth({ prisma }), authController.me);
    router.post('/auth/logout', checkOrigin, noStore, authController.logout);
    router.get('/dashboard/overview', noStore, requireAuth({ prisma }),
        validateQuery(periodQuerySchema), dashboardController.overview);

    // Produk/stok/barang masuk (FS-04) menyusul di sini
    // dst. — satu blok per tugas, sesuai kontrak

    return router;
}
