import { Router } from 'express';
import Joi from 'joi';
import { validateQuery, validateParams, validateBody } from '../middlewares/validate.js';
import { createPublicController } from '../controllers/public.js';
import { createAuthController } from '../controllers/auth.js';
import { createDashboardController } from '../controllers/dashboard.js';
import { CATEGORY, UNIT, createProductOptionController } from '../controllers/product-options.js';
import { createStockAdjustmentController } from '../controllers/stock-adjustments.js';
import { createAnalyticsController } from '../controllers/analytics.js';
import { createProductController } from '../controllers/products.js';
import { createStockInController } from '../controllers/stock-in.js';
import { receivePhoto } from '../middlewares/photo-upload.js';
import { createPartnerController } from '../controllers/partners.js';
import { createWhatsappWebhookController } from '../controllers/whatsapp-webhook.js';
import { createTelegramWebhookController } from '../controllers/telegram-webhook.js';
import { createWahaWebhookController } from '../controllers/waha-webhook.js';
import { createSalesController } from '../controllers/sales.js';
import { createTransactionsController } from '../controllers/transactions.js';
import { createReportsController } from '../controllers/reports.js';
import { defaultSalePreviewStore } from '../utils/sale-preview.js';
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

// Produk dan barang masuk (FS-04). Harga rupiah dikirim sebagai string; Joi
// mengubahnya jadi digit tanpa titik supaya konsisten dengan format di web.
const rupiahSchema = Joi.string().trim()
    .pattern(/^(?:[0-9]+|[0-9]{1,3}(?:\.[0-9]{3})+)$/)
    .custom((value, helpers) => {
        const digits = value.replaceAll('.', '').replace(/^0+(?=[0-9])/, '');
        if (digits.length > 19 || (digits.length === 19 && digits > '9223372036854775807')) {
            return helpers.error('string.pattern.base');
        }
        return digits;
    });

const productListQuerySchema = Joi.object({
    q: Joi.string().trim().max(150),
    category: Joi.string().trim().max(50),
    page: Joi.number().integer().min(1).default(1),
    page_size: Joi.number().integer().min(1).max(100).default(20),
});

const descriptionSchema = Joi.string().trim().allow(null).empty('');

const productBodySchema = {
    name: Joi.string().trim().min(1).max(150),
    category: Joi.string().trim().min(1).max(50),
    description: descriptionSchema,
    purchase_price: rupiahSchema,
    normal_sale_price: rupiahSchema.allow(null),
    photo_upload_id: Joi.string().guid().allow(null),
};

const createProductBodySchema = Joi.object({
    name: productBodySchema.name.required(),
    category: productBodySchema.category.required(),
    unit: Joi.string().trim().min(1).max(10).required(),
    opening_stock: Joi.number().integer().min(0).max(2147483647).required(),
    purchase_price: productBodySchema.purchase_price.required(),
    normal_sale_price: productBodySchema.normal_sale_price,
    description: productBodySchema.description,
    photo_upload_id: Joi.string().guid(),
});

// Satuan dan stok hanya dibaca saat edit (PRD FR-04).
const updateProductBodySchema = Joi.object({
    ...productBodySchema,
    unit: Joi.any().forbidden(),
    stock: Joi.any().forbidden(),
}).min(1);

