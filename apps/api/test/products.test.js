// Membuktikan produk FS-04 (kontrak §3): daftar & detail, tambah produk dengan
// barang masuk awal, ubah produk tanpa satuan/stok, unggah & pasang foto,
// mutasi stok per produk, dan aturan idempotensi POST /products.
// PERHATIAN: tes ini menjalankan seed, yang mengosongkan semua tabel di database .env.
import 'dotenv/config';
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { access } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app.js';
import { createPrisma } from '../src/db.js';
import { connect } from './helpers/db.js';
import { MAX_PHOTO_BYTES, UPLOAD_TTL_MS } from '../src/utils/product-photo.js';
import { businessDateToday } from '../src/utils/business-date.js';

const uploadsRoot = process.env.UPLOAD_DIR || fileURLToPath(new URL('../uploads/', import.meta.url));
// PNG 1x1 minimal: delapan bita tanda tangan sudah cukup untuk sniffMime,
// dan berkas yang sama harus keluar utuh saat disajikan kembali.
const PNG = Buffer.from(
    '89504e470d0a1a0a0000000d4948445200000001000000010806000000'
    + '1f15c4890000000d49444154789c6360000002000154a24f5f0000000049454e44ae426082',
    'hex',
);

let server, base, prisma, client, cookie, basreng, kerupuk;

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
        `SELECT id, name, sku FROM products WHERE name IN ('Basreng', 'Kerupuk')`);
    basreng = rows.find((r) => r.name === 'Basreng');
    kerupuk = rows.find((r) => r.name === 'Kerupuk');
    assert.equal(basreng.sku, 'SKU-0001');
    assert.equal(kerupuk.sku, 'SKU-0002');
});

after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await prisma.$disconnect();
    await client.end();
});

function api(path, { method = 'GET', body, key, withCookie = true, headers = {} } = {}) {
    const h = { ...(withCookie ? { cookie } : {}), ...headers };
    let payload;
    if (body !== undefined) {
        h['content-type'] = 'application/json';
        payload = JSON.stringify(body);
    }
    if (key != null) h['idempotency-key'] = key;
    return fetch(`${base}${path}`, { method, headers: h, body: payload });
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
        `SELECT (SELECT count(*) FROM products)::int AS products,
                (SELECT count(*) FROM transactions)::int AS transactions,
                (SELECT count(*) FROM transaction_items)::int AS items,
                (SELECT count(*) FROM stock_movements)::int AS movements,
                (SELECT count(*) FROM idempotency_requests)::int AS idempotency`);
    return rows[0];
}

// ---------- Daftar & detail ----------

test('daftar produk: tanpa sesi 401; parameter tidak valid 422', async () => {
    await expectProblem(await api('/products', { withCookie: false }), 401, 'AUTH_REQUIRED');

    for (const [query, path] of [
        ['?page=0', '/page'],
        ['?page_size=101', '/page_size'],
        [`?q=${'x'.repeat(151)}`, '/q'],
    ]) {
        const problem = await expectProblem(await api(`/products${query}`), 422, 'VALIDATION_ERROR');
        assert.ok(problem.errors.some((e) => e.path === path), `errors harus memuat ${path}`);
    }
});

test('daftar produk: urut nama, hanya aktif, menyertakan pilihan kategori & satuan', async () => {
    const res = await api('/products');
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const body = await res.json();
    assert.equal(body.page, 1);
    assert.equal(body.page_size, 20);
    assert.equal(body.total, 5);
    assert.deepEqual(body.data.map((p) => p.name),
        ['Basreng', 'Kacang Atom', 'Keripik Singkong Balado', 'Kerupuk', 'Makaroni Pedas']);
    assert.deepEqual(body.options, {
        categories: ['Kacang', 'Keripik', 'Kerupuk', 'Makaroni'],
        units: ['bal', 'pak', 'toples'],
    });

    const first = body.data[0];
    assert.deepEqual(Object.keys(first).sort(), [
        'active', 'category', 'description', 'id', 'name', 'normal_sale_price',
        'photo_url', 'purchase_price', 'sku', 'stock', 'unit', 'updated_at',
    ]);
    assert.equal(first.sku, 'SKU-0001');
    assert.equal(first.stock, 50);
    assert.equal(first.purchase_price, '11000');
    assert.equal(first.normal_sale_price, '14000');
    assert.equal(first.photo_url, null);
    assert.equal(first.active, true);
    assert.match(first.updated_at, /^\d{4}-\d{2}-\d{2}T/);
});

