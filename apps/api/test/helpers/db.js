import 'dotenv/config';
import assert from 'node:assert/strict';
import pg from 'pg';

export async function connect() {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  return client;
}

// Jalankan fn di dalam transaksi yang selalu di-rollback, supaya tes tidak meninggalkan data.
export async function inRollback(client, fn) {
  await client.query('BEGIN');
  try {
    await fn();
  } finally {
    await client.query('ROLLBACK');
  }
}

// Pastikan query ditolak database dengan kode SQLSTATE (dan nama constraint bila diberikan).
export async function expectDbError(client, sql, params, { code, constraint }) {
  await client.query('SAVEPOINT expect_error');
  let error;
  try {
    await client.query(sql, params);
  } catch (err) {
    error = err;
  }
  await client.query('ROLLBACK TO SAVEPOINT expect_error');
  assert.ok(error, `query seharusnya ditolak: ${sql}`);
  assert.equal(error.code, code, `kode SQLSTATE salah: ${error.message}`);
  if (constraint) assert.equal(error.constraint, constraint, `constraint salah: ${error.message}`);
}

export async function insertUser(client, username = 'tes_admin') {
  const { rows } = await client.query(
    `INSERT INTO users (username, password_hash, name) VALUES ($1, 'hash', 'Tes') RETURNING id`,
    [username],
  );
  return rows[0].id;
}

export async function insertProduct(client, { name = 'Produk Tes', sku = 'SKU-TES-1', stock = 10 } = {}) {
  const { rows } = await client.query(
    `INSERT INTO products (sku, name, category, unit, purchase_price, stock)
     VALUES ($1, $2, 'Keripik', 'bal', 11000, $3) RETURNING id`,
    [sku, name, stock],
  );
  return rows[0].id;
}

export async function insertStockIn(client, { userId, productId, number = 'BM-901', quantity = 5 }) {
  const trx = await client.query(
    `INSERT INTO transactions (number, type, date, stock_in_source, channel, recorded_by)
     VALUES ($1, 'barang_masuk', CURRENT_DATE, 'pabrik', 'dashboard', $2) RETURNING id`,
    [number, userId],
  );
  const transactionId = trx.rows[0].id;
  const item = await client.query(
    `INSERT INTO transaction_items (transaction_id, product_id, product_name, quantity, unit, purchase_price)
     VALUES ($1, $2, 'Produk Tes', $3, 'bal', 11000) RETURNING id`,
    [transactionId, productId, quantity],
  );
  return { transactionId, itemId: item.rows[0].id };
}

export async function insertMovement(client, { transactionId, itemId, userId, correctionLogId = null,
  direction = 'in', quantity = 5, stockBefore = 0, stockAfter = 5 }) {
  return client.query(
    `INSERT INTO stock_movements
       (transaction_id, transaction_item_id, correction_log_id, direction, quantity, stock_before, stock_after, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [transactionId, itemId, correctionLogId, direction, quantity, stockBefore, stockAfter, userId],
  );
}