const stockInBodySchema = Joi.object({
    product_id: Joi.string().trim().guid().required(),
    quantity: Joi.number().integer().min(1).max(2147483647).required(),
    transaction_date: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).required()
        .custom((value, helpers) => (new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value
            ? value : helpers.error('string.pattern.base'))),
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

// Mitra dan harga acuan (FS-05, kontrak §4).
const partnerListQuerySchema = Joi.object({
    q: Joi.string().trim().max(150).allow(''),
    type: Joi.string().valid('toko', 'sales'),
    page: Joi.number().integer().min(1).default(1),
    page_size: Joi.number().integer().min(1).max(100).default(20),
});

const partnerContactSchema = Joi.string().trim().max(150).allow('', null)
    .custom((value) => (value === '' ? null : value));
const partnerNoteSchema = Joi.string().trim().allow('', null)
    .custom((value) => (value === '' ? null : value));

const createPartnerBodySchema = Joi.object({
    name: Joi.string().trim().min(1).max(150).required(),
    type: Joi.string().valid('toko', 'sales').required(),
    contact: partnerContactSchema,
    terms_note: partnerNoteSchema,
});

const updatePartnerBodySchema = Joi.object({
    name: Joi.string().trim().min(1).max(150),
    type: Joi.string().valid('toko', 'sales'),
    contact: partnerContactSchema,
    terms_note: partnerNoteSchema,
}).min(1);

const priceReferenceListQuerySchema = Joi.object({
    product_id: Joi.string().trim().guid(),
    page: Joi.number().integer().min(1).default(1),
    page_size: Joi.number().integer().min(1).max(100).default(20),
});

const updatePriceReferencesBodySchema = Joi.object({
    items: Joi.array().items(Joi.object({
        product_id: Joi.string().trim().guid().required(),
        sale_price: rupiahSchema.required(),
    })).min(1).required(),
});


// Penjualan (FS-06, kontrak §6). Potongan { type, value }: rp rupiah bulat (kolom
// DECIMAL(14,2)), persen desimal bertitik sampai 2 angka pecahan, dikanonikkan ("02.50" → "2.5").
const saleDiscountSchema = Joi.object({
    type: Joi.string().valid('rp', 'persen').required(),
    value: Joi.when('type', {
        is: 'rp',
        then: rupiahSchema.required().custom((value, helpers) => (value.length > 12
            ? helpers.error('string.pattern.base') : value)),
        otherwise: Joi.string().trim().pattern(/^\d{1,19}(?:\.\d{1,2})?$/).required()
            .custom((value) => {
                const [whole, fraction] = value.split('.');
                const decimals = fraction?.replace(/0+$/, '');
                return String(BigInt(whole)) + (decimals ? `.${decimals}` : '');
            }),
    }),
}).allow(null);
const saleDraftSchema = Joi.object({
    transaction_date: stockInBodySchema.extract('transaction_date'),
    buyer: Joi.object({
        type: Joi.string().valid('partner', 'direct').required(),
        partner_id: Joi.when('type', {
            is: 'partner',
            then: Joi.string().trim().guid().lowercase().required(),
            otherwise: Joi.any().forbidden(),
        }),
        name: Joi.when('type', {
            is: 'direct',
            then: Joi.string().trim().max(150).allow('', null),
            otherwise: Joi.any().forbidden(),
        }),
    }).required(),
    items: Joi.array().items(Joi.object({
        product_id: Joi.string().trim().guid().lowercase().required(),
        quantity: Joi.number().integer().min(1).max(2147483647).required(),
        price_mode: Joi.string().valid('auto', 'normal', 'manual').required(),
        sale_price: Joi.when('price_mode', {
            is: 'manual', then: rupiahSchema.required(), otherwise: Joi.any().forbidden(),
        }),
        discount: saleDiscountSchema,
    })).min(1).required(),
    discount: saleDiscountSchema,
    note: Joi.string().trim().allow('', null),
});
const saleBodySchema = saleDraftSchema.keys({
    preview_token: Joi.string().trim().guid().lowercase().required(),
});

// Riwayat, koreksi jumlah, dan rekap (FS-07).
const transactionListQuerySchema = Joi.object({
    from: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/),
    to: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/),
    type: Joi.string().valid('penjualan', 'barang_masuk', 'penyesuaian_stok'),
    product_id: Joi.string().trim().guid(),
    partner_name: Joi.string().trim().max(150),
    page: Joi.number().integer().min(1).default(1),
    page_size: Joi.number().integer().min(1).max(100).default(20),
});

const correctionDiscountSchema = Joi.object({
    type: Joi.string().valid('rp').required(),
    value: rupiahSchema.required(),
});

const correctionDryRunBodySchema = Joi.object({
    revision: Joi.number().integer().min(1).required(),
    items: Joi.array().items(Joi.object({
        item_id: Joi.string().trim().guid().required(),
        quantity: Joi.number().integer().min(1).max(2147483647).required(),
        discount: correctionDiscountSchema,
    })).min(1).required(),
    discount: correctionDiscountSchema,
});

const correctionCommitBodySchema = correctionDryRunBodySchema.keys({
    preview_token: Joi.string().trim().guid().lowercase().required(),
});

const salesSummaryQuerySchema = Joi.object({
    from: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).required(),
    to: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).required(),
});

// ---------- Deklarasi endpoint ----------