test('daftar produk: filter q & category, paginasi, produk nonaktif disembunyikan', async () => {
    let body = await (await api('/products?q=KACANG')).json();
    assert.equal(body.total, 1);
    assert.deepEqual(body.data.map((p) => p.name), ['Kacang Atom']);

    body = await (await api('/products?category=keripik')).json();
    assert.equal(body.total, 2);
    assert.deepEqual(body.data.map((p) => p.name), ['Basreng', 'Keripik Singkong Balado']);

    body = await (await api('/products?page=2&page_size=2')).json();
    assert.equal(body.total, 5);
    assert.equal(body.page, 2);
    assert.equal(body.page_size, 2);
    assert.deepEqual(body.data.map((p) => p.name), ['Keripik Singkong Balado', 'Kerupuk']);

    await client.query('UPDATE products SET active = false WHERE id = $1', [kerupuk.id]);
    try {
        body = await (await api('/products')).json();
        assert.equal(body.total, 4);
        body = await (await api('/products?q=kerupuk')).json();
        assert.equal(body.total, 0);
        // Detail tetap bisa dibaca walau nonaktif.
        assert.equal((await api(`/products/${kerupuk.id}`)).status, 200);
    } finally {
        await client.query('UPDATE products SET active = true WHERE id = $1', [kerupuk.id]);
    }
});

test('detail produk: 200, id bukan UUID 422, produk tidak ada 404', async () => {
    const res = await api(`/products/${basreng.id}`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.id, basreng.id);
    assert.equal(body.category, 'Keripik');
    assert.equal(body.unit, 'bal');

    const problem = await expectProblem(await api(`/products/${randomUUID()}`), 404, 'NOT_FOUND');
    assert.equal(problem.title, 'Not Found');
    await expectProblem(await api('/products/bukan-uuid'), 422, 'VALIDATION_ERROR');
});

// ---------- Arsip & aktifkan kembali ----------

const names = (body) => body.data.map((p) => p.name);
const post = (path, opts = {}) => api(path, { method: 'POST', ...opts });

async function productRow(id) {
    const { rows } = await client.query('SELECT * FROM products WHERE id = $1', [id]);
    return rows[0];
}

test('daftar produk: status default active, archived hanya arsip, nilai lain 422 di /status', async () => {
    for (const value of ['semua', 'ACTIVE', '', 'active&status=archived']) {
        const problem = await expectProblem(await api(`/products?status=${value}`), 422, 'VALIDATION_ERROR');
        assert.ok(problem.errors.some((e) => e.path === '/status'), `status=${value} harus memuat /status`);
    }

    // Belum ada arsip: daftar kosong tetap membawa options.
    let body = await (await api('/products?status=archived')).json();
    assert.equal(body.total, 0);
    assert.deepEqual(body.data, []);
    const { options } = await (await api('/products')).json();
    assert.ok(options.categories.length > 0 && options.units.length > 0);
    assert.deepEqual(body.options, options);

    try {
        assert.equal((await post(`/products/${kerupuk.id}/archive`)).status, 200);
        const active = ['Basreng', 'Kacang Atom', 'Keripik Singkong Balado', 'Makaroni Pedas'];
        for (const query of ['', '?status=active']) {
            body = await (await api(`/products${query}`)).json();
            assert.deepEqual(names(body), active);
            assert.equal(body.total, 4);
        }
        const res = await api('/products?status=archived');
        assert.equal(res.headers.get('cache-control'), 'no-store');
        body = await res.json();
        assert.deepEqual(names(body), ['Kerupuk']);
        assert.equal(body.total, 1);
        assert.equal(body.data[0].active, false);
        assert.deepEqual(body.options, options);
    } finally {
        await post(`/products/${kerupuk.id}/restore`);
    }
    assert.equal((await (await api('/products')).json()).total, 5);
});

