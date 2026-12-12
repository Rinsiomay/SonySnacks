// Data demo untuk mencoba bot: distributor camilan yang menitipkan barang ke beberapa toko (tanpa sales).
// Semua nama fiktif. Riwayat 3 minggu dibuat lewat fungsi simpan yang sama dengan dashboard
// (bookStockIn, previewSale + bookSale), jadi stok, mutasi, nomor TRX/BM, dan snapshot harga konsisten.
//
//   DATABASE_URL=postgresql://.../sonysnacks_bot node --env-file=.env scripts/seed-bot-demo.mjs
//
// PERHATIAN: mengosongkan semua tabel. Hanya mau jalan di database yang namanya mengandung "bot_demo"
// atau "sonysnacks_bot", supaya tidak pernah menimpa database pengembangan/tes.
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { createPrisma } from '../src/db.js';
import { bookSale, normalizeSaleDraft, previewSale } from '../src/controllers/sales.js';
import { bookStockIn } from '../src/controllers/stock-in.js';
import { createSalePreviewStore } from '../src/utils/sale-preview.js';
import { businessDateToday } from '../src/utils/business-date.js';
import { addDays } from '../src/bot/nlu/dates.js';

const url = process.env.DATABASE_URL ?? '';
if (!/sonysnacks_bot|bot_demo/.test(url)) {
    console.error('Tolak: DATABASE_URL harus menunjuk database demo bot (nama mengandung "sonysnacks_bot").');
    process.exit(1);
}
if (!process.env.SEED_ADMIN_PASSWORD) {
    console.error('SEED_ADMIN_PASSWORD belum diisi.');
    process.exit(1);
}

const DAYS = 21;
const PRODUCTS = [
    { sku: 'SKU-0001', name: 'Basreng', category: 'Keripik', unit: 'bal', purchasePrice: 11000n, normalSalePrice: 14000n },
    { sku: 'SKU-0002', name: 'Kerupuk', category: 'Kerupuk', unit: 'bal', purchasePrice: 7000n, normalSalePrice: 10000n },
    { sku: 'SKU-0003', name: 'Keripik Singkong Balado', category: 'Keripik', unit: 'pak', purchasePrice: 9000n, normalSalePrice: 12000n },
    { sku: 'SKU-0004', name: 'Makaroni Pedas', category: 'Makaroni', unit: 'toples', purchasePrice: 15000n, normalSalePrice: 19000n },
    { sku: 'SKU-0005', name: 'Kacang Atom', category: 'Kacang', unit: 'pak', purchasePrice: 8000n, normalSalePrice: 11000n },
];
const OPENING = { Basreng: 120, Kerupuk: 100, 'Keripik Singkong Balado': 80, 'Makaroni Pedas': 40, 'Kacang Atom': 60 };
const WEEKLY_RESTOCK = { Basreng: 60, Kerupuk: 45, 'Keripik Singkong Balado': 35, 'Makaroni Pedas': 15, 'Kacang Atom': 25 };
// Harga titip per toko (beda tiap toko). Toko D tidak punya harga Makaroni: memakai harga normal.
const SHOPS = [
    { code: 'TK-A', name: 'Toko A', prices: { Basreng: 14000n, Kerupuk: 10000n, 'Keripik Singkong Balado': 12000n, 'Makaroni Pedas': 19000n, 'Kacang Atom': 11000n } },
    { code: 'TK-B', name: 'Toko B', prices: { Basreng: 13500n, Kerupuk: 9500n, 'Keripik Singkong Balado': 11500n, 'Makaroni Pedas': 18500n, 'Kacang Atom': 10500n } },
    { code: 'TK-C', name: 'Toko C', prices: { Basreng: 14500n, Kerupuk: 10500n, 'Keripik Singkong Balado': 12500n, 'Makaroni Pedas': 20000n, 'Kacang Atom': 11500n } },
    { code: 'TK-D', name: 'Toko D', prices: { Basreng: 14000n, Kerupuk: 10000n, 'Kacang Atom': 11000n } },
];
const TABLES = [
    'stock_movements', 'correction_logs', 'transaction_items', 'transactions', 'partner_prices', 'partners',
    'products', 'idempotency_requests', 'auth_sessions', 'users', 'historical_daily_revenue', 'revenue_forecasts',
    'product_categories', 'product_units',
];

