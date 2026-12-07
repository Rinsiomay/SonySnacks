// Membuktikan aturan skema di docs/kontrak-api.md §10 ditegakkan oleh database itu sendiri.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  connect, expectDbError, inRollback, insertMovement, insertProduct, insertStockIn, insertUser,
} from './helpers/db.js';

const CHECK = '23514';
const UNIQUE = '23505';
const FOREIGN_KEY = '23503';

let client;
before(async () => { client = await connect(); });
after(async () => { await client?.end(); });

describe('master produk dan mitra', () => {
  test('stok produk negatif ditolak', () => inRollback(client, async () => {
    const productId = await insertProduct(client);
    await expectDbError(client, 'UPDATE products SET stock = -1 WHERE id = $1', [productId],
      { code: CHECK, constraint: 'products_stock_check' });
  }));

  // FS-10: satuan kini daftar tersimpan (product_units) yang dijaga API, bukan CHECK tetap.
  test('satuan di luar isi awal diterima database (daftar dijaga API)', () => inRollback(client, async () => {
    const userId = await insertUser(client);
    const productId = await insertProduct(client);
    await client.query(`UPDATE products SET unit = 'dus' WHERE id = $1`, [productId]);
    const { itemId } = await insertStockIn(client, { userId, productId });
    const { rows } = await client.query(`UPDATE transaction_items SET unit = 'dus' WHERE id = $1 RETURNING unit`, [itemId]);
    assert.equal(rows[0].unit, 'dus');
  }));

  test('harga beli negatif ditolak', () => inRollback(client, async () => {
    const productId = await insertProduct(client);
    await expectDbError(client, 'UPDATE products SET purchase_price = -1 WHERE id = $1', [productId],
      { code: CHECK, constraint: 'products_purchase_price_check' });
  }));

  test('nama produk kembar beda kapital dan spasi ditolak', () => inRollback(client, async () => {
    await insertProduct(client, { name: 'Basreng Tes', sku: 'SKU-TES-1' });
    await expectDbError(client,
      `INSERT INTO products (sku, name, category, unit, purchase_price) VALUES ('SKU-TES-2', '  basreng TES ', 'Keripik', 'bal', 1)`,
      [], { code: UNIQUE, constraint: 'products_name_normalized_key' });
  }));

  test('nama mitra kembar beda kapital dan spasi ditolak', () => inRollback(client, async () => {
    await client.query(`INSERT INTO partners (code, name, type) VALUES ('MTR-T1', 'Mitra Tes', 'toko')`);
    await expectDbError(client,
      `INSERT INTO partners (code, name, type) VALUES ('MTR-T2', ' MITRA tes', 'sales')`,
      [], { code: UNIQUE, constraint: 'partners_name_normalized_key' });
  }));

  test('harga acuan dobel untuk pasangan mitra dan produk yang sama ditolak', () => inRollback(client, async () => {
    const productId = await insertProduct(client);
    const { rows } = await client.query(`INSERT INTO partners (code, name, type) VALUES ('MTR-T1', 'Mitra Tes', 'toko') RETURNING id`);
    const sql = 'INSERT INTO partner_prices (partner_id, product_id, sale_price) VALUES ($1, $2, 14000)';
    await client.query(sql, [rows[0].id, productId]);
    await expectDbError(client, sql, [rows[0].id, productId],
      { code: UNIQUE, constraint: 'partner_prices_partner_id_product_id_key' });
  }));
});