test('daftar produk: pencarian, kategori, dan paginasi bekerja di status active dan archived', async () => {
    const all = (await (await api('/products')).json()).data;
    const archived = all.filter((p) => ['Basreng', 'Keripik Singkong Balado', 'Kerupuk'].includes(p.name));
    try {
        // Keripik: satu tetap aktif supaya filter kategori terbukti memisahkan status.
        for (const { id } of archived.filter((p) => p.name !== 'Basreng')) await post(`/products/${id}/archive`);
        const get = async (query) => (await api(`/products?${query}`)).json();
        assert.deepEqual(names(await get('category=keripik')), ['Basreng']);
        assert.deepEqual(names(await get('status=archived&category=keripik')), ['Keripik Singkong Balado']);

        await post(`/products/${basreng.id}/archive`);
        assert.deepEqual(names(await get('status=archived&q=KERUP')), ['Kerupuk']);
        assert.equal((await get('status=active&q=KERUP')).total, 0);
        assert.equal((await get('status=archived&q=kacang')).total, 0);
        assert.deepEqual(names(await get('status=active&q=kacang')), ['Kacang Atom']);
        assert.deepEqual(names(await get('status=archived&q=bas&category=keripik')), ['Basreng']);

        let body = await get('status=archived&page=2&page_size=2');
        assert.deepEqual([body.total, body.page, body.page_size], [3, 2, 2]);
        assert.deepEqual(names(body), ['Kerupuk']);
        body = await get('status=active&page=2&page_size=1');
        assert.deepEqual([body.total, body.page, body.page_size], [2, 2, 1]);
        assert.deepEqual(names(body), ['Makaroni Pedas']);
    } finally {
        for (const { id } of archived) await post(`/products/${id}/restore`);
    }
});

test('arsip & aktifkan kembali: 200 Product terbaru, hanya active dan updated_at berubah', async () => {
    const before = await productRow(kerupuk.id);
    const rowsBefore = await counts();
    const shape = Object.keys(await (await api(`/products/${kerupuk.id}`)).json()).sort();
    let previous = before;
    for (const [action, active] of [['archive', false], ['restore', true]]) {
        const res = await post(`/products/${kerupuk.id}/${action}`);
        assert.equal(res.status, 200);
        assert.equal(res.headers.get('cache-control'), 'no-store');
        const body = await res.json();
        assert.deepEqual(Object.keys(body).sort(), shape);
        assert.equal(body.active, active);
        assert.deepEqual(body, await (await api(`/products/${kerupuk.id}`)).json());

        const row = await productRow(kerupuk.id);
        assert.deepEqual(row, { ...before, active, updated_at: row.updated_at });
        assert.ok(row.updated_at > previous.updated_at, 'updated_at harus maju');
        previous = row;
    }
    assert.deepEqual(await counts(), rowsBefore);
});

test('arsip & aktifkan kembali: diulang tetap 200 tanpa menulis apa pun', async () => {
    // xmin berganti pada setiap UPDATE, termasuk yang nilainya sama.
    const version = async () => (await client.query(
        'SELECT xmin::text, updated_at FROM products WHERE id = $1', [kerupuk.id])).rows[0];
    for (const action of ['restore', 'archive', 'restore']) {
        const first = await (await post(`/products/${kerupuk.id}/${action}`)).json();
        const before = await version();
        const again = await post(`/products/${kerupuk.id}/${action}`);
        assert.equal(again.status, 200);
        assert.deepEqual(await again.json(), first);
        assert.deepEqual(await version(), before);
    }
});

