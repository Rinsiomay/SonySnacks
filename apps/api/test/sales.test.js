// Membuktikan catat penjualan FS-06 (kontrak §6, §7, §10): fixture TRX-025 lewat pratinjau
// dan simpan, price_mode, diskon dua tingkat, pembeli, stok kurang, pratinjau kedaluwarsa/berubah,
// idempotensi, dan dua penjualan bersamaan atas stok terakhir.
// PERHATIAN: tes ini menjalankan seed, yang mengosongkan semua tabel di database .env.
import 'dotenv/config';
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { createPrisma } from '../src/db.js';
import { createSalePreviewStore } from '../src/utils/sale-preview.js';
import { connect } from './helpers/db.js';

const TODAY = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
const TOMORROW = new Date(Date.now() + 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
const DETAIL_KEYS = ['id', 'number', 'type', 'transaction_date', 'created_at', 'recorded_by', 'revision', 'buyer',
    'source', 'channel', 'note', 'items', 'discount', 'totals'];
const ITEM_KEYS = ['id', 'product_id', 'name', 'sku', 'unit', 'quantity', 'purchase_price', 'stock_change',
    'original_stock_change', 'sale_price', 'price_source', 'discount', 'gross_sales', 'item_discount',
    'allocated_transaction_discount', 'net_sales', 'cost_of_goods', 'profit'];

let server, base, prisma, client, cookie, clock;
const P = {};
const M = {};

before(async () => {
    const seed = spawnSync(process.execPath, ['prisma/seed.js'], { encoding: 'utf8' });
    assert.equal(seed.status, 0, `seed gagal: ${seed.stderr}`);
    prisma = createPrisma();
    clock = Date.now();
    const salePreviews = createSalePreviewStore({ now: () => clock });
    server = createApp({ prisma, salePreviews }).listen(0);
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
    for (const row of (await client.query('SELECT id, sku FROM products')).rows) P[row.sku] = row.id;
    for (const row of (await client.query('SELECT id, code, name FROM partners')).rows) M[row.code] = row;
});

after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await prisma.$disconnect();
    await client.end();
});