describe('transaksi dan item', () => {
  test('barang masuk tanpa asal barang ditolak', () => inRollback(client, async () => {
    const userId = await insertUser(client);
    await expectDbError(client,
      `INSERT INTO transactions (number, type, date, channel, recorded_by) VALUES ('BM-902', 'barang_masuk', CURRENT_DATE, 'dashboard', $1)`,
      [userId], { code: CHECK, constraint: 'transactions_type_fields_check' });
  }));

  test('penjualan ke mitra yang juga punya nama pembeli langsung ditolak', () => inRollback(client, async () => {
    const userId = await insertUser(client);
    const { rows } = await client.query(`INSERT INTO partners (code, name, type) VALUES ('MTR-T1', 'Mitra Tes', 'toko') RETURNING id`);
    await expectDbError(client,
      `INSERT INTO transactions (number, type, date, partner_id, partner_name, buyer_name, channel, recorded_by)
       VALUES ('TRX-902', 'penjualan', CURRENT_DATE, $1, 'Mitra Tes', 'Budi', 'dashboard', $2)`,
      [rows[0].id, userId], { code: CHECK, constraint: 'transactions_type_fields_check' });
  }));

  test('nomor transaksi yang tidak sesuai jenisnya ditolak', () => inRollback(client, async () => {
    const userId = await insertUser(client);
    await expectDbError(client,
      `INSERT INTO transactions (number, type, date, channel, recorded_by) VALUES ('BM-903', 'penjualan', CURRENT_DATE, 'dashboard', $1)`,
      [userId], { code: CHECK, constraint: 'transactions_number_check' });
  }));

  test('diskon persen lebih dari 100 ditolak', () => inRollback(client, async () => {
    const userId = await insertUser(client);
    await expectDbError(client,
      `INSERT INTO transactions (number, type, date, channel, discount_type, discount_value, recorded_by)
       VALUES ('TRX-904', 'penjualan', CURRENT_DATE, 'dashboard', 'persen', 110, $1)`,
      [userId], { code: CHECK, constraint: 'transactions_discount_check' });
  }));

  test('jumlah item nol ditolak', () => inRollback(client, async () => {
    const userId = await insertUser(client);
    const productId = await insertProduct(client);
    const { itemId } = await insertStockIn(client, { userId, productId });
    await expectDbError(client, 'UPDATE transaction_items SET quantity = 0 WHERE id = $1', [itemId],
      { code: CHECK, constraint: 'transaction_items_quantity_check' });
  }));

  test('produk yang sama dua kali dalam satu transaksi ditolak', () => inRollback(client, async () => {
    const userId = await insertUser(client);
    const productId = await insertProduct(client);
    const { transactionId } = await insertStockIn(client, { userId, productId });
    await expectDbError(client,
      `INSERT INTO transaction_items (transaction_id, product_id, product_name, quantity, unit, purchase_price)
       VALUES ($1, $2, 'Produk Tes', 1, 'bal', 11000)`,
      [transactionId, productId], { code: UNIQUE, constraint: 'transaction_items_transaction_id_product_id_key' });
  }));
});

describe('pilihan produk (FS-10)', () => {
  test('kategori kembar beda kapital dan spasi ditolak', () => inRollback(client, async () => {
    await client.query(`INSERT INTO product_categories (name) VALUES ('Biskuit')`);
    await expectDbError(client, `INSERT INTO product_categories (name) VALUES (' biskuit ')`, [],
      { code: UNIQUE, constraint: 'product_categories_name_normalized_key' });
  }));

  test('satuan kembar beda kapital dan spasi ditolak', () => inRollback(client, async () => {
    await client.query(`INSERT INTO product_units (name) VALUES ('dus')`);
    await expectDbError(client, `INSERT INTO product_units (name) VALUES (' DUS ')`, [],
      { code: UNIQUE, constraint: 'product_units_name_normalized_key' });
  }));

  test('nama pilihan kosong ditolak', () => inRollback(client, async () => {
    await expectDbError(client, `INSERT INTO product_categories (name) VALUES ('  ')`, [],
      { code: CHECK, constraint: 'product_categories_name_not_blank_check' });
    await expectDbError(client, `INSERT INTO product_units (name) VALUES ('  ')`, [],
      { code: CHECK, constraint: 'product_units_name_not_blank_check' });
  }));
});