// Acak tetap (mulberry32) supaya data sama setiap kali dijalankan.
let state = 20261212;
function rand() {
    state |= 0; state = (state + 0x6D2B79F5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const between = (a, b) => a + Math.floor(rand() * (b - a + 1));

const prisma = createPrisma();
const previews = createSalePreviewStore();
try {
    await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${TABLES.map((t) => `"${t}"`).join(', ')} RESTART IDENTITY CASCADE`);
    await prisma.productUnit.createMany({ data: ['pak', 'toples', 'bal'].map((name) => ({ name })) });
    await prisma.productCategory.createMany({ data: [...new Set(PRODUCTS.map((p) => p.category))].map((name) => ({ name })) });
    const admin = await prisma.user.create({
        data: { username: 'admin', name: 'Admin Distributor', passwordHash: await bcrypt.hash(process.env.SEED_ADMIN_PASSWORD, 12) },
    });
    const recorder = { id: admin.id, name: admin.name };
    const products = {};
    for (const p of PRODUCTS) products[p.name] = await prisma.product.create({ data: { ...p, stock: 0, description: 'Data demo bot.' } });
    const shops = [];
    for (const { prices, ...shop } of SHOPS) {
        shops.push(await prisma.partner.create({
            data: {
                ...shop, type: 'toko', termsNote: 'Toko fiktif untuk demo bot.',
                prices: { create: Object.entries(prices).map(([name, salePrice]) => ({ productId: products[name].id, salePrice })) },
            },
        }));
    }

    const today = businessDateToday().ymd;
    const start = addDays(today, -DAYS);
    const stockIn = async (date, quantities) => {
        for (const [name, quantity] of Object.entries(quantities)) {
            await bookStockIn(prisma, {
                recorder, productId: products[name].id, quantity, transactionDate: date, note: 'Kiriman pabrik (demo)',
                channel: 'dashboard', operation: 'seed_bot_demo', requestKey: randomUUID(),
            });
        }
    };
    let sales = 0;
    let stockIns = Object.keys(OPENING).length;
    await stockIn(start, OPENING);
    for (let day = 0; day <= DAYS; day += 1) {
        const date = addDays(start, day);
        if (day > 0 && day % 7 === 0) {
            await stockIn(date, WEEKLY_RESTOCK);
            stockIns += Object.keys(WEEKLY_RESTOCK).length;
        }
        // Hari ini hanya sebagian (pagi), supaya "hari ini" tetap ada isinya tapi tidak penuh.
        const drops = date === today ? 2 : between(2, 4);
        const visited = new Set();
        for (let d = 0; d < drops; d += 1) {
            const shop = pick(shops.filter((s) => !visited.has(s.id)));
            visited.add(shop.id);
            const names = Object.keys(SHOPS.find((s) => s.name === shop.name).prices);
            const chosen = [...new Set(Array.from({ length: between(1, 3) }, () => pick(names)))];
            const draft = normalizeSaleDraft({
                transaction_date: date,
                buyer: { type: 'partner', partner_id: shop.id },
                items: chosen.map((name) => ({ product_id: products[name].id, quantity: between(2, 6), price_mode: 'auto' })),
            });
            const { body: preview } = await previewSale(prisma, { recorder, draft, previews });
            await bookSale(prisma, {
                recorder, draft, previewToken: preview.preview_token, channel: 'dashboard',
                operation: 'seed_bot_demo', requestKey: randomUUID(), previews,
            });
            sales += 1;
        }
    }
    const stock = await prisma.product.findMany({ select: { name: true, stock: true, unit: true }, orderBy: { name: 'asc' } });
    console.log(`Demo bot siap: ${SHOPS.length} toko, ${PRODUCTS.length} produk, ${sales} penjualan dan ${stockIns} barang masuk `
        + `dari ${start} s.d. ${today}.`);
    console.log('Stok akhir:', stock.map((s) => `${s.name} ${s.stock} ${s.unit}`).join(', '));
} finally {
    await prisma.$disconnect();
}
