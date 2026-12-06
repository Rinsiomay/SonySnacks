// Membuktikan seed sementara FS-01: isi sesuai fixture TRX-025, tanpa identitas mitra asli,
// stok awal tercatat sebagai barang masuk + mutasi, dan aman dijalankan ulang.
// PERHATIAN: tes ini menjalankan seed, yang mengosongkan semua tabel di database .env.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import bcrypt from 'bcryptjs';
import { connect } from './helpers/db.js';

function runSeed(env = {}) {
  return spawnSync(process.execPath, ['prisma/seed.js'], { env: { ...process.env, ...env }, encoding: 'utf8' });
}

let client;
before(async () => {
  for (let i = 0; i < 2; i += 1) {
    const result = runSeed();
    assert.equal(result.status, 0, `seed gagal: ${result.stderr}`);
  }
  client = await connect();
});
after(async () => { await client?.end(); });

test('seed menolak jalan bila SEED_ADMIN_PASSWORD kosong', () => {
  const result = runSeed({ SEED_ADMIN_PASSWORD: '' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /SEED_ADMIN_PASSWORD/);
});

test('ada tepat satu admin dengan kata sandi ter-hash bcrypt', async () => {
  const { rows } = await client.query('SELECT username, role, password_hash FROM users');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].username, 'admin');
  assert.equal(rows[0].role, 'admin');
  assert.notEqual(rows[0].password_hash, process.env.SEED_ADMIN_PASSWORD);
  assert.ok(await bcrypt.compare(process.env.SEED_ADMIN_PASSWORD, rows[0].password_hash));
});

test('Basreng dan Kerupuk cocok dengan fixture TRX-025 (modal Rp76.000)', async () => {
  const { rows } = await client.query(
    `SELECT name, unit, purchase_price::int AS purchase_price, normal_sale_price::int AS normal_sale_price
     FROM products WHERE name IN ('Basreng', 'Kerupuk') ORDER BY name`);
  assert.deepEqual(rows, [
    { name: 'Basreng', unit: 'bal', purchase_price: 11000, normal_sale_price: 14000 },
    { name: 'Kerupuk', unit: 'bal', purchase_price: 7000, normal_sale_price: 10000 },
  ]);
  assert.equal(5 * rows[0].purchase_price + 3 * rows[1].purchase_price, 76000);
});

test('mitra hanya data dummy, ada jenis toko dan sales', async () => {
  const { rows } = await client.query('SELECT name, type::text AS type, contact FROM partners ORDER BY name');
  assert.ok(rows.length >= 2);
  for (const row of rows) {
    assert.match(row.name, /^Mitra Dummy /);
    assert.equal(row.contact, null);
  }
  assert.deepEqual([...new Set(rows.map((r) => r.type))].sort(), ['sales', 'toko']);
});

test('harga acuan mitra toko dummy untuk Basreng dan Kerupuk sesuai TRX-025', async () => {
  const { rows } = await client.query(
    `SELECT p.name, pp.sale_price::int AS sale_price
     FROM partner_prices pp JOIN partners m ON m.id = pp.partner_id JOIN products p ON p.id = pp.product_id
     WHERE m.type = 'toko' AND p.name IN ('Basreng', 'Kerupuk') ORDER BY p.name`);
  assert.deepEqual(rows, [{ name: 'Basreng', sale_price: 14000 }, { name: 'Kerupuk', sale_price: 10000 }]);
});

test('setiap produk berstok punya tepat satu barang masuk opening_stock dengan item dan mutasi yang cocok', async () => {
  const { rows } = await client.query(
    `SELECT p.name, p.stock,
            count(DISTINCT t.id)::int AS transaction_count,
            min(i.quantity) AS item_quantity,
            min(m.stock_before) AS stock_before,
            max(m.stock_after) AS stock_after,
            count(m.id)::int AS movement_count
     FROM products p
     LEFT JOIN transaction_items i ON i.product_id = p.id
     LEFT JOIN transactions t ON t.id = i.transaction_id AND t.type = 'barang_masuk' AND t.stock_in_source = 'opening_stock'
     LEFT JOIN stock_movements m ON m.transaction_item_id = i.id AND m.correction_log_id IS NULL AND m.direction = 'in'
     GROUP BY p.id`);
  assert.ok(rows.some((r) => r.stock === 0), 'seed perlu satu produk berstok 0 untuk keadaan stok kosong');
  for (const row of rows) {
    if (row.stock === 0) {
      assert.equal(row.transaction_count, 0, `${row.name} berstok 0 tidak boleh punya transaksi stok awal`);
      continue;
    }
    assert.equal(row.transaction_count, 1, row.name);
    assert.equal(row.movement_count, 1, row.name);
    assert.equal(row.item_quantity, row.stock, row.name);
    assert.equal(row.stock_before, 0, row.name);
    assert.equal(row.stock_after, row.stock, row.name);
  }
});

test('daftar pilihan produk terisi dan memuat kategori serta satuan setiap produk (FS-10)', async () => {
  const units = await client.query('SELECT name FROM product_units ORDER BY name');
  assert.deepEqual(units.rows.map((r) => r.name), ['bal', 'pak', 'toples']);
  const categories = await client.query('SELECT name FROM product_categories ORDER BY name');
  const used = await client.query('SELECT DISTINCT category FROM products ORDER BY category');
  assert.deepEqual(categories.rows.map((r) => r.name), used.rows.map((r) => r.category));
  const { rows } = await client.query(
    `SELECT p.name FROM products p
     LEFT JOIN product_categories c ON lower(btrim(c.name)) = lower(btrim(p.category))
     LEFT JOIN product_units u ON lower(btrim(u.name)) = lower(btrim(p.unit))
     WHERE c.id IS NULL OR u.id IS NULL`);
  assert.deepEqual(rows, [], 'setiap produk seed harus memakai kategori dan satuan dari daftar');
});

test('menjalankan seed dua kali tidak membuat data dobel', async () => {
  const { rows } = await client.query(
    `SELECT (SELECT count(*) FROM transactions)::int AS transactions,
            (SELECT count(*) FROM products WHERE stock > 0)::int AS stocked_products,
            (SELECT count(*) FROM stock_movements)::int AS movements`);
  assert.equal(rows[0].transactions, rows[0].stocked_products);
  assert.equal(rows[0].movements, rows[0].stocked_products);
});