describe('penyesuaian stok (FS-10)', () => {
  test('penyesuaian stok bernomor PS dengan alasan diterima', () => inRollback(client, async () => {
    const userId = await insertUser(client);
    const { rows } = await client.query(
      `INSERT INTO transactions (number, type, date, channel, adjustment_reason, recorded_by)
       VALUES ('PS-901', 'penyesuaian_stok', CURRENT_DATE, 'dashboard', 'rusak', $1) RETURNING id`,
      [userId]);
    assert.equal(rows.length, 1);
  }));

  test('penyesuaian stok tanpa alasan atau dengan asal barang ditolak', () => inRollback(client, async () => {
    const userId = await insertUser(client);
    await expectDbError(client,
      `INSERT INTO transactions (number, type, date, channel, recorded_by) VALUES ('PS-902', 'penyesuaian_stok', CURRENT_DATE, 'dashboard', $1)`,
      [userId], { code: CHECK, constraint: 'transactions_type_fields_check' });
    await expectDbError(client,
      `INSERT INTO transactions (number, type, date, channel, adjustment_reason, stock_in_source, recorded_by)
       VALUES ('PS-903', 'penyesuaian_stok', CURRENT_DATE, 'dashboard', 'rusak', 'pabrik', $1)`,
      [userId], { code: CHECK, constraint: 'transactions_type_fields_check' });
  }));

  test('penjualan atau barang masuk dengan alasan penyesuaian ditolak', () => inRollback(client, async () => {
    const userId = await insertUser(client);
    await expectDbError(client,
      `INSERT INTO transactions (number, type, date, channel, adjustment_reason, recorded_by)
       VALUES ('TRX-905', 'penjualan', CURRENT_DATE, 'dashboard', 'rusak', $1)`,
      [userId], { code: CHECK, constraint: 'transactions_type_fields_check' });
    await expectDbError(client,
      `INSERT INTO transactions (number, type, date, channel, stock_in_source, adjustment_reason, recorded_by)
       VALUES ('BM-906', 'barang_masuk', CURRENT_DATE, 'dashboard', 'pabrik', 'rusak', $1)`,
      [userId], { code: CHECK, constraint: 'transactions_type_fields_check' });
  }));

  test('penyesuaian stok bernomor selain PS ditolak', () => inRollback(client, async () => {
    const userId = await insertUser(client);
    await expectDbError(client,
      `INSERT INTO transactions (number, type, date, channel, adjustment_reason, recorded_by)
       VALUES ('BM-907', 'penyesuaian_stok', CURRENT_DATE, 'dashboard', 'rusak', $1)`,
      [userId], { code: CHECK, constraint: 'transactions_number_check' });
  }));

  test('alasan penyesuaian di luar enum ditolak', () => inRollback(client, async () => {
    const userId = await insertUser(client);
    await expectDbError(client,
      `INSERT INTO transactions (number, type, date, channel, adjustment_reason, recorded_by)
       VALUES ('PS-908', 'penyesuaian_stok', CURRENT_DATE, 'dashboard', 'hilang', $1)`,
      [userId], { code: '22P02' });
  }));
});

