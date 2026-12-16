// Tes FS-07 (kontrak §7, §8, §9): riwayat transaksi, detail, koreksi jumlah (dry-run & commit),
// kunci baris, gerbang Q-03, PREVIEW_CHANGED, idempotensi, rekap penjualan, dan otorisasi.
// PERHATIAN: tes integrasi menjalankan seed, yang mengosongkan semua tabel di database .env.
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
let server, base, prisma, client, cookie;
const P = {};
const M = {};

before(async () => {
    const seed = spawnSync(process.execPath, ['prisma/seed.js'], { encoding: 'utf8' });
    assert.equal(seed.status, 0, `seed gagal: ${seed.stderr}`);
    prisma = createPrisma();
    const salePreviews = createSalePreviewStore();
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

function reqJson(method, path, body, { key = randomUUID(), withCookie = true, origin } = {}) {
    return fetch(`${base}${path}`, {
        method,
        headers: {
            ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
            ...(withCookie ? { cookie } : {}),
            ...(key ? { 'idempotency-key': key } : {}),
            ...(origin ? { origin } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
}

const stockOf = async (sku) => (await client.query('SELECT stock FROM products WHERE sku = $1', [sku])).rows[0].stock;

async function createSale(items, discount = null) {
    const draft = {
        transaction_date: TODAY,
        buyer: { type: 'partner', partner_id: M['MTR-0001'].id },
        items,
        ...(discount ? { discount } : {}),
    };
    const pvRes = await reqJson('POST', '/sales/calculate-preview', draft);
    const pv = await pvRes.json();
    assert.equal(pvRes.status, 200, JSON.stringify(pv));

    const saveRes = await reqJson('POST', '/sales', { ...draft, preview_token: pv.preview_token });
    const saved = await saveRes.json();
    assert.equal(saveRes.status, 201, JSON.stringify(saved));
    return saved;
}

test('otorisasi FS-07: tanpa sesi -> 401 AUTH_REQUIRED, Origin asing pada POST -> 403 FORBIDDEN', async () => {
    const r1 = await reqJson('GET', '/transactions', undefined, { withCookie: false });
    assert.equal(r1.status, 401);
    assert.equal((await r1.json()).code, 'AUTH_REQUIRED');

    const r2 = await reqJson('GET', `/reports/sales-summary?from=${TODAY}&to=${TODAY}`, undefined, { withCookie: false });
    assert.equal(r2.status, 401);

    const r3 = await reqJson('POST', `/transactions/${randomUUID()}/corrections/dry-run`, {
        revision: 1,
        items: [{ item_id: randomUUID(), quantity: 1 }],
    }, { origin: 'https://evil.example' });
    assert.equal(r3.status, 403);
    assert.equal((await r3.json()).code, 'FORBIDDEN');
});

test('GET /transactions: validasi from/to berpasangan, tanggal tidak valid 422, dan format data[]', async () => {
    const missingTo = await reqJson('GET', `/transactions?from=${TODAY}`);
    assert.equal(missingTo.status, 422);

    const invalidDate = await reqJson('GET', `/transactions?from=2026-02-30&to=2026-02-31`);
    assert.equal(invalidDate.status, 422);

    const reversed = await reqJson('GET', `/transactions?from=${TODAY}&to=2020-01-01`);
    assert.equal(reversed.status, 422);

    const ok = await reqJson('GET', '/transactions?page=1&page_size=20');
    const body = await ok.json();
    assert.equal(ok.status, 200, JSON.stringify(body));
    assert.ok(Array.isArray(body.data));
    assert.equal(body.items, undefined);
});

test('GET /transactions: matched_quantity penyesuaian stok mengikuti arah mutasi (keluar negatif)', async () => {
    const prodId = P['SKU-0003'];
    const beforeStock = await stockOf('SKU-0003');
    const adjRes = await reqJson('POST', `/products/${prodId}/stock-adjustments`, {
        counted_stock: beforeStock - 2,
        expected_stock_before: beforeStock,
        reason: 'rusak',
        note: 'Uji arah matched_quantity',
    });
    assert.equal(adjRes.status, 201);

    const listRes = await reqJson('GET', `/transactions?type=penyesuaian_stok&product_id=${prodId}`);
    const listBody = await listRes.json();
    assert.equal(listRes.status, 200);
    assert.equal(listBody.data[0].matched_quantity, -2);

    const detailRes = await reqJson('GET', `/transactions/${listBody.data[0].id}`);
    const detailBody = await detailRes.json();
    assert.equal(detailRes.status, 200);
    assert.equal(detailBody.adjustment_reason, 'rusak');
});

test('koreksi penjualan 5 -> 4 end-to-end: dry-run, commit (FOR UPDATE), idempotensi replay, dan rekap', async () => {
    const initialStock = await stockOf('SKU-0001');
    const sale = await createSale([
        { product_id: P['SKU-0001'], quantity: 5, price_mode: 'auto' },
    ]);
    assert.equal(await stockOf('SKU-0001'), initialStock - 5);

    const itemId = sale.items[0].id;
    const dryPayload = { revision: 1, items: [{ item_id: itemId, quantity: 4 }] };
    const dryRes = await reqJson('POST', `/transactions/${sale.id}/corrections/dry-run`, dryPayload);
    const dryBody = await dryRes.json();
    assert.equal(dryRes.status, 200, JSON.stringify(dryBody));
    assert.equal(dryBody.changes[0].stock_delta, 1);
    assert.equal(dryBody.totals_before.item_discount, '0');
    assert.ok(dryBody.totals_before.after_item_discounts);
    assert.equal(dryBody.items_before[0].id, itemId);
    assert.equal(dryBody.items_after[0].id, itemId);
    assert.equal(dryBody.items_after[0].quantity, 4);
    assert.ok(dryBody.items_before[0].name);
    assert.ok(dryBody.items_before[0].unit);
    assert.ok(dryBody.items_before[0].sale_price);

    const idemKey = randomUUID();
    const commitPayload = { ...dryPayload, preview_token: dryBody.preview_token };
    const commitRes = await reqJson('POST', `/transactions/${sale.id}/corrections/commit`, commitPayload, { key: idemKey });
    const commitBody = await commitRes.json();
    assert.equal(commitRes.status, 201, JSON.stringify(commitBody));
    assert.equal(commitBody.transaction.revision, 2);
    assert.equal(commitBody.transaction.items[0].quantity, 4);
    assert.equal(commitBody.changes[0].stock_delta, 1);
    assert.equal(await stockOf('SKU-0001'), initialStock - 4);

    // Replay idempotensi dengan key + body sama tetap mengembalikan 201 identik tanpa mengubah stok lagi
    const replayRes = await reqJson('POST', `/transactions/${sale.id}/corrections/commit`, commitPayload, { key: idemKey });
    const replayBody = await replayRes.json();
    assert.equal(replayRes.status, 201, JSON.stringify(replayBody));
    assert.deepEqual(replayBody, commitBody);
    assert.equal(await stockOf('SKU-0001'), initialStock - 4);

    // Rekap periode hari ini vs periode kosong
    const sumRes = await reqJson('GET', `/reports/sales-summary?from=${TODAY}&to=${TODAY}`);
    const sumBody = await sumRes.json();
    assert.equal(sumRes.status, 200);
    assert.ok(sumBody.transaction_count >= 1);

    const emptyRes = await reqJson('GET', '/reports/sales-summary?from=2020-01-01&to=2020-01-02');
    const emptyBody = await emptyRes.json();
    assert.equal(emptyRes.status, 200);
    assert.equal(emptyBody.transaction_count, 0);
    assert.equal(emptyBody.net_sales, '0');
    assert.deepEqual(emptyBody.products, []);
});

test('commit menolak 409 PREVIEW_CHANGED bila stok berubah di antara dry-run dan commit', async () => {
    const sale = await createSale([
        { product_id: P['SKU-0002'], quantity: 3, price_mode: 'normal' },
    ]);
    const itemId = sale.items[0].id;
    const dryPayload = { revision: 1, items: [{ item_id: itemId, quantity: 2 }] };
    const dryRes = await reqJson('POST', `/transactions/${sale.id}/corrections/dry-run`, dryPayload);
    const dryBody = await dryRes.json();
    assert.equal(dryRes.status, 200);

    // Simulasikan transaksi lain mengubah stok produk di antara dry-run dan commit
    await client.query('UPDATE products SET stock = stock - 1 WHERE id = $1', [P['SKU-0002']]);

    const commitRes = await reqJson('POST', `/transactions/${sale.id}/corrections/commit`, {
        ...dryPayload,
        preview_token: dryBody.preview_token,
    });
    const commitBody = await commitRes.json();
    assert.equal(commitRes.status, 409, JSON.stringify(commitBody));
    assert.equal(commitBody.code, 'PREVIEW_CHANGED');
});

test('gerbang Q-03 & NO_CHANGES: tolak penyesuaian diskon saat diskon lama masih muat, dan izinkan bila melebihi basis baru', async () => {
    // Diskon item Rp15.000 pada 2 x Rp10.000 = Rp20.000
    const sale = await createSale([
        { product_id: P['SKU-0002'], quantity: 2, price_mode: 'normal', discount: { type: 'rp', value: '15000' } },
    ]);
    const itemId = sale.items[0].id;

    // Kirim diskon identik tanpa ubah qty -> 422 NO_CHANGES
    const noChangeRes = await reqJson('POST', `/transactions/${sale.id}/corrections/dry-run`, {
        revision: 1,
        items: [{ item_id: itemId, quantity: 2, discount: { type: 'rp', value: '15000' } }],
    });
    assert.equal(noChangeRes.status, 422);
    assert.equal((await noChangeRes.json()).code, 'NO_CHANGES');

    // Ubah diskon tanpa melebihi basis (qty tetap 2, basis Rp20.000 >= Rp15.000) -> 422 DISCOUNT_NOT_ALLOWED (Q-03)
    const invalidQ03Res = await reqJson('POST', `/transactions/${sale.id}/corrections/dry-run`, {
        revision: 1,
        items: [{ item_id: itemId, quantity: 2, discount: { type: 'rp', value: '5000' } }],
    });
    assert.equal(invalidQ03Res.status, 422);
    assert.equal((await invalidQ03Res.json()).code, 'DISCOUNT_NOT_ALLOWED');

    // Kurangi qty ke 1 -> basis baru Rp10.000 < Rp15.000, penyesuaian diskon ke "0" (dinolkan) diterima!
    const validQ03Res = await reqJson('POST', `/transactions/${sale.id}/corrections/dry-run`, {
        revision: 1,
        items: [{ item_id: itemId, quantity: 1, discount: { type: 'rp', value: '0' } }],
    });
    const validQ03Body = await validQ03Res.json();
    assert.equal(validQ03Res.status, 200, JSON.stringify(validQ03Body));
    assert.equal(validQ03Body.totals_after.net_sales, '10000');
});

test('koreksi diskon item lama melebihi subtotal baru ditolak 422 DISCOUNT_EXCEEDS_BASE dan diterima jika disesuaikan', async () => {
    // 5 x Rp14.000 = Rp70.000, diskon item lama Rp60.000
    const sale = await createSale([
        { product_id: P['SKU-0002'], quantity: 1, price_mode: 'normal' },
        { product_id: P['SKU-0001'], quantity: 5, price_mode: 'auto', discount: { type: 'rp', value: '60000' } },
    ]);
    const basrengItem = sale.items.find((it) => it.product_id === P['SKU-0001']);

    // Koreksi 5 -> 4 (subtotal baru 56.000 < diskon lama 60.000) tanpa penyesuaian -> 422 DISCOUNT_EXCEEDS_BASE di /items/0/discount
    const errRes = await reqJson('POST', `/transactions/${sale.id}/corrections/dry-run`, {
        revision: 1,
        items: [{ item_id: basrengItem.id, quantity: 4 }],
    });
    const errBody = await errRes.json();
    assert.equal(errRes.status, 422, JSON.stringify(errBody));
    assert.equal(errBody.code, 'DISCOUNT_EXCEEDS_BASE');
    assert.equal(errBody.errors[0].path, '/items/0/discount');

    // Koreksi yang sama dengan penyesuaian diskon -> dry-run 200 & commit 201
    const dryPayload = {
        revision: 1,
        items: [{ item_id: basrengItem.id, quantity: 4, discount: { type: 'rp', value: '50000' } }],
    };
    const okDry = await reqJson('POST', `/transactions/${sale.id}/corrections/dry-run`, dryPayload);
    const okDryBody = await okDry.json();
    assert.equal(okDry.status, 200, JSON.stringify(okDryBody));
    assert.equal(okDryBody.totals_after.net_sales, '16000'); // 10.000 (SKU-0002) + (56.000 - 50.000)

    const okCommit = await reqJson('POST', `/transactions/${sale.id}/corrections/commit`, {
        ...dryPayload,
        preview_token: okDryBody.preview_token,
    });
    const okCommitBody = await okCommit.json();
    assert.equal(okCommit.status, 201, JSON.stringify(okCommitBody));
    assert.equal(okCommitBody.transaction.revision, 2);
});

test('koreksi memakai body hasil Joi: diskon "50.000" tersimpan Rp50.000, angka berbentuk string diterima', async () => {
    // Sebelumnya controller membaca req.body mentah: "50.000" terbaca Rp50, revision "1" ditolak 409,
    // dan quantity "4" lolos dry-run lalu commit gagal 500.
    const sale = await createSale([
        { product_id: P['SKU-0002'], quantity: 1, price_mode: 'normal' },
        { product_id: P['SKU-0001'], quantity: 5, price_mode: 'auto', discount: { type: 'rp', value: '60000' } },
    ]);
    const basrengItem = sale.items.find((it) => it.product_id === P['SKU-0001']);
    const dryPayload = {
        revision: '1',
        items: [{ item_id: basrengItem.id, quantity: '4', discount: { type: 'rp', value: '50.000' } }],
    };
    const dryRes = await reqJson('POST', `/transactions/${sale.id}/corrections/dry-run`, dryPayload);
    const dryBody = await dryRes.json();
    assert.equal(dryRes.status, 200, JSON.stringify(dryBody));
    assert.equal(dryBody.items_after.find((it) => it.id === basrengItem.id).quantity, 4);
    assert.equal(dryBody.totals_after.net_sales, '16000');

    const commitRes = await reqJson('POST', `/transactions/${sale.id}/corrections/commit`, {
        ...dryPayload,
        preview_token: dryBody.preview_token,
    });
    const commitBody = await commitRes.json();
    assert.equal(commitRes.status, 201, JSON.stringify(commitBody));
    const { rows: [item] } = await client.query(
        'SELECT quantity, discount_amount::text AS discount_amount FROM transaction_items WHERE id = $1', [basrengItem.id]);
    assert.equal(item.quantity, 4);
    assert.equal(item.discount_amount, '50000');
});

test('commit koreksi yang dikirim ulang bersamaan dengan key sama: semua menerima 201 identik, stok berubah sekali', async () => {
    const initialStock = await stockOf('SKU-0003');
    const sale = await createSale([{ product_id: P['SKU-0003'], quantity: 5, price_mode: 'normal' }]);
    const dryPayload = { revision: 1, items: [{ item_id: sale.items[0].id, quantity: 3 }] };
    const dryRes = await reqJson('POST', `/transactions/${sale.id}/corrections/dry-run`, dryPayload);
    const dryBody = await dryRes.json();
    assert.equal(dryRes.status, 200, JSON.stringify(dryBody));

    const key = randomUUID();
    const commitPayload = { ...dryPayload, preview_token: dryBody.preview_token };
    const responses = await Promise.all([1, 2, 3].map(() =>
        reqJson('POST', `/transactions/${sale.id}/corrections/commit`, commitPayload, { key })));
    const bodies = await Promise.all(responses.map((r) => r.json()));
    assert.deepEqual(responses.map((r) => r.status), [201, 201, 201], JSON.stringify(bodies));
    assert.deepEqual(bodies[1], bodies[0]);
    assert.deepEqual(bodies[2], bodies[0]);
    assert.equal(await stockOf('SKU-0003'), initialStock - 3);
});