test('arsip saat stok sedang diubah transaksi lain: menunggu kunci dan tidak menimpa stok baru', async () => {
    const { stock } = await productRow(kerupuk.id);
    let pending;
    try {
        await client.query('BEGIN');
        await client.query('SELECT id FROM products WHERE id = $1 FOR UPDATE', [kerupuk.id]);
        await client.query('UPDATE products SET stock = stock - 1 WHERE id = $1', [kerupuk.id]);
        pending = post(`/products/${kerupuk.id}/archive`);
        const early = await Promise.race([pending, new Promise((r) => setTimeout(r, 300, 'menunggu'))]);
        assert.equal(early, 'menunggu');
        await client.query('COMMIT');
        const res = await pending;
        assert.equal(res.status, 200);
        const body = await res.json();
        assert.deepEqual([body.active, body.stock], [false, stock - 1]);
        assert.equal((await productRow(kerupuk.id)).stock, stock - 1);
    } finally {
        await client.query('ROLLBACK');
        await pending?.catch(() => {});
        await client.query('UPDATE products SET stock = $2, active = true WHERE id = $1', [kerupuk.id, stock]);
    }
});

test('arsip & aktifkan kembali: 401 tanpa sesi, 403 Origin asing, 404 tidak ada, 422 bukan UUID', async () => {
    const before = await productRow(kerupuk.id);
    for (const action of ['archive', 'restore']) {
        const path = `/products/${kerupuk.id}/${action}`;
        await expectProblem(await post(path, { withCookie: false }), 401, 'AUTH_REQUIRED');
        await expectProblem(await post(path, { headers: { origin: 'https://jahat.example' } }), 403, 'FORBIDDEN');
        await expectProblem(await post(`/products/${randomUUID()}/${action}`), 404, 'NOT_FOUND');
        const problem = await expectProblem(await post(`/products/bukan-uuid/${action}`), 422, 'VALIDATION_ERROR');
        assert.equal(problem.errors[0].path, '/id');
    }
    assert.deepEqual(await productRow(kerupuk.id), before);
});

test('produk tidak bisa dihapus permanen: DELETE /products/{id} bukan endpoint', async () => {
    const before = await productRow(kerupuk.id);
    const res = await api(`/products/${kerupuk.id}`, { method: 'DELETE' });
    assert.equal(res.status, 404);
    assert.deepEqual(await productRow(kerupuk.id), before);
});

// ---------- Tambah produk ----------

const VALID = {
    name: 'Cireng Bumbu Pedas',
    category: 'Keripik',
    unit: 'pak',
    opening_stock: 10,
    purchase_price: '8.000',
    normal_sale_price: '10.000',
    description: '  renyah  ',
};

test('tambah produk: butuh Idempotency-Key, origin sah, dan isian valid', async () => {
    await expectProblem(await api('/products', { method: 'POST', body: VALID, key: null }),
        400, 'INVALID_REQUEST');
    await expectProblem(await api('/products', { method: 'POST', body: VALID, key: 'bukan-uuid' }),
        400, 'INVALID_REQUEST');
    await expectProblem(await api('/products', {
        method: 'POST', body: VALID, headers: { origin: 'https://jahat.example' },
    }), 403, 'FORBIDDEN');

    for (const [body, path] of [
        [{}, '/name'],
        [{ ...VALID, name: 'x'.repeat(151) }, '/name'],
        [{ ...VALID, category: 'Gorengan' }, '/category'],
        [{ ...VALID, unit: 'x'.repeat(11) }, '/unit'],
        [{ ...VALID, opening_stock: -1 }, '/opening_stock'],
        [{ ...VALID, opening_stock: 1.5 }, '/opening_stock'],
        [{ ...VALID, purchase_price: '12.34' }, '/purchase_price'],
        [{ ...VALID, purchase_price: '-5.000' }, '/purchase_price'],
        [{ ...VALID, photo_upload_id: 'bukan-uuid' }, '/photo_upload_id'],
    ]) {
        const problem = await expectProblem(
            await api('/products', { method: 'POST', body, key: randomUUID() }), 422, 'VALIDATION_ERROR');
        assert.ok(problem.errors.some((e) => e.path === path), `errors harus memuat ${path}`);
    }
});