describe('mutasi stok', () => {
  test('mutasi awal kedua untuk item yang sama ditolak', () => inRollback(client, async () => {
    const userId = await insertUser(client);
    const productId = await insertProduct(client);
    const { transactionId, itemId } = await insertStockIn(client, { userId, productId });
    await insertMovement(client, { transactionId, itemId, userId });
    await expectDbError(client,
      `INSERT INTO stock_movements (transaction_id, transaction_item_id, direction, quantity, stock_before, stock_after, created_by)
       VALUES ($1, $2, 'in', 5, 5, 10, $3)`,
      [transactionId, itemId, userId], { code: UNIQUE, constraint: 'stock_movements_initial_item_key' });
  }));

  test('mutasi koreksi untuk item yang sudah punya mutasi awal diterima', () => inRollback(client, async () => {
    const userId = await insertUser(client);
    const productId = await insertProduct(client);
    const { transactionId, itemId } = await insertStockIn(client, { userId, productId });
    await insertMovement(client, { transactionId, itemId, userId });
    const log = await client.query(
      `INSERT INTO correction_logs (transaction_id, revision_before, revision_after, data_before, data_after, created_by)
       VALUES ($1, 1, 2, '{}', '{}', $2) RETURNING id`,
      [transactionId, userId]);
    const { rows } = await insertMovement(client, {
      transactionId, itemId, userId, correctionLogId: log.rows[0].id,
      direction: 'out', quantity: 2, stockBefore: 5, stockAfter: 3,
    });
    assert.equal(rows.length, 1);
  }));

  test('mutasi yang menunjuk item dari transaksi lain ditolak', () => inRollback(client, async () => {
    const userId = await insertUser(client);
    const productId = await insertProduct(client);
    const first = await insertStockIn(client, { userId, productId, number: 'BM-905' });
    const second = await insertStockIn(client, { userId, productId, number: 'BM-906' });
    await expectDbError(client,
      `INSERT INTO stock_movements (transaction_id, transaction_item_id, direction, quantity, stock_before, stock_after, created_by)
       VALUES ($1, $2, 'in', 5, 0, 5, $3)`,
      [first.transactionId, second.itemId, userId],
      { code: FOREIGN_KEY, constraint: 'stock_movements_transaction_id_transaction_item_id_fkey' });
  }));

  test('mutasi yang menunjuk log koreksi dari transaksi lain ditolak', () => inRollback(client, async () => {
    const userId = await insertUser(client);
    const productId = await insertProduct(client);
    const first = await insertStockIn(client, { userId, productId, number: 'BM-905' });
    const second = await insertStockIn(client, { userId, productId, number: 'BM-906' });
    const log = await client.query(
      `INSERT INTO correction_logs (transaction_id, revision_before, revision_after, data_before, data_after, created_by)
       VALUES ($1, 1, 2, '{}', '{}', $2) RETURNING id`,
      [second.transactionId, userId]);
    await expectDbError(client,
      `INSERT INTO stock_movements (transaction_id, transaction_item_id, correction_log_id, direction, quantity, stock_before, stock_after, created_by)
       VALUES ($1, $2, $3, 'in', 1, 0, 1, $4)`,
      [first.transactionId, first.itemId, log.rows[0].id, userId],
      { code: FOREIGN_KEY, constraint: 'stock_movements_transaction_id_correction_log_id_fkey' });
  }));

  test('saldo sesudah yang tidak sesuai arah dan jumlah ditolak', () => inRollback(client, async () => {
    const userId = await insertUser(client);
    const productId = await insertProduct(client);
    const { transactionId, itemId } = await insertStockIn(client, { userId, productId });
    await expectDbError(client,
      `INSERT INTO stock_movements (transaction_id, transaction_item_id, direction, quantity, stock_before, stock_after, created_by)
       VALUES ($1, $2, 'out', 5, 10, 15, $3)`,
      [transactionId, itemId, userId], { code: CHECK, constraint: 'stock_movements_balance_check' });
  }));

  test('mutasi yang sudah tercatat tidak bisa diubah atau dihapus', () => inRollback(client, async () => {
    const userId = await insertUser(client);
    const productId = await insertProduct(client);
    const { transactionId, itemId } = await insertStockIn(client, { userId, productId });
    const { rows } = await insertMovement(client, { transactionId, itemId, userId });
    await expectDbError(client, 'UPDATE stock_movements SET quantity = 6, stock_after = 6 WHERE id = $1', [rows[0].id],
      { code: 'P0001' });
    await expectDbError(client, 'DELETE FROM stock_movements WHERE id = $1', [rows[0].id], { code: 'P0001' });
  }));
});

describe('revisi dan histori', () => {
  test('log koreksi yang tidak menaikkan revisi tepat satu ditolak', () => inRollback(client, async () => {
    const userId = await insertUser(client);
    const productId = await insertProduct(client);
    const { transactionId } = await insertStockIn(client, { userId, productId });
    await expectDbError(client,
      `INSERT INTO correction_logs (transaction_id, revision_before, revision_after, data_before, data_after, created_by)
       VALUES ($1, 1, 3, '{}', '{}', $2)`,
      [transactionId, userId], { code: CHECK, constraint: 'correction_logs_revision_check' });
  }));

  test('pendapatan historis dobel untuk tanggal dan sumber yang sama ditolak', () => inRollback(client, async () => {
    const sql = `INSERT INTO historical_daily_revenue (date, revenue, source, revenue_definition)
                 VALUES ('2026-01-05', 100000, 'dataset-tes', 'setelah_diskon')`;
    await client.query(sql);
    await expectDbError(client, sql, [], { code: UNIQUE, constraint: 'historical_daily_revenue_date_source_key' });
  }));

  test('perkiraan berstatus available tanpa nilai ditolak', () => inRollback(client, async () => {
    await expectDbError(client,
      `INSERT INTO revenue_forecasts (horizon, period_from, period_to, status) VALUES ('week', '2026-12-07', '2026-12-13', 'available')`,
      [], { code: CHECK, constraint: 'revenue_forecasts_status_check' });
  }));
});