export function createApiRouter({ prisma, bot, salePreviews = defaultSalePreviewStore }) {
    const router = Router();
    const publicController = createPublicController({ prisma });
    const authController = createAuthController({ prisma });
    const dashboardController = createDashboardController({ prisma });
    const categoryController = createProductOptionController({ prisma, kind: CATEGORY });
    const unitController = createProductOptionController({ prisma, kind: UNIT });
    const stockAdjustmentController = createStockAdjustmentController({ prisma });
    const productController = createProductController({ prisma });
    const stockInController = createStockInController({ prisma });
    const partnerController = createPartnerController({ prisma });
    const salesController = createSalesController({ prisma, salePreviews });
    const transactionsController = createTransactionsController({ prisma, previewStore: salePreviews });
    const reportsController = createReportsController({ prisma });
    const analyticsController = createAnalyticsController({ prisma });
    const webhookController = createWhatsappWebhookController({ prisma, bot, salePreviews });
    const telegramController = createTelegramWebhookController({ prisma, bot, salePreviews });
    const wahaController = createWahaWebhookController({ prisma, bot, salePreviews });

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

    // Produk, foto, mutasi stok, dan barang masuk (FS-04).
    // photo-uploads didaftarkan sebelum /products/:id supaya tidak dibaca sebagai UUID.
    router.get('/products', noStore, requireAuth({ prisma }),
        validateQuery(productListQuerySchema), productController.list);
    router.post('/products/photo-uploads', checkOrigin, noStore, requireAuth({ prisma }),
        receivePhoto, productController.photoUpload);
    router.post('/products', checkOrigin, noStore, requireAuth({ prisma }),
        requireIdempotencyKey, validateBody(createProductBodySchema), productController.create);
    router.get('/products/:id', noStore, requireAuth({ prisma }),
        validateParams(idParamSchema), productController.detail);
    router.patch('/products/:id', checkOrigin, noStore, requireAuth({ prisma }),
        validateParams(idParamSchema), validateBody(updateProductBodySchema), productController.update);
    router.get('/products/:id/stock-movements', noStore, requireAuth({ prisma }),
        validateParams(idParamSchema), validateQuery(listQuerySchema), productController.stockMovements);
    router.post('/stock-in', checkOrigin, noStore, requireAuth({ prisma }),
        requireIdempotencyKey, validateBody(stockInBodySchema), stockInController.create);

    // Foto produk publik; hanya berkas yang dipakai produk aktif yang dilayani (FS-04).
    router.get('/uploads/products/:file', productController.photo);

    // Mitra dan harga acuan (FS-05).
    router.get('/partners', noStore, requireAuth({ prisma }),
        validateQuery(partnerListQuerySchema), partnerController.list);
    router.post('/partners', checkOrigin, noStore, requireAuth({ prisma }),
        validateBody(createPartnerBodySchema), partnerController.create);
    router.get('/partners/:id', noStore, requireAuth({ prisma }),
        validateParams(idParamSchema), partnerController.detail);
    router.patch('/partners/:id', checkOrigin, noStore, requireAuth({ prisma }),
        validateParams(idParamSchema), validateBody(updatePartnerBodySchema), partnerController.update);
    router.get('/partners/:id/price-references', noStore, requireAuth({ prisma }),
        validateParams(idParamSchema), validateQuery(priceReferenceListQuerySchema),
        partnerController.listPriceReferences);
    router.patch('/partners/:id/price-references', checkOrigin, noStore, requireAuth({ prisma }),
        validateParams(idParamSchema), validateBody(updatePriceReferencesBodySchema),
        partnerController.updatePriceReferences);

    // Catat penjualan (FS-06).
    router.post('/sales/calculate-preview', checkOrigin, noStore, requireAuth({ prisma }),
        validateBody(saleDraftSchema), salesController.preview);
    router.post('/sales', checkOrigin, noStore, requireAuth({ prisma }),
        requireIdempotencyKey, validateBody(saleBodySchema), salesController.create);

    // Riwayat, koreksi jumlah, dan rekap (FS-07).
    router.get('/transactions', noStore, requireAuth({ prisma }),
        validateQuery(transactionListQuerySchema), transactionsController.list);
    router.get('/transactions/:id', noStore, requireAuth({ prisma }),
        validateParams(idParamSchema), transactionsController.detail);
    router.post('/transactions/:id/corrections/dry-run', checkOrigin, noStore, requireAuth({ prisma }),
        validateParams(idParamSchema), validateBody(correctionDryRunBodySchema),
        transactionsController.dryRunCorrection);
    router.post('/transactions/:id/corrections/commit', checkOrigin, noStore, requireAuth({ prisma }),
        validateParams(idParamSchema), requireIdempotencyKey, validateBody(correctionCommitBodySchema),
        transactionsController.commitCorrection);
    router.get('/reports/sales-summary', noStore, requireAuth({ prisma }),
        validateQuery(salesSummaryQuerySchema), reportsController.salesSummary);
    // Tren dan perkiraan pendapatan (FS-11).
    router.get('/analytics/trends-forecast', noStore, requireAuth({ prisma }),
        validateQuery(trendsForecastQuerySchema), analyticsController.trendsForecast);

    // Webhook WhatsApp (FS-08, kontrak §12). Tanpa checkOrigin/requireAuth: kliennya BSP (Kapso),
    // bukan browser. Keamanannya tanda tangan webhook dan whitelist nomor pemilik.
    router.post('/webhooks/whatsapp', webhookController.receive);
    router.post('/webhooks/telegram', telegramController.receive);
    // WAHA (jalur produksi). Kliennya WAHA, bukan browser: tanpa checkOrigin/requireAuth, dijaga X-Webhook-Hmac.
    router.post('/webhooks/waha', wahaController.receive);
    // dst. — satu blok per tugas, sesuai kontrak

    return router;
}