let createdProduct, createdEntryId, firstKey;

test('tambah produk: 201 SKU berikutnya + barang masuk awal BM-005 dan satu mutasi masuk', async () => {
    const before = await counts();
    firstKey = randomUUID();
    const res = await api('/products', { method: 'POST', body: VALID, key: firstKey });
    assert.equal(res.status, 201);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const body = await res.json();

    createdProduct = body.product;
    createdEntryId = body.opening_transaction_id;
    assert.equal(createdProduct.sku, 'SKU-0006');
    assert.equal(createdProduct.name, 'Cireng Bumbu Pedas');
    assert.equal(createdProduct.category, 'Keripik');
    assert.equal(createdProduct.unit, 'pak');
    assert.equal(createdProduct.stock, 10);
    assert.equal(createdProduct.purchase_price, '8000');
    assert.equal(createdProduct.normal_sale_price, '10000');
    assert.equal(createdProduct.description, 'renyah');
    assert.equal(createdProduct.photo_url, null);
    assert.equal(createdProduct.active, true);
    assert.ok(createdEntryId, 'opening_transaction_id harus terisi');

    const trx = await client.query(
        `SELECT number, type::text AS type, stock_in_source::text AS source, channel::text AS channel,
                note, revision, to_char(date, 'YYYY-MM-DD') AS date
         FROM transactions WHERE id = $1`, [createdEntryId]);
    assert.deepEqual(trx.rows[0], {
        number: 'BM-005', type: 'barang_masuk', source: 'opening_stock', channel: 'dashboard',
        note: null, revision: 1, date: businessDateToday().ymd,
    });

    const item = await client.query(
        `SELECT id, product_id, product_name, quantity, unit, purchase_price
         FROM transaction_items WHERE transaction_id = $1`, [createdEntryId]);
    assert.equal(item.rows.length, 1);
    assert.equal(item.rows[0].product_id, createdProduct.id);
    assert.equal(item.rows[0].product_name, 'Cireng Bumbu Pedas');
    assert.equal(item.rows[0].quantity, 10);
    assert.equal(item.rows[0].unit, 'pak');
    assert.equal(item.rows[0].purchase_price, '8000');

    const movement = await client.query(
        `SELECT transaction_id, transaction_item_id, direction::text AS direction, quantity,
                stock_before, stock_after
         FROM stock_movements WHERE transaction_id = $1`, [createdEntryId]);
    assert.deepEqual(movement.rows, [{
        transaction_id: createdEntryId,
        transaction_item_id: item.rows[0].id,
        direction: 'in', quantity: 10, stock_before: 0, stock_after: 10,
    }]);

    const after = await counts();
    assert.deepEqual(after, {
        products: before.products + 1,
        transactions: before.transactions + 1,
        items: before.items + 1,
        movements: before.movements + 1,
        idempotency: before.idempotency + 1,
    });
});

test('tambah produk: replay key sama mengulang respons; isian lain 422 IDEMPOTENCY_KEY_REUSED', async () => {
    const before = await counts();
    const replay = await api('/products', { method: 'POST', body: VALID, key: firstKey });
    assert.equal(replay.status, 201);
    assert.deepEqual(await replay.json(), { product: createdProduct, opening_transaction_id: createdEntryId });
    assert.deepEqual(await counts(), before);

    await expectProblem(
        await api('/products', { method: 'POST', body: { ...VALID, opening_stock: 11 }, key: firstKey }),
        422, 'IDEMPOTENCY_KEY_REUSED');
    assert.deepEqual(await counts(), before);
});

test('tambah produk: nama kembar (beda besar-kecil & spasi) 409 DUPLICATE_NAME', async () => {
    const before = await counts();
    const problem = await expectProblem(
        await api('/products', {
            method: 'POST', body: { ...VALID, name: '  cireng bumbu pedas ' }, key: randomUUID(),
        }), 409, 'DUPLICATE_NAME');
    assert.equal(problem.errors[0].path, '/name');
    assert.deepEqual(await counts(), before);
});

