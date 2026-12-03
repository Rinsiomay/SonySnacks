import { Router } from 'express';
import Joi from 'joi';
import { validateQuery, validateParams } from '../middlewares/validate.js';
import { createPublicController } from '../controllers/public.js';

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

// ---------- Deklarasi endpoint ----------

export function createApiRouter({ prisma }) {
    const router = Router();
    const publicController = createPublicController({ prisma });

    // Katalog publik (FS-02)
    router.get('/public/products', validateQuery(listQuerySchema), publicController.listProducts);
    router.get('/public/products/{id}', validateParams(idParamSchema), publicController.detailProduct);

    // Login & dashboard privat (FS-03) menyusul di sini
    // Produk/stok/barang masuk (FS-04) menyusul di sini
    // dst. — satu blok per tugas, sesuai kontrak

    return router;
}