function post(path, body, { key = randomUUID(), withCookie = true, headers = {} } = {}) {
    return fetch(`${base}${path}`, {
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
const preview = (draft, opts) => post('/sales/calculate-preview', draft, opts);
const save = (draft, token, opts) => post('/sales', { ...draft, preview_token: token }, opts);

async function previewOk(draft) {
    const res = await preview(draft);
    const body = await res.json();
    assert.equal(res.status, 200, JSON.stringify(body));
    return body;
}

async function expectProblem(res, status, code) {
    assert.equal(res.status, status);
    assert.match(res.headers.get('content-type') || '', /application\/problem\+json/);
    const body = await res.json();
    assert.equal(body.code, code, JSON.stringify(body));
    return body;
}

async function counts() {
    const { rows } = await client.query(
        `SELECT (SELECT count(*) FROM transactions)::int AS transactions,
                (SELECT count(*) FROM transaction_items)::int AS items,
                (SELECT count(*) FROM stock_movements)::int AS movements,
                (SELECT count(*) FROM idempotency_requests)::int AS idempotency,
                (SELECT string_agg(sku || ':' || stock, ',' ORDER BY sku) FROM products) AS stocks`);
    return rows[0];
}
const stockOf = async (sku) => (await client.query('SELECT stock FROM products WHERE sku = $1', [sku])).rows[0].stock;
const setStock = (sku, stock) => client.query('UPDATE products SET stock = $2 WHERE sku = $1', [sku, stock]);

const direct = (items, extra = {}) => ({ transaction_date: TODAY, buyer: { type: 'direct' }, items, ...extra });
const line = (sku, quantity, extra = {}) => ({ product_id: P[sku], quantity, price_mode: 'auto', ...extra });

const TRX025 = () => ({
    transaction_date: TODAY,
    buyer: { type: 'partner', partner_id: M['MTR-0001'].id },
    items: [
        line('SKU-0001', 5, { discount: { type: 'rp', value: '5000' } }),
        line('SKU-0002', 3, { price_mode: 'normal' }),
    ],
    discount: { type: 'persen', value: '10' },
});

test('fixture TRX-025 lewat pratinjau dan simpan: bersih 85.500, modal 76.000, laba 9.500', async () => {
    const draft = TRX025();
    const pv = await previewOk(draft);
    assert.match(pv.preview_token, /^[0-9a-f-]{36}$/);
    assert.ok(Date.parse(pv.expires_at) > Date.now());
    assert.deepEqual(pv.totals, {
        gross_sales: '100000', item_discount: '5000', after_item_discounts: '95000',
        transaction_discount: '9500', net_sales: '85500', cost_of_goods: '76000', profit: '9500',
    });
    assert.deepEqual(pv.items.map((i) => i.allocated_transaction_discount), ['6500', '3000']);
    assert.deepEqual(pv.items.map((i) => i.net_sales), ['58500', '27000']);
    assert.deepEqual(pv.items.map((i) => i.price_source), ['mitra', 'normal']);
    assert.deepEqual(pv.warnings, []);
    assert.equal(pv.items[0].id, undefined);
    assert.equal(pv.items[0].original_stock_change, undefined);
    assert.deepEqual(pv.items[0].stock_change, { before: 50, after: 45 });

    const before = await counts();
    const res = await save(draft, pv.preview_token);
    const body = await res.json();
    assert.equal(res.status, 201, JSON.stringify(body));
    assert.deepEqual(Object.keys(body), DETAIL_KEYS);
    for (const item of body.items) assert.deepEqual(Object.keys(item), ITEM_KEYS);
    assert.equal(body.number, 'TRX-001');
    assert.equal(body.type, 'penjualan');
    assert.equal(body.source, null);
    assert.equal(body.channel, 'dashboard');
    assert.equal(body.revision, 1);
    assert.equal(body.recorded_by.name, 'Admin Sony Snack');
    assert.deepEqual(body.buyer, { type: 'partner', partner_id: M['MTR-0001'].id, name: 'Mitra Dummy Toko 01' });
    assert.deepEqual(body.discount, { type: 'persen', value: '10' });
    assert.deepEqual(body.totals, pv.totals);
    assert.deepEqual(body.items.map((i) => [i.stock_change, i.original_stock_change]), [
        [{ before: 50, after: 45 }, { before: 50, after: 45 }],
        [{ before: 40, after: 37 }, { before: 40, after: 37 }],
    ]);
    assert.deepEqual(body.items.map((i) => [i.sale_price, i.net_sales, i.profit]),
        [['14000', '58500', '3500'], ['10000', '27000', '6000']]);
    assert.deepEqual(body.items[0].discount, { type: 'rp', value: '5000' });
    assert.equal(body.items[1].discount, null);

    const after = await counts();
    assert.equal(after.transactions, before.transactions + 1);
    assert.equal(after.items, before.items + 2);
    assert.equal(after.movements, before.movements + 2);
    assert.equal(await stockOf('SKU-0001'), 45);
    assert.equal(await stockOf('SKU-0002'), 37);
    const { rows: [trx] } = await client.query(
        `SELECT number, partner_name, buyer_name, discount_type, discount_value::text, discount_amount::text, channel
         FROM transactions WHERE id = $1`, [body.id]);
    assert.deepEqual(trx, { number: 'TRX-001', partner_name: 'Mitra Dummy Toko 01', buyer_name: null,
        discount_type: 'persen', discount_value: '10.00', discount_amount: '9500', channel: 'dashboard' });
    const { rows: items } = await client.query(
        `SELECT i.product_name, i.sale_price::text, i.price_source, i.discount_amount::text,
                i.allocated_transaction_discount::text, m.direction, m.quantity, m.stock_before, m.stock_after
         FROM transaction_items i JOIN stock_movements m ON m.transaction_item_id = i.id
         WHERE i.transaction_id = $1 ORDER BY i.product_name`, [body.id]);
    assert.deepEqual(items, [
        { product_name: 'Basreng', sale_price: '14000', price_source: 'mitra', discount_amount: '5000',
            allocated_transaction_discount: '6500', direction: 'out', quantity: 5, stock_before: 50, stock_after: 45 },
        { product_name: 'Kerupuk', sale_price: '10000', price_source: 'normal', discount_amount: '0',
            allocated_transaction_discount: '3000', direction: 'out', quantity: 3, stock_before: 40, stock_after: 37 },
    ]);
});

test('price_mode: auto memakai acuan mitra lalu harga normal; normal dan manual; tanpa harga 422 PRICE_REQUIRED', async () => {
    const partner2 = { type: 'partner', partner_id: M['MTR-0002'].id };
    let pv = await previewOk({ ...direct([line('SKU-0001', 1)]), buyer: partner2 });
    assert.deepEqual([pv.items[0].sale_price, pv.items[0].price_source], ['13500', 'mitra']);
    pv = await previewOk({ ...direct([line('SKU-0002', 1)]), buyer: partner2 });
    assert.deepEqual([pv.items[0].sale_price, pv.items[0].price_source], ['10000', 'normal']);
    pv = await previewOk(direct([line('SKU-0001', 1)]));
    assert.deepEqual([pv.items[0].sale_price, pv.items[0].price_source], ['14000', 'normal']);
    pv = await previewOk({ ...direct([line('SKU-0001', 1, { price_mode: 'normal' })]), buyer: partner2 });
    assert.deepEqual([pv.items[0].sale_price, pv.items[0].price_source], ['14000', 'normal']);
    pv = await previewOk(direct([line('SKU-0001', 2, { price_mode: 'manual', sale_price: '12.500' })]));
    assert.deepEqual([pv.items[0].sale_price, pv.items[0].price_source, pv.totals.gross_sales],
        ['12500', 'manual', '25000']);

    for (const mode of ['auto', 'normal']) {
        const body = await expectProblem(await preview(direct([
            line('SKU-0001', 1), line('SKU-0004', 1, { price_mode: mode }),
        ])), 422, 'PRICE_REQUIRED');
        assert.deepEqual(body.errors.map((e) => e.path), ['/items/1/sale_price']);
    }
    const body = await expectProblem(await preview(direct([line('SKU-0001', 1, { sale_price: '1000' })])),
        422, 'VALIDATION_ERROR');
    assert.equal(body.errors[0].path, '/items/0/sale_price');
    await expectProblem(await preview(direct([line('SKU-0001', 1, { price_mode: 'manual' })])),
        422, 'VALIDATION_ERROR');
});

test('diskon melebihi basis 422 DISCOUNT_EXCEEDS_BASE pada field terkait; 110% ditolak; 100% diterima dengan peringatan', async () => {
    let body = await expectProblem(await preview(direct([
        line('SKU-0001', 1),
        line('SKU-0002', 1, { discount: { type: 'rp', value: '10001' } }),
    ])), 422, 'DISCOUNT_EXCEEDS_BASE');
    assert.deepEqual(body.errors, [{ path: '/items/1/discount',
        message: 'Diskon tidak boleh melebihi subtotal Rp10.000.', max_discount: '10000' }]);
    body = await expectProblem(await preview(direct([line('SKU-0001', 1)], {
        discount: { type: 'persen', value: '110' },
    })), 422, 'DISCOUNT_EXCEEDS_BASE');
    assert.equal(body.errors[0].path, '/discount');
    assert.equal(body.errors[0].max_discount, '14000');
    body = await expectProblem(await preview(direct([
        line('SKU-0001', 1, { discount: { type: 'persen', value: '110' } }),
    ])), 422, 'DISCOUNT_EXCEEDS_BASE');
    assert.equal(body.errors[0].path, '/items/0/discount');
    body = await expectProblem(await preview(direct([line('SKU-0001', 1)], {
        discount: { type: 'rp', value: '14001' },
    })), 422, 'DISCOUNT_EXCEEDS_BASE');
    assert.equal(body.errors[0].path, '/discount');
    await expectProblem(await preview(direct([line('SKU-0001', 1)], { discount: { type: 'persen', value: '2.555' } })),
        422, 'VALIDATION_ERROR');

    const draft = direct([line('SKU-0003', 1)], { discount: { type: 'persen', value: '100.00' } });
    const pv = await previewOk(draft);
    assert.equal(pv.totals.net_sales, '0');
    assert.deepEqual(pv.warnings.map((w) => w.code), ['NEGATIVE_PROFIT', 'ZERO_NET_SALES']);
    const res = await save(draft, pv.preview_token);
    const saved = await res.json();
    assert.equal(res.status, 201);
    assert.deepEqual(saved.discount, { type: 'persen', value: '100' });
    assert.equal(saved.totals.net_sales, '0');
    assert.equal(saved.totals.profit, '-9000');
});

test('pembulatan dan alokasi tersimpan berjumlah tepat potongan transaksi', async () => {
    // 1 Basreng 14000 + 1 Kerupuk 10000 + 1 Keripik 12000 = 36000; 33.33% = 11998,8 → 11999.
    const draft = direct([line('SKU-0001', 1), line('SKU-0002', 1), line('SKU-0003', 1)], {
        discount: { type: 'persen', value: '33.33' },
    });
    const pv = await previewOk(draft);
    assert.equal(pv.totals.transaction_discount, '11999');
    const sum = pv.items.reduce((s, i) => s + BigInt(i.allocated_transaction_discount), 0n);
    assert.equal(sum, 11999n);
    // 11999 × basis / 36000 = 4666,28 ; 3333,06 ; 3999,67 → bawah 4666/3333/3999, sisa 1 ke pecahan terbesar.
    assert.deepEqual(pv.items.map((i) => i.allocated_transaction_discount), ['4666', '3333', '4000']);
});

test('pembeli langsung tanpa nama, dengan nama, mitra nonaktif, dan produk dobel', async () => {
    let draft = direct([line('SKU-0003', 1)], { note: '  ' });
    let pv = await previewOk(draft);
    assert.deepEqual(pv.buyer, { type: 'direct', partner_id: null, name: 'Pembeli langsung' });
    let res = await save(draft, pv.preview_token);
    let body = await res.json();
    assert.equal(res.status, 201);
    assert.deepEqual(body.buyer, { type: 'direct', partner_id: null, name: 'Pembeli langsung' });
    assert.equal(body.note, null);
    let { rows: [trx] } = await client.query(
        'SELECT partner_id, partner_name, buyer_name, note FROM transactions WHERE id = $1', [body.id]);
    assert.deepEqual(trx, { partner_id: null, partner_name: null, buyer_name: null, note: null });

    draft = { ...direct([line('SKU-0003', 1)], { note: ' lunas ' }), buyer: { type: 'direct', name: ' Bu Ani ' } };
    pv = await previewOk(draft);
    res = await save(draft, pv.preview_token);
    body = await res.json();
    assert.equal(res.status, 201);
    assert.equal(body.buyer.name, 'Bu Ani');
    assert.equal(body.note, 'lunas');
    ({ rows: [trx] } = await client.query('SELECT buyer_name, note FROM transactions WHERE id = $1', [body.id]));
    assert.deepEqual(trx, { buyer_name: 'Bu Ani', note: 'lunas' });

    await expectProblem(await preview({ ...direct([line('SKU-0003', 1)]),
        buyer: { type: 'partner', partner_id: M['MTR-0001'].id, name: 'x' } }), 422, 'VALIDATION_ERROR');
    await client.query('UPDATE partners SET active = false WHERE code = $1', ['MTR-0002']);
    try {
        body = await expectProblem(await preview({ ...direct([line('SKU-0003', 1)]),
            buyer: { type: 'partner', partner_id: M['MTR-0002'].id } }), 422, 'VALIDATION_ERROR');
        assert.equal(body.errors[0].path, '/buyer/partner_id');
    } finally {
        await client.query('UPDATE partners SET active = true WHERE code = $1', ['MTR-0002']);
    }
    body = await expectProblem(await preview({ ...direct([line('SKU-0003', 1)]),
        buyer: { type: 'partner', partner_id: randomUUID() } }), 422, 'VALIDATION_ERROR');
    assert.equal(body.errors[0].path, '/buyer/partner_id');

    body = await expectProblem(await preview(direct([line('SKU-0003', 1), line('SKU-0003', 2)])),
        422, 'VALIDATION_ERROR');
    assert.equal(body.errors[0].path, '/items/1/product_id');
    body = await expectProblem(await preview(direct([line('SKU-0003', 1), { ...line('SKU-0003', 1),
        product_id: P['SKU-0003'].toUpperCase() }])), 422, 'VALIDATION_ERROR');
    assert.equal(body.errors[0].path, '/items/1/product_id');
    body = await expectProblem(await preview(direct([{ ...line('SKU-0003', 1), product_id: randomUUID() }])),
        422, 'VALIDATION_ERROR');
    assert.equal(body.errors[0].path, '/items/0/product_id');
    await expectProblem(await preview(direct([])), 422, 'VALIDATION_ERROR');
    body = await expectProblem(await preview({ ...direct([line('SKU-0003', 1)]), transaction_date: TOMORROW }),
        422, 'VALIDATION_ERROR');
    assert.equal(body.errors[0].path, '/transaction_date');
});

test('stok kurang 409 STOCK_INSUFFICIENT dengan available_quantity, tidak menulis apa pun', async () => {
    const before = await counts();
    const body = await expectProblem(await preview(direct([line('SKU-0003', 1), line('SKU-0005', 1)])),
        409, 'STOCK_INSUFFICIENT');
    assert.deepEqual(body.errors.map((e) => [e.path, e.available_quantity]), [['/items/1/quantity', 0]]);
    assert.equal(body.detail, 'Stok Kacang Atom tersisa 0 pak.');

    const draft = direct([line('SKU-0003', 2)]);
    const pv = await previewOk(draft);
    const stock = await stockOf('SKU-0003');
    await setStock('SKU-0003', 1);
    try {
        const saved = await expectProblem(await save(draft, pv.preview_token), 409, 'STOCK_INSUFFICIENT');
        assert.equal(saved.errors[0].available_quantity, 1);
        assert.deepEqual(await counts(), { ...before, stocks: before.stocks.replace(`SKU-0003:${stock}`, 'SKU-0003:1') });
    } finally {
        await setStock('SKU-0003', stock);
    }
    assert.deepEqual(await counts(), before);
});

test('pratinjau kedaluwarsa atau berubah 409 tanpa menulis apa pun', async () => {
    const before = await counts();
    const draft = direct([line('SKU-0001', 2)]);
    await expectProblem(await save(draft, randomUUID()), 409, 'PREVIEW_EXPIRED');

    let pv = await previewOk(draft);
    clock += 600001;
    try {
        await expectProblem(await save(draft, pv.preview_token), 409, 'PREVIEW_EXPIRED');
    } finally {
        clock -= 600001;
    }

    pv = await previewOk(draft);
    await expectProblem(await save({ ...draft, items: [line('SKU-0001', 3)] }, pv.preview_token),
        409, 'PREVIEW_CHANGED');
    await expectProblem(await save({ ...draft, note: 'lain' }, pv.preview_token), 409, 'PREVIEW_CHANGED');

    await client.query('UPDATE products SET normal_sale_price = 14500 WHERE sku = $1', ['SKU-0001']);
    try {
        await expectProblem(await save(draft, pv.preview_token), 409, 'PREVIEW_CHANGED');
    } finally {
        await client.query('UPDATE products SET normal_sale_price = 14000 WHERE sku = $1', ['SKU-0001']);
    }

    const stock = await stockOf('SKU-0001');
    await setStock('SKU-0001', stock - 1);
    try {
        await expectProblem(await save(draft, pv.preview_token), 409, 'PREVIEW_CHANGED');
    } finally {
        await setStock('SKU-0001', stock);
    }

    await client.query('UPDATE products SET active = false WHERE sku = $1', ['SKU-0001']);
    try {
        await expectProblem(await save(draft, pv.preview_token), 409, 'PREVIEW_CHANGED');
    } finally {
        await client.query('UPDATE products SET active = true WHERE sku = $1', ['SKU-0001']);
    }
    assert.deepEqual(await counts(), before);
});

test('idempotensi: key + isian sama mengulang hasil, stok berubah sekali; isian lain 422; tanpa key/sesi/origin', async () => {
    const draft = direct([line('SKU-0002', 2)]);
    const pv = await previewOk(draft);
    const key = randomUUID();
    const stock = await stockOf('SKU-0002');
    const first = await save(draft, pv.preview_token, { key });
    const firstBody = await first.json();
    assert.equal(first.status, 201);
    const before = await counts();
    const again = await save(draft, pv.preview_token, { key });
    assert.equal(again.status, 201);
    assert.deepEqual(await again.json(), firstBody);
    assert.deepEqual(await counts(), before);
    assert.equal(await stockOf('SKU-0002'), stock - 2);

    await expectProblem(await save(direct([line('SKU-0002', 1)]), pv.preview_token, { key }),
        422, 'IDEMPOTENCY_KEY_REUSED');
    // Token sudah dipakai: simpan dengan key baru tidak bisa memakainya lagi.
    await expectProblem(await save(draft, pv.preview_token), 409, 'PREVIEW_EXPIRED');
    await expectProblem(await save(draft, pv.preview_token, { key: null }), 400, 'INVALID_REQUEST');
    await expectProblem(await save(draft, pv.preview_token, { withCookie: false }), 401, 'AUTH_REQUIRED');
    await expectProblem(await preview(draft, { withCookie: false }), 401, 'AUTH_REQUIRED');
    await expectProblem(await save(draft, pv.preview_token, { headers: { origin: 'https://jahat.example' } }),
        403, 'FORBIDDEN');
    await expectProblem(await post('/sales', draft), 422, 'VALIDATION_ERROR');
    assert.deepEqual(await counts(), before);
});

test('dua penjualan bersamaan atas stok terakhir: hanya satu sukses, stok tidak negatif', async () => {
    await setStock('SKU-0004', 3);
    const draft = direct([line('SKU-0004', 3, { price_mode: 'manual', sale_price: '20000' })]);
    const [a, b] = [await previewOk(draft), await previewOk(draft)];
    const before = await counts();
    const results = await Promise.all([save(draft, a.preview_token), save(draft, b.preview_token)]);
    const statuses = results.map((r) => r.status).sort();
    assert.deepEqual(statuses, [201, 409]);
    const loser = results.find((r) => r.status === 409);
    assert.equal((await loser.json()).code, 'STOCK_INSUFFICIENT');
    assert.equal(await stockOf('SKU-0004'), 0);
    const after = await counts();
    assert.equal(after.transactions, before.transactions + 1);
    assert.equal(after.movements, before.movements + 1);
    const { rows } = await client.query(
        `SELECT number FROM transactions WHERE type = 'penjualan' ORDER BY number`);
    assert.deepEqual(rows.map((r) => r.number), rows.map((_, i) => `TRX-${String(i + 1).padStart(3, '0')}`));
});
