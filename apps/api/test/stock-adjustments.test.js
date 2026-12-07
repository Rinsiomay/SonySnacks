// Membuktikan penyesuaian stok FS-10 (kontrak §3 "Penyesuaian stok", §1 idempotensi):
// transaksi penyesuaian_stok PS-### dengan satu item dan satu mutasi, stok = counted_stock,
// PREVIEW_CHANGED / NO_CHANGES tanpa menulis apa pun, pengiriman ulang dengan key yang sama,
// dan transaksi lama tidak berubah.
// PERHATIAN: tes ini menjalankan seed, yang mengosongkan semua tabel di database .env.
import 'dotenv/config';
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { createPrisma } from '../src/db.js';
import { connect } from './helpers/db.js';

let server, base, prisma, client, cookie, basreng, kacang, openingSnapshot;
before(async () => {
    const seed = spawnSync(process.execPath, ['prisma/seed.js'], { encoding: 'utf8' });
    assert.equal(seed.status, 0, `seed gagal: ${seed.stderr}`);
    prisma = createPrisma();
    server = createApp({ prisma }).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}/api/v1`;
    client = await connect();
    const res = await fetch(`${base}/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: 'admin', password: process.env.SEED_ADMIN_PASSWORD }),
    });
    assert.equal(res.status, 200);
    cookie = (res.headers.get('set-cookie') || '').split(';')[0];
    const { rows } = await client.query(`SELECT id, name, stock FROM products WHERE name IN ('Basreng', 'Kacang Atom')`);
    basreng = rows.find((r) => r.name === 'Basreng');
    kacang = rows.find((r) => r.name === 'Kacang Atom');
    assert.equal(basreng.stock, 50);
    assert.equal(kacang.stock, 0);
    openingSnapshot = await snapshotOpening();
});
after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await prisma.$disconnect();
    await client.end();
});

function adjust(productId, body, { key = randomUUID(), withCookie = true, headers = {} } = {}) {
    return fetch(`${base}/products/${productId}/stock-adjustments`, {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
            ...(withCookie ? { cookie } : {}),
            ...(key ? { 'idempotency-key': key } : {}),
            ...headers,
        },
        body: JSON.stringify(body),
    });
}

async function expectProblem(res, status, code) {
    assert.equal(res.status, status);
    assert.match(res.headers.get('content-type') || '', /application\/problem\+json/);
    const body = await res.json();
    assert.equal(body.code, code);
    return body;
}

async function counts() {
    const { rows } = await client.query(
        `SELECT (SELECT count(*) FROM transactions)::int AS transactions,
                (SELECT count(*) FROM transaction_items)::int AS items,
                (SELECT count(*) FROM stock_movements)::int AS movements,
                (SELECT count(*) FROM idempotency_requests)::int AS idempotency`);
    return rows[0];
}

const stockOf = async (id) => (await client.query('SELECT stock FROM products WHERE id = $1', [id])).rows[0].stock;

async function snapshotOpening() {
    const { rows } = await client.query(
        `SELECT t.number, t.revision, i.quantity, i.product_name
         FROM transactions t JOIN transaction_items i ON i.transaction_id = t.id
         WHERE t.type = 'barang_masuk' ORDER BY t.number`);
    return rows;
}

const VALID = { counted_stock: 47, reason: 'rusak', expected_stock_before: 50 };

test('tanpa sesi 401; tanpa Idempotency-Key atau key bukan UUID 400 INVALID_REQUEST', async () => {
    await expectProblem(await adjust(basreng.id, VALID, { withCookie: false }), 401, 'AUTH_REQUIRED');
    await expectProblem(await adjust(basreng.id, VALID, { key: null }), 400, 'INVALID_REQUEST');
    await expectProblem(await adjust(basreng.id, VALID, { key: 'bukan-uuid' }), 400, 'INVALID_REQUEST');
    await expectProblem(await adjust(basreng.id, VALID, { headers: { origin: 'https://jahat.example' } }),
        403, 'FORBIDDEN');
});

test('isian tidak valid 422 VALIDATION_ERROR; produk tidak ada 404', async () => {
    const { reason: _r, ...noReason } = VALID;
    const { expected_stock_before: _e, ...noExpected } = VALID;
    for (const [body, path] of [
        [{ ...VALID, counted_stock: -1 }, '/counted_stock'],
        [{ ...VALID, counted_stock: 2.5 }, '/counted_stock'],
        [noReason, '/reason'],
        [{ ...VALID, reason: 'hilang' }, '/reason'],
        [noExpected, '/expected_stock_before'],
    ]) {
        const problem = await expectProblem(await adjust(basreng.id, body), 422, 'VALIDATION_ERROR');
        assert.ok(problem.errors.some((e) => e.path === path), `errors harus memuat ${path}`);
    }
    await expectProblem(await adjust(randomUUID(), VALID), 404, 'NOT_FOUND');
});

test('produk nonaktif diperlakukan seperti tidak ada: 404 NOT_FOUND tanpa menulis apa pun', async () => {
    await client.query('UPDATE products SET active = false WHERE id = $1', [basreng.id]);
    try {
        const before = await counts();
        await expectProblem(await adjust(basreng.id, VALID), 404, 'NOT_FOUND');
        assert.deepEqual(await counts(), before);
        assert.equal(await stockOf(basreng.id), 50);
    } finally {
        await client.query('UPDATE products SET active = true WHERE id = $1', [basreng.id]);
    }
});

