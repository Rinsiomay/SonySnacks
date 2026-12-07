// Data seed SEMENTARA untuk pengembangan (FS-01). Bukan data asli Sony Snack.
// - Tidak memuat identitas toko atau sales: semua mitra bernama "Mitra Dummy ...".
// - Basreng dan Kerupuk mengikuti fixture TRX-025 (docs/kontrak-api.md §10).
// - Stok awal dicatat seperti alur Tambah Produk: barang masuk opening_stock + item + mutasi.
// - Daftar pilihan produk (FS-10): satuan pak/toples/bal dan kategori yang dipakai PRODUCTS.
// PERHATIAN: seed mengosongkan SEMUA tabel dulu supaya bisa dijalankan ulang tanpa data dobel.
import bcrypt from 'bcryptjs';
import { createPrisma } from '../src/db.js';

const ADMIN = { username: 'admin', name: 'Admin Sony Snack' };

const PRODUCTS = [
  { sku: 'SKU-0001', name: 'Basreng', category: 'Keripik', unit: 'bal', purchasePrice: 11000n, normalSalePrice: 14000n, stock: 50,
    description: 'Bakso goreng renyah, contoh data seed.' },
  { sku: 'SKU-0002', name: 'Kerupuk', category: 'Kerupuk', unit: 'bal', purchasePrice: 7000n, normalSalePrice: 10000n, stock: 40,
    description: 'Kerupuk renyah, contoh data seed.' },
  { sku: 'SKU-0003', name: 'Keripik Singkong Balado', category: 'Keripik', unit: 'pak', purchasePrice: 9000n, normalSalePrice: 12000n, stock: 30,
    description: 'Keripik singkong bumbu balado, contoh data seed.' },
  // Tanpa harga normal: wizard penjualan harus meminta harga manual.
  { sku: 'SKU-0004', name: 'Makaroni Pedas', category: 'Makaroni', unit: 'toples', purchasePrice: 15000n, normalSalePrice: null, stock: 12,
    description: 'Makaroni goreng pedas, contoh data seed.' },
  // Stok 0: untuk keadaan stok kosong. Tetap tampil di katalog publik.
  { sku: 'SKU-0005', name: 'Kacang Atom', category: 'Kacang', unit: 'pak', purchasePrice: 8000n, normalSalePrice: 11000n, stock: 0,
    description: 'Kacang atom gurih, contoh data seed.' },
];

const PARTNERS = [
  { code: 'MTR-0001', name: 'Mitra Dummy Toko 01', type: 'toko', termsNote: 'Data dummy untuk pengembangan.',
    prices: { Basreng: 14000n, Kerupuk: 10000n } },
  { code: 'MTR-0002', name: 'Mitra Dummy Sales 01', type: 'sales', termsNote: 'Data dummy untuk pengembangan.',
    prices: { Basreng: 13500n, 'Keripik Singkong Balado': 11500n } },
];

// Isi awal daftar pilihan produk (FS-10). Kategori diturunkan dari PRODUCTS supaya
// setiap produk seed memakai kategori yang ada di daftar.
const PRODUCT_UNITS = ['pak', 'toples', 'bal'];
const PRODUCT_CATEGORIES = [...new Set(PRODUCTS.map((p) => p.category))];

const TABLES = [
  'stock_movements', 'correction_logs', 'transaction_items', 'transactions', 'partner_prices', 'partners',
  'products', 'idempotency_requests', 'auth_sessions', 'users', 'historical_daily_revenue', 'revenue_forecasts',
  'product_categories', 'product_units',
];

// Tanggal usaha hari ini di zona Asia/Jakarta, sebagai nilai kolom DATE.
function businessDateToday() {
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
  return new Date(`${ymd}T00:00:00Z`);
}

async function main() {
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  if (!adminPassword) throw new Error('SEED_ADMIN_PASSWORD belum diisi di apps/api/.env');
  const passwordHash = await bcrypt.hash(adminPassword, 12);
  const today = businessDateToday();

  const prisma = createPrisma();
  try {
    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`TRUNCATE TABLE ${TABLES.map((t) => `"${t}"`).join(', ')} RESTART IDENTITY CASCADE`);

      await tx.productUnit.createMany({ data: PRODUCT_UNITS.map((name) => ({ name })) });
      await tx.productCategory.createMany({ data: PRODUCT_CATEGORIES.map((name) => ({ name })) });

      const admin = await tx.user.create({ data: { ...ADMIN, passwordHash } });

      const productIds = {};
      let stockInNumber = 0;
      for (const { stock, ...product } of PRODUCTS) {
        const created = await tx.product.create({ data: { ...product, stock } });
        productIds[created.name] = created.id;
        if (stock === 0) continue;

        stockInNumber += 1;
        const transaction = await tx.transaction.create({
          data: {
            number: `BM-${String(stockInNumber).padStart(3, '0')}`,
            type: 'barang_masuk',
            date: today,
            stockInSource: 'opening_stock',
            channel: 'dashboard',
            recordedBy: admin.id,
            items: {
              create: {
                productId: created.id,
                productName: created.name,
                quantity: stock,
                unit: created.unit,
                purchasePrice: created.purchasePrice,
              },
            },
          },
          include: { items: true },
        });
        await tx.stockMovement.create({
          data: {
            transactionId: transaction.id,
            transactionItemId: transaction.items[0].id,
            direction: 'in',
            quantity: stock,
            stockBefore: 0,
            stockAfter: stock,
            createdBy: admin.id,
          },
        });
      }

      for (const { prices, ...partner } of PARTNERS) {
        await tx.partner.create({
          data: {
            ...partner,
            prices: {
              create: Object.entries(prices).map(([productName, salePrice]) => ({
                productId: productIds[productName],
                salePrice,
              })),
            },
          },
        });
      }
    });
    console.log(`Seed selesai: 1 admin, ${PRODUCTS.length} produk, ${PARTNERS.length} mitra dummy, `
      + `${PRODUCT_CATEGORIES.length} kategori, ${PRODUCT_UNITS.length} satuan.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
