import { Router } from 'express';
import Joi from 'joi';
import { validateQuery, validateParams, validateBody } from '../middlewares/validate.js';
import { createPublicController } from '../controllers/public.js';
import { createAuthController } from '../controllers/auth.js';
import { createDashboardController } from '../controllers/dashboard.js';
import { CATEGORY, UNIT, createProductOptionController } from '../controllers/product-options.js';
import { createStockAdjustmentController } from '../controllers/stock-adjustments.js';
import { createAnalyticsController } from '../controllers/analytics.js';
import { checkOrigin, noStore, requireAuth } from '../middlewares/auth.js';
import { requireIdempotencyKey } from '../middlewares/idempotency.js';
import { parseYmd } from '../utils/business-date.js';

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

// Pilihan produk (FS-10). Panjang mengikuti kolom products.category (50) dan products.unit (10).
const categoryNameBodySchema = Joi.object({
    name: Joi.string().trim().min(1).max(50).required(),
});

const unitNameBodySchema = Joi.object({
    name: Joi.string().trim().min(1).max(10).required(),
});

const optionNameParamSchema = Joi.object({
    name: Joi.string().trim().min(1).required(),
});

// Penyesuaian stok (FS-10): stok bilangan bulat >= 0 dalam batas kolom int.
const stockCountSchema = Joi.number().integer().min(0).max(2147483647).required();
const stockAdjustmentBodySchema = Joi.object({
    counted_stock: stockCountSchema,
    expected_stock_before: stockCountSchema,
    reason: Joi.string().valid('selisih_hitung_fisik', 'pecah_kemasan', 'rusak', 'kedaluwarsa').required(),
    note: Joi.string().trim().allow('', null),
});

// Tren dan perkiraan (FS-11): from, to, group_by wajib; tanggal usaha YYYY-MM-DD yang benar-benar ada.
const ymdDate = Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/)
    .custom((value, helpers) => (parseYmd(value) ? value : helpers.error('any.invalid')));
const trendsForecastQuerySchema = Joi.object({
    from: ymdDate.required(),
    to: ymdDate.required(),
    group_by: Joi.string().valid('day', 'week', 'month').required(),
});

// ---------- Deklarasi endpoint ----------

export function createApiRouter({ prisma }) {
    const router = Router();
    const publicController = createPublicController({ prisma });
    const authController = createAuthController({ prisma });
    const dashboardController = createDashboardController({ prisma });
    const categoryController = createProductOptionController({ prisma, kind: CATEGORY });
    const unitController = createProductOptionController({ prisma, kind: UNIT });
    const stockAdjustmentController = createStockAdjustmentController({ prisma });
    const analyticsController = createAnalyticsController({ prisma });

    // Katalog publik (FS-02)
    router.get('/public/products', validateQuery(listQuerySchema), publicController.listProducts);
    router.get('/public/products/:id', validateParams(idParamSchema), publicController.detailProduct);

     // Login dan dashboard privat (FS-03).
    router.post('/auth/login', checkOrigin, noStore, validateBody(loginBodySchema), authController.login);
    router.get('/auth/me', noStore, requireAuth({ prisma }), authController.me);
    router.post('/auth/logout', checkOrigin, noStore, authController.logout);
    router.get('/dashboard/overview', noStore, requireAuth({ prisma }),
        validateQuery(periodQuerySchema), dashboardController.overview);

    // Pilihan produk dan penyesuaian stok (FS-10).
    router.get('/product-categories', noStore, requireAuth({ prisma }),
        validateQuery(listQuerySchema), categoryController.list);
    router.post('/product-categories', checkOrigin, noStore, requireAuth({ prisma }),
        validateBody(categoryNameBodySchema), categoryController.create);
    router.patch('/product-categories/:name', checkOrigin, noStore, requireAuth({ prisma }),
        validateParams(optionNameParamSchema), validateBody(categoryNameBodySchema), categoryController.rename);
    router.delete('/product-categories/:name', checkOrigin, noStore, requireAuth({ prisma }),
        validateParams(optionNameParamSchema), categoryController.remove);
    router.get('/product-units', noStore, requireAuth({ prisma }),
        validateQuery(listQuerySchema), unitController.list);
    router.post('/product-units', checkOrigin, noStore, requireAuth({ prisma }),
        validateBody(unitNameBodySchema), unitController.create);
    router.patch('/product-units/:name', checkOrigin, noStore, requireAuth({ prisma }),
        validateParams(optionNameParamSchema), validateBody(unitNameBodySchema), unitController.rename);
    router.delete('/product-units/:name', checkOrigin, noStore, requireAuth({ prisma }),
        validateParams(optionNameParamSchema), unitController.remove);
    router.post('/products/:id/stock-adjustments', checkOrigin, noStore, requireAuth({ prisma }),
        validateParams(idParamSchema), requireIdempotencyKey, validateBody(stockAdjustmentBodySchema),
        stockAdjustmentController.create);

    // Tren dan perkiraan pendapatan (FS-11).
    router.get('/analytics/trends-forecast', noStore, requireAuth({ prisma }),
        validateQuery(trendsForecastQuerySchema), analyticsController.trendsForecast);

    // Produk/stok/barang masuk (FS-04) menyusul di sini
    // dst. — satu blok per tugas, sesuai kontrak

    return router;
}