test('stok berubah sejak Periksa: 409 PREVIEW_CHANGED dengan stok terbaru, tanpa menulis apa pun', async () => {
    const before = await counts();
    const problem = await expectProblem(await adjust(basreng.id, { ...VALID, expected_stock_before: 49 }),
        409, 'PREVIEW_CHANGED');
    assert.equal(problem.errors[0].path, '/expected_stock_before');
    assert.equal(problem.errors[0].current_stock, 50);
    assert.deepEqual(await counts(), before);
    assert.equal(await stockOf(basreng.id), 50);
});

test('jumlah hitung sama dengan stok tercatat: 422 NO_CHANGES tanpa menulis apa pun', async () => {
    const before = await counts();
    await expectProblem(await adjust(basreng.id, { ...VALID, counted_stock: 50 }), 422, 'NO_CHANGES');
    assert.deepEqual(await counts(), before);
});

let firstKey, firstBody;
test('penyesuaian turun: 201 TransactionDetail PS-001, stok baru, satu mutasi keluar', async () => {
    firstKey = randomUUID();
    const res = await adjust(basreng.id, { ...VALID, note: '  kemasan sobek ' }, { key: firstKey });
    assert.equal(res.status, 201);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    firstBody = await res.json();
    assert.match(firstBody.number, /^PS-\d{3,}$/);
    assert.equal(firstBody.number, 'PS-001');
    assert.equal(firstBody.type, 'penyesuaian_stok');
    assert.equal(firstBody.adjustment_reason, 'rusak');
    assert.equal(firstBody.note, 'kemasan sobek');
    assert.equal(firstBody.revision, 1);
    assert.equal(firstBody.channel, 'dashboard');
    assert.equal(firstBody.recorded_by.name, 'Admin Sony Snack');
    for (const field of ['buyer', 'source', 'discount', 'totals']) assert.equal(firstBody[field], null, field);
    assert.equal(firstBody.items.length, 1);
    const [item] = firstBody.items;
    assert.equal(item.product_id, basreng.id);
    assert.equal(item.name, 'Basreng');
    assert.equal(item.sku, 'SKU-0001');
    assert.equal(item.quantity, 3);
    assert.equal(item.unit, 'bal');
    assert.equal(item.purchase_price, '11000');
    assert.deepEqual(item.stock_change, { before: 50, after: 47 });
    assert.deepEqual(item.original_stock_change, { before: 50, after: 47 });

    assert.equal(await stockOf(basreng.id), 47);
    const trx = await client.query('SELECT adjustment_reason::text AS reason FROM transactions WHERE id = $1', [firstBody.id]);
    assert.equal(trx.rows[0].reason, 'rusak');
    const { rows } = await client.query(
        `SELECT direction::text AS direction, quantity, stock_before, stock_after, correction_log_id, transaction_item_id
         FROM stock_movements WHERE transaction_id = $1`, [firstBody.id]);
    assert.deepEqual(rows, [{
        direction: 'out', quantity: 3, stock_before: 50, stock_after: 47,
        correction_log_id: null, transaction_item_id: item.id,
    }]);
});

test('kirim ulang dengan key dan isian sama mengulang respons; isian lain 422 IDEMPOTENCY_KEY_REUSED', async () => {
    const before = await counts();
    const replay = await adjust(basreng.id, { ...VALID, note: '  kemasan sobek ' }, { key: firstKey });
    assert.equal(replay.status, 201);
    assert.deepEqual(await replay.json(), firstBody);
    assert.deepEqual(await counts(), before);
    assert.equal(await stockOf(basreng.id), 47);

    await expectProblem(await adjust(basreng.id, { ...VALID, counted_stock: 40 }, { key: firstKey }),
        422, 'IDEMPOTENCY_KEY_REUSED');
    assert.deepEqual(await counts(), before);
});

let secondBody;
test('penyesuaian naik: PS-002 dengan mutasi masuk', async () => {
    const res = await adjust(kacang.id, { counted_stock: 5, reason: 'selisih_hitung_fisik', expected_stock_before: 0 });
    assert.equal(res.status, 201);
    secondBody = await res.json();
    assert.equal(secondBody.number, 'PS-002');
    assert.equal(secondBody.note, null);
    assert.equal(secondBody.adjustment_reason, 'selisih_hitung_fisik');
    assert.deepEqual(secondBody.items[0].stock_change, { before: 0, after: 5 });
    assert.equal(await stockOf(kacang.id), 5);
    const { rows } = await client.query(
        `SELECT direction::text AS direction, quantity, stock_before, stock_after
         FROM stock_movements WHERE transaction_id = $1`, [secondBody.id]);
    assert.deepEqual(rows, [{ direction: 'in', quantity: 5, stock_before: 0, stock_after: 5 }]);
});

test('transaksi lama tidak berubah oleh penyesuaian', async () => {
    assert.deepEqual(await snapshotOpening(), openingSnapshot);
});

test('penyesuaian tampil di transaksi terbaru dashboard tanpa mengubah penjualan', async () => {
    const res = await fetch(`${base}/dashboard/overview`, { headers: { cookie } });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.net_sales, '0');
    for (const number of ['PS-001', 'PS-002']) {
        const row = body.recent_transactions.find((t) => t.number === number);
        assert.ok(row, `${number} harus ada di recent_transactions`);
        assert.equal(row.type, 'penyesuaian_stok');
        assert.equal(row.source, null);
        assert.equal(row.net_sales, null);
        assert.equal(row.buyer, null);
    }
});