test('tambah produk stok awal 0: tanpa transaksi barang masuk', async () => {
    const before = await counts();
    const res = await api('/products', {
        method: 'POST',
        key: randomUUID(),
        body: { name: 'Kacang Bawang', category: 'Kacang', unit: 'pak', opening_stock: 0, purchase_price: '9.000' },
    });
    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.opening_transaction_id, null);
    assert.equal(body.product.sku, 'SKU-0007');
    assert.equal(body.product.stock, 0);
    assert.equal(body.product.normal_sale_price, null);
    assert.equal(body.product.description, null);

    const after = await counts();
    assert.deepEqual(after, {
        products: before.products + 1,
        transactions: before.transactions,
        items: before.items,
        movements: before.movements,
        idempotency: before.idempotency + 1,
    });
});

// ---------- Ubah produk ----------

test('ubah produk: memperbarui isian; satuan & stok ditolak 422', async () => {
    const current = await (await api(`/products/${basreng.id}`)).json();
    const res = await api(`/products/${basreng.id}`, {
        method: 'PATCH', body: { name: 'Basreng Pedas', normal_sale_price: '15000', description: null },
    });
    assert.equal(res.status, 200);
    const updated = await res.json();
    assert.equal(updated.name, 'Basreng Pedas');
    assert.equal(updated.normal_sale_price, '15000');
    assert.equal(updated.description, null);
    assert.equal(updated.stock, current.stock);
    assert.ok(Date.parse(updated.updated_at) >= Date.parse(current.updated_at));

    for (const [body, path] of [
        [{ unit: 'pak' }, '/unit'],
        [{ stock: 5 }, '/stock'],
    ]) {
        const problem = await expectProblem(
            await api(`/products/${basreng.id}`, { method: 'PATCH', body }), 422, 'VALIDATION_ERROR');
        assert.ok(problem.errors.some((e) => e.path === path), `errors harus memuat ${path}`);
    }

    // Body kosong juga ditolak (tidak ada yang diubah).
    await expectProblem(await api(`/products/${basreng.id}`, { method: 'PATCH', body: {} }),
        422, 'VALIDATION_ERROR');
    // Nama hasil edit juga dicek kembar.
    await expectProblem(
        await api(`/products/${kerupuk.id}`, { method: 'PATCH', body: { name: ' BASRENG PEDAS ' } }),
        409, 'DUPLICATE_NAME');
    await expectProblem(await api(`/products/${randomUUID()}`, { method: 'PATCH', body: { name: 'X' } }),
        404, 'NOT_FOUND');
    await expectProblem(await api('/products/bukan-uuid', { method: 'PATCH', body: { name: 'X' } }),
        422, 'VALIDATION_ERROR');
});

// ---------- Foto ----------

const uploadPhoto = (buffer, filename = 'foto.png', type = 'image/png') => {
    const form = new FormData();
    form.append('file', new Blob([buffer], { type }), filename);
    return fetch(`${base}/products/photo-uploads`, {
        method: 'POST', headers: { cookie }, body: form,
    });
};

test('unggah foto: tanpa berkas, isi bukan gambar, dan lebih dari 5 MB ditolak 422', async () => {
    const empty = await fetch(`${base}/products/photo-uploads`, {
        method: 'POST', headers: { cookie }, body: new FormData(),
    });
    const p1 = await expectProblem(empty, 422, 'VALIDATION_ERROR');
    assert.equal(p1.errors[0].path, '/file');

    const p2 = await expectProblem(await uploadPhoto(Buffer.from('bukan gambar'), 'foto.png'),
        422, 'VALIDATION_ERROR');
    assert.equal(p2.errors[0].path, '/file');
    assert.match(p2.detail, /JPEG, PNG, atau WebP/);

    const p3 = await expectProblem(await uploadPhoto(Buffer.alloc(MAX_PHOTO_BYTES + 1), 'besar.png'),
        422, 'VALIDATION_ERROR');
    assert.equal(p3.errors[0].path, '/file');
    assert.match(p3.errors[0].message, /5 MB/);

    await expectProblem(await fetch(`${base}/products/photo-uploads`, {
        method: 'POST', body: new FormData(),
    }), 401, 'AUTH_REQUIRED');
});

