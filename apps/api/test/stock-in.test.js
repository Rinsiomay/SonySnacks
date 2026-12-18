// Membuktikan barang masuk batch FS-04 (kontrak §5): satu BM-### untuk seluruh items[], satu item dan
// satu mutasi per produk, atomik semua-atau-tidak, idempotensi, galat per item di /items/{i}/...,
// tanggal masa depan ditolak, batas stok int4, riwayat, dan koreksi satu item batch.
// PERHATIAN: tes ini menjalankan seed, yang mengosongkan semua tabel di database .env.
import 'dotenv/config';
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { createPrisma } from '../src/db.js';
import { connect } from './helpers/db.js';

// Tanggal usaha = hari ini di Asia/Jakarta, format YYYY-MM-DD.
const jakartaDate = (offsetDays = 0) => new Date(Date.now() + offsetDays * 86400000)
    .toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
const TODAY = jakartaDate(0);
const YESTERDAY = jakartaDate(-1);
const TOMORROW = jakartaDate(1);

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
    const { rows } = await client.query(
        `SELECT id, name, sku, stock FROM products WHERE name IN ('Basreng', 'Kacang Atom')`);
    basreng = rows.find((r) => r.name === 'Basreng');
    kacang = rows.find((r) => r.name === 'Kacang Atom');
    assert.equal(basreng.stock, 50);
    assert.equal(kacang.stock, 0);
    assert.equal(kacang.sku, 'SKU-0005');
    openingSnapshot = await snapshotOpening();
});

after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await prisma.$disconnect();
    await client.end();
});

function stockIn(body, { key = randomUUID(), withCookie = true, headers = {} } = {}) {
    return fetch(`${base}/stock-in`, {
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

// Barang masuk seed (BM-001..BM-004) tidak boleh berubah oleh transaksi baru.
async function snapshotOpening() {
    const { rows } = await client.query(
        `SELECT t.number, t.revision, i.product_name, i.quantity, i.unit, i.purchase_price
         FROM transactions t JOIN transaction_items i ON i.transaction_id = t.id
         WHERE t.type = 'barang_masuk' AND t.stock_in_source = 'opening_stock'
         ORDER BY t.number`);
    return rows;
}

// Body batch dari pasangan [product_id, quantity].
const batch = (items, extra = {}) => ({
    items: items.map(([product_id, quantity]) => ({ product_id, quantity })),
    transaction_date: TODAY,
    note: '  stok dari pabrik ',
    ...extra,
});

test('tanpa sesi 401; tanpa Idempotency-Key atau key bukan UUID 400 INVALID_REQUEST; origin asing 403', async () => {
    await expectProblem(await stockIn(batch([[basreng.id, 20]]), { withCookie: false }),
        401, 'AUTH_REQUIRED');
    await expectProblem(await stockIn(batch([[basreng.id, 20]]), { key: null }),
        400, 'INVALID_REQUEST');
    await expectProblem(await stockIn(batch([[basreng.id, 20]]), { key: 'bukan-uuid' }),
        400, 'INVALID_REQUEST');
    await expectProblem(await stockIn(batch([[basreng.id, 20]]), {
        headers: { origin: 'https://jahat.example' },
    }), 403, 'FORBIDDEN');
});

test('isian tidak valid 422 dengan path per item, termasuk bentuk singular lama, tanpa menulis apa pun', async () => {
    const before = await counts();
    const { transaction_date: _d, ...noDate } = batch([[basreng.id, 20]]);
    for (const [body, path] of [
        [{ product_id: basreng.id, quantity: 20, transaction_date: TODAY }, '/items'],
        [batch([]), '/items'],
        [{ ...batch([]), items: [{ quantity: 20 }] }, '/items/0/product_id'],
        [batch([[basreng.id, 20], ['bukan-uuid', 1]]), '/items/1/product_id'],
        [batch([[basreng.id, 20], [kacang.id, 0]]), '/items/1/quantity'],
        [batch([[basreng.id, 20], [kacang.id, -3]]), '/items/1/quantity'],
        [batch([[basreng.id, 2.5], [kacang.id, 1]]), '/items/0/quantity'],
        [noDate, '/transaction_date'],
        [batch([[basreng.id, 20]], { transaction_date: '2026-13-01' }), '/transaction_date'],
        [batch([[basreng.id, 20]], { transaction_date: '2026-02-30' }), '/transaction_date'],
        [batch([[basreng.id, 20]], { transaction_date: TOMORROW }), '/transaction_date'],
    ]) {
        const problem = await expectProblem(await stockIn(body), 422, 'VALIDATION_ERROR');
        assert.ok(problem.errors.some((e) => e.path === path), `errors harus memuat ${path}`);
    }
    assert.deepEqual(await counts(), before);
    assert.equal(await stockOf(basreng.id), 50);
});

test('satu item duplikat, tidak dikenal, atau arsip membatalkan seluruh batch', async () => {
    const before = await counts();
    const paths = async (body) =>
        (await expectProblem(await stockIn(body), 422, 'VALIDATION_ERROR')).errors.map((e) => e.path);

    assert.deepEqual(await paths(batch([[basreng.id, 20], [kacang.id, 5], [basreng.id, 1]])), ['/items/2/product_id']);
    // UUID yang sama dengan huruf kapital tetap produk yang sama.
    assert.deepEqual(await paths(batch([[basreng.id, 20], [basreng.id.toUpperCase(), 1]])), ['/items/1/product_id']);
    assert.deepEqual(await paths(batch([[basreng.id, 20], [randomUUID(), 5]])), ['/items/1/product_id']);

    await client.query('UPDATE products SET active = false WHERE id = $1', [kacang.id]);
    try {
        const problem = await expectProblem(
            await stockIn(batch([[randomUUID(), 1], [basreng.id, 20], [kacang.id, 5]])), 422, 'VALIDATION_ERROR');
        assert.deepEqual(problem.errors.map((e) => e.path), ['/items/0/product_id', '/items/2/product_id']);
        assert.match(problem.errors[1].message, /Kacang Atom.*arsip/);
    } finally {
        await client.query('UPDATE products SET active = true WHERE id = $1', [kacang.id]);
    }
    assert.deepEqual(await counts(), before);
    assert.equal(await stockOf(basreng.id), 50);
    assert.equal(await stockOf(kacang.id), 0);
});

let firstKey, firstBody;

test('batch satu item: 201 BM-005, satu item, satu mutasi masuk, stok naik', async () => {
    const before = await counts();
    firstKey = randomUUID();
    const res = await stockIn(batch([[basreng.id, 20]]), { key: firstKey });
    assert.equal(res.status, 201);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    firstBody = await res.json();

    assert.equal(firstBody.number, 'BM-005');
    assert.equal(firstBody.type, 'barang_masuk');
    assert.equal(firstBody.transaction_date, TODAY);
    assert.equal(firstBody.source, 'pabrik');
    assert.equal(firstBody.channel, 'dashboard');
    assert.equal(firstBody.note, 'stok dari pabrik');
    assert.equal(firstBody.revision, 1);
    assert.equal(firstBody.recorded_by.name, 'Admin Sony Snack');
    assert.match(firstBody.recorded_by.id, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    for (const field of ['buyer', 'discount', 'totals']) assert.equal(firstBody[field], null, field);
    assert.match(firstBody.created_at, /^\d{4}-\d{2}-\d{2}T/);

    assert.equal(firstBody.item_count, 1);
    assert.equal(firstBody.items.length, 1);
    const [item] = firstBody.items;
    assert.equal(item.product_id, basreng.id);
    assert.equal(item.name, 'Basreng');
    assert.equal(item.sku, 'SKU-0001');
    assert.equal(item.unit, 'bal');
    assert.equal(item.quantity, 20);
    assert.equal(item.purchase_price, '11000');
    assert.deepEqual(item.stock_change, { before: 50, after: 70 });
    assert.deepEqual(item.original_stock_change, { before: 50, after: 70 });

    assert.equal(await stockOf(basreng.id), 70);

    const trx = await client.query(
        `SELECT type::text AS type, stock_in_source::text AS source, channel::text AS channel, note,
                to_char(date, 'YYYY-MM-DD') AS date
         FROM transactions WHERE id = $1`, [firstBody.id]);
    assert.deepEqual(trx.rows[0], {
        type: 'barang_masuk', source: 'pabrik', channel: 'dashboard', note: 'stok dari pabrik', date: TODAY,
    });

    const movement = await client.query(
        `SELECT transaction_item_id, direction::text AS direction, quantity, stock_before, stock_after
         FROM stock_movements WHERE transaction_id = $1`, [firstBody.id]);
    assert.deepEqual(movement.rows, [{
        transaction_item_id: item.id, direction: 'in', quantity: 20, stock_before: 50, stock_after: 70,
    }]);

    const after = await counts();
    assert.deepEqual(after, {
        transactions: before.transactions + 1,
        items: before.items + 1,
        movements: before.movements + 1,
        idempotency: before.idempotency + 1,
    });

    // Stok di endpoint produk ikut naik.
    const detail = await (await fetch(`${base}/products/${basreng.id}`, { headers: { cookie } })).json();
    assert.equal(detail.stock, 70);
});

test('kirim ulang key dan isian sama mengulang respons; isian lain 422 IDEMPOTENCY_KEY_REUSED', async () => {
    const before = await counts();
    const replay = await stockIn(batch([[basreng.id, 20]]), { key: firstKey });
    assert.equal(replay.status, 201);
    assert.deepEqual(await replay.json(), firstBody);
    assert.deepEqual(await counts(), before);
    assert.equal(await stockOf(basreng.id), 70);

    await expectProblem(
        await stockIn(batch([[basreng.id, 21]]), { key: firstKey }),
        422, 'IDEMPOTENCY_KEY_REUSED');
    assert.deepEqual(await counts(), before);
});

test('barang masuk untuk produk stok 0: 201 BM-006 dengan mutasi 0 -> 5', async () => {
    const res = await stockIn(batch([[kacang.id, 5]], { transaction_date: YESTERDAY, note: undefined }));
    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.number, 'BM-006');
    assert.equal(body.note, null);
    assert.equal(body.transaction_date, YESTERDAY);
    assert.deepEqual(body.items[0].stock_change, { before: 0, after: 5 });
    assert.equal(await stockOf(kacang.id), 5);
});

test('satu item melewati batas int4: 422 pada /items/{i}/quantity, item lain tidak ikut tersimpan', async () => {
    await client.query('UPDATE products SET stock = 2147483640 WHERE id = $1', [basreng.id]);
    try {
        const before = await counts();
        const problem = await expectProblem(
            await stockIn(batch([[kacang.id, 3], [basreng.id, 10]])), 422, 'VALIDATION_ERROR');
        assert.deepEqual(problem.errors.map((e) => e.path), ['/items/1/quantity']);
        assert.deepEqual(await counts(), before);
        assert.equal(await stockOf(kacang.id), 5);
        assert.equal(await stockOf(basreng.id), 2147483640);
    } finally {
        await client.query('UPDATE products SET stock = 70 WHERE id = $1', [basreng.id]);
    }
});

test('transaksi opening_stock tidak berubah oleh barang masuk baru', async () => {
    assert.deepEqual(await snapshotOpening(), openingSnapshot);
});

test('barang masuk tampil di transaksi terbaru dashboard tanpa mengubah penjualan', async () => {
    const res = await fetch(`${base}/dashboard/overview`, { headers: { cookie } });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.net_sales, '0');
    const row = body.recent_transactions.find((t) => t.number === 'BM-005');
    assert.ok(row, 'BM-005 harus ada di recent_transactions');
    assert.equal(row.type, 'barang_masuk');
    assert.equal(row.source, 'pabrik');
    assert.equal(row.net_sales, null);
    assert.equal(row.item_count, 1);
    assert.deepEqual(row.product_summary[0], {
        product_id: basreng.id, name: 'Basreng', sku: 'SKU-0001', quantity: 20, unit: 'bal',
    });
});

test('mutasi stok produk setelah barang masuk: terbaru dulu', async () => {
    const body = await (await fetch(`${base}/products/${basreng.id}/stock-movements`,
        { headers: { cookie } })).json();
    assert.equal(body.total, 2);
    const [newest, opening] = body.data;
    assert.equal(newest.transaction_number, 'BM-005');
    assert.equal(newest.direction, 'in');
    assert.equal(newest.quantity, 20);
    assert.equal(newest.stock_before, 50);
    assert.equal(newest.stock_after, 70);
    assert.equal(opening.transaction_number, 'BM-001');
    assert.equal(opening.stock_after, 50);
    assert.ok(Number(newest.sequence) > Number(opening.sequence));
});

// Batch tiga produk: urutan permintaan sengaja tidak urut ID produk.
let batchKey, batchBody, batchItems;

test('batch tiga produk: satu nomor transaksi, satu item dan mutasi per produk, urutan sesuai permintaan', async () => {
    const { rows } = await client.query(
        `SELECT id, name, sku, unit, stock, purchase_price FROM products
         WHERE name IN ('Basreng', 'Kacang Atom', 'Kerupuk') ORDER BY id DESC`);
    batchItems = rows.map((product, i) => ({ product, quantity: 10 + i }));
    const before = await counts();
    batchKey = randomUUID();
    const res = await stockIn(batch(batchItems.map(({ product, quantity }) => [product.id, quantity])), { key: batchKey });
    assert.equal(res.status, 201);
    batchBody = await res.json();

    assert.equal(batchBody.number, 'BM-007');
    assert.equal(batchBody.source, 'pabrik');
    assert.equal(batchBody.item_count, 3);
    assert.deepEqual(
        batchBody.items.map(({ id: _id, original_stock_change: _o, ...item }) => item),
        batchItems.map(({ product, quantity }) => ({
            product_id: product.id, name: product.name, sku: product.sku, unit: product.unit, quantity,
            purchase_price: String(product.purchase_price),
            stock_change: { before: product.stock, after: product.stock + quantity },
        })));
    assert.deepEqual(await counts(), {
        transactions: before.transactions + 1,
        items: before.items + 3,
        movements: before.movements + 3,
        idempotency: before.idempotency + 1,
    });
    for (const [i, { product, quantity }] of batchItems.entries()) {
        assert.equal(await stockOf(product.id), product.stock + quantity);
        const { rows: moves } = await client.query(
            `SELECT direction::text AS direction, quantity, stock_before, stock_after FROM stock_movements
             WHERE transaction_item_id = $1`, [batchBody.items[i].id]);
        assert.deepEqual(moves, [{
            direction: 'in', quantity, stock_before: product.stock, stock_after: product.stock + quantity,
        }]);
    }
});

test('kirim ulang batch dengan key yang sama memutar hasil lama tanpa menambah stok item mana pun', async () => {
    const before = await counts();
    const body = batch(batchItems.map(({ product, quantity }) => [product.id, quantity]));
    const replay = await stockIn(body, { key: batchKey });
    assert.equal(replay.status, 201);
    assert.deepEqual(await replay.json(), batchBody);
    body.items[2].quantity += 1;
    await expectProblem(await stockIn(body, { key: batchKey }), 422, 'IDEMPOTENCY_KEY_REUSED');
    assert.deepEqual(await counts(), before);
    for (const { product, quantity } of batchItems) assert.equal(await stockOf(product.id), product.stock + quantity);
});

test('dua batch bersamaan dengan urutan produk terbalik sama-sama tersimpan tanpa deadlock', async () => {
    const ids = batchItems.map(({ product }) => product.id);
    const start = await Promise.all(ids.map(stockOf));
    const orders = Array.from({ length: 8 }, (_, i) => (i % 2 ? ids : [...ids].reverse()));
    const responses = await Promise.all(orders.map((order) => stockIn(batch(order.map((id) => [id, 1])))));
    assert.deepEqual(responses.map((res) => res.status), orders.map(() => 201));
    const numbers = await Promise.all(responses.map(async (res) => (await res.json()).number));
    assert.equal(new Set(numbers).size, orders.length);
    assert.deepEqual(await Promise.all(ids.map(stockOf)), start.map((stock) => stock + orders.length));
});

const get = async (path) => (await fetch(`${base}${path}`, { headers: { cookie } })).json();

test('riwayat: filter tiap produk menemukan batch yang sama dan membuka transaksi lengkap', async () => {
    for (const { product, quantity } of batchItems) {
        const { data } = await get(`/transactions?type=barang_masuk&product_id=${product.id}&page_size=100`);
        const row = data.find((t) => t.number === batchBody.number);
        assert.ok(row, `${batchBody.number} harus tampil pada filter ${product.name}`);
        assert.equal(row.item_count, 3);
        assert.equal(row.matched_quantity, quantity);
    }
    const detail = await get(`/transactions/${batchBody.id}`);
    assert.deepEqual(new Set(detail.items.map((i) => i.product_id)), new Set(batchItems.map(({ product }) => product.id)));
});

test('koreksi satu item batch mengubah item itu saja', async () => {
    const [target, ...others] = batchBody.items;
    const stocks = async () => Promise.all(batchBody.items.map((i) => stockOf(i.product_id)));
    const start = await stocks();
    const post = (path, body, headers = {}) => fetch(`${base}/transactions/${batchBody.id}/corrections/${path}`, {
        method: 'POST', headers: { 'content-type': 'application/json', cookie, ...headers }, body: JSON.stringify(body),
    });
    const draft = { revision: 1, items: [{ item_id: target.id, quantity: target.quantity + 4 }] };
    const dryRun = await post('dry-run', draft);
    assert.equal(dryRun.status, 200);
    const { preview_token } = await dryRun.json();
    const commit = await post('commit', { ...draft, preview_token }, { 'idempotency-key': randomUUID() });
    assert.equal(commit.status, 201);
    const { transaction } = await commit.json();
    assert.equal(transaction.number, batchBody.number);
    const quantities = Object.fromEntries(transaction.items.map((i) => [i.id, i.quantity]));
    assert.deepEqual(quantities, {
        [target.id]: target.quantity + 4, ...Object.fromEntries(others.map((i) => [i.id, i.quantity])),
    });
    assert.deepEqual(await stocks(), [start[0] + 4, ...start.slice(1)]);
});