let uploadId;

test('unggah foto: 201, dipasang ke produk, disajikan publik, tidak bisa dipakai dua kali', async () => {
    const res = await uploadPhoto(PNG);
    assert.equal(res.status, 201);
    const body = await res.json();
    uploadId = body.upload_id;
    assert.match(uploadId, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    assert.ok(Math.abs(Date.parse(body.expires_at) - (Date.now() + UPLOAD_TTL_MS)) < 5000);

    const file = `${uploadsRoot}/products/${uploadId}.png`;
    const meta = `${uploadsRoot}/meta/${uploadId}.json`;
    await access(file);
    await access(meta);

    const patched = await api(`/products/${kerupuk.id}`, {
        method: 'PATCH', body: { photo_upload_id: uploadId },
    });
    assert.equal(patched.status, 200);
    const product = await patched.json();
    assert.equal(product.photo_url, `/api/v1/uploads/products/${uploadId}.png`);

    // Metadata unggahan dihapus setelah dipakai: tidak bisa dipakai produk lain.
    await assert.rejects(access(meta));
    await expectProblem(
        await api(`/products/${basreng.id}`, { method: 'PATCH', body: { photo_upload_id: uploadId } }),
        422, 'VALIDATION_ERROR').then((problem) => assert.equal(problem.errors[0].path, '/photo_upload_id'));

    // Foto publik: tanpa sesi, hanya berkas yang dipakai produk aktif.
    const photo = await fetch(`${base}/uploads/products/${uploadId}.png`);
    assert.equal(photo.status, 200);
    assert.equal(photo.headers.get('content-type'), 'image/png');
    assert.equal(photo.headers.get('cache-control'), 'public, max-age=86400');
    assert.equal(photo.headers.get('x-content-type-options'), 'nosniff');
    assert.deepEqual(Buffer.from(await photo.arrayBuffer()), PNG);

    // Nama berkas aneh / percobaan keluar folder selalu 404.
    for (const name of ['bukanfoto.png', '..%2F..%2Fpackage.json', `${uploadId}.exe`]) {
        await expectProblem(await fetch(`${base}/uploads/products/${name}`), 404, 'NOT_FOUND');
    }

    // Lepas foto: URL lama tidak lagi dilayani.
    const cleared = await api(`/products/${kerupuk.id}`, { method: 'PATCH', body: { photo_upload_id: null } });
    assert.equal(cleared.status, 200);
    assert.equal((await cleared.json()).photo_url, null);
    await expectProblem(await fetch(`${base}/uploads/products/${uploadId}.png`), 404, 'NOT_FOUND');
});

// ---------- Mutasi stok ----------

test('mutasi stok per produk: urut terbaru dulu, 404 bila produk tidak ada', async () => {
    const res = await api(`/products/${basreng.id}/stock-movements`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.page, 1);
    assert.equal(body.page_size, 20);
    assert.equal(body.total, 1);
    assert.equal(body.data.length, 1);
    const [row] = body.data;
    assert.match(row.sequence, /^\d+$/);
    assert.equal(row.transaction_number, 'BM-001');
    assert.equal(row.direction, 'in');
    assert.equal(row.quantity, 50);
    assert.equal(row.stock_before, 0);
    assert.equal(row.stock_after, 50);
    assert.equal(row.correction_id, null);
    assert.match(row.created_at, /^\d{4}-\d{2}-\d{2}T/);

    await expectProblem(await api(`/products/${randomUUID()}/stock-movements`), 404, 'NOT_FOUND');
    await expectProblem(await api('/products/bukan-uuid/stock-movements'), 422, 'VALIDATION_ERROR');
    await expectProblem(await api(`/products/${basreng.id}/stock-movements?page_size=101`),
        422, 'VALIDATION_ERROR');
});