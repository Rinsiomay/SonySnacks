// Membuktikan kelola pilihan produk FS-10 (kontrak §3 "Kelola pilihan produk", PRD FR-19):
// daftar dengan product_count, tambah, ubah nama, hapus, duplikat ternormalisasi,
// OPTION_IN_USE, tersimpan setelah login ulang, dan wajib sesi.
// PERHATIAN: tes ini menjalankan seed, yang mengosongkan semua tabel di database .env.
import 'dotenv/config';
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createApp } from '../src/app.js';
import { createPrisma } from '../src/db.js';
import { connect } from './helpers/db.js';

let server, base, prisma, client, cookie;
before(async () => {
    const seed = spawnSync(process.execPath, ['prisma/seed.js'], { encoding: 'utf8' });
    assert.equal(seed.status, 0, `seed gagal: ${seed.stderr}`);
    prisma = createPrisma();
    server = createApp({ prisma }).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}/api/v1`;
    client = await connect();
    cookie = await login();
});
after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await prisma.$disconnect();
    await client.end();
});

async function login() {
    const res = await fetch(`${base}/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: 'admin', password: process.env.SEED_ADMIN_PASSWORD }),
    });
    assert.equal(res.status, 200);
    return (res.headers.get('set-cookie') || '').split(';')[0];
}

function call(method, path, body, headers = {}) {
    return fetch(`${base}${path}`, {
        method,
        headers: { cookie, ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
}

async function expectProblem(res, status, code) {
    assert.equal(res.status, status);
    assert.match(res.headers.get('content-type') || '', /application\/problem\+json/);
    const body = await res.json();
    assert.equal(body.code, code);
    return body;
}

const names = async (path) => (await (await call('GET', path)).json()).data.map((o) => o.name);

test('semua endpoint pilihan produk wajib sesi', async () => {
    for (const path of ['/product-categories', '/product-units']) {
        for (const [method, url, body] of [
            ['GET', path], ['POST', path, { name: 'X' }],
            ['PATCH', `${path}/X`, { name: 'Y' }], ['DELETE', `${path}/X`],
        ]) {
            const res = await fetch(`${base}${url}`, {
                method,
                headers: body ? { 'content-type': 'application/json' } : {},
                body: body ? JSON.stringify(body) : undefined,
            });
            await expectProblem(res, 401, 'AUTH_REQUIRED');
        }
    }
});

test('daftar seed berisi nama dan jumlah produk pemakai, urut nama', async () => {
    const categories = await call('GET', '/product-categories');
    assert.equal(categories.status, 200);
    assert.equal(categories.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await categories.json(), {
        data: [
            { name: 'Kacang', product_count: 1 },
            { name: 'Keripik', product_count: 2 },
            { name: 'Kerupuk', product_count: 1 },
            { name: 'Makaroni', product_count: 1 },
        ],
        page: 1,
        page_size: 20,
        total: 4,
    });
    const units = await (await call('GET', '/product-units')).json();
    assert.deepEqual(units.data, [
        { name: 'bal', product_count: 2 },
        { name: 'pak', product_count: 2 },
        { name: 'toples', product_count: 1 },
    ]);
});

test('tambah pilihan: 201, duplikat ternormalisasi 409, nama tidak valid 422', async () => {
    const created = await call('POST', '/product-categories', { name: '  Biskuit ' });
    assert.equal(created.status, 201);
    assert.deepEqual(await created.json(), { name: 'Biskuit' });
    const dup = await expectProblem(await call('POST', '/product-categories', { name: '  biskuit ' }), 409, 'DUPLICATE_NAME');
    assert.equal(dup.errors[0].path, '/name');
    await expectProblem(await call('POST', '/product-categories', { name: '' }), 422, 'VALIDATION_ERROR');
    await expectProblem(await call('POST', '/product-categories', { name: 'x'.repeat(51) }), 422, 'VALIDATION_ERROR');

    const unit = await call('POST', '/product-units', { name: 'dus' });
    assert.equal(unit.status, 201);
    assert.deepEqual(await unit.json(), { name: 'dus' });
    await expectProblem(await call('POST', '/product-units', { name: ' DUS ' }), 409, 'DUPLICATE_NAME');
    await expectProblem(await call('POST', '/product-units', { name: 'x'.repeat(11) }), 422, 'VALIDATION_ERROR');
});

test('pilihan baru tetap ada setelah logout dan login ulang', async () => {
    const out = await call('POST', '/auth/logout');
    assert.equal(out.status, 204);
    cookie = await login();
    assert.ok((await names('/product-categories')).includes('Biskuit'));
    assert.ok((await names('/product-units')).includes('dus'));
});

test('ubah nama pilihan bebas 200; duplikat 409; pilihan terpakai 409 OPTION_IN_USE', async () => {
    const renamed = await call('PATCH', '/product-categories/Biskuit', { name: 'Biskuit Kering' });
    assert.equal(renamed.status, 200);
    assert.deepEqual(await renamed.json(), { name: 'Biskuit Kering' });
    await expectProblem(await call('PATCH', '/product-categories/Biskuit%20Kering', { name: 'keripik' }),
        409, 'DUPLICATE_NAME');

    for (const [path, name] of [['/product-categories', 'Keripik'], ['/product-units', 'bal']]) {
        const patch = await expectProblem(await call('PATCH', `${path}/${name}`, { name: 'Baru' }), 409, 'OPTION_IN_USE');
        assert.equal(patch.errors[0].product_count, 2);
        await expectProblem(await call('DELETE', `${path}/${name}`), 409, 'OPTION_IN_USE');
        assert.ok((await names(path)).includes(name), `${name} harus tetap ada`);
    }
});

test('hapus pilihan bebas 204; pilihan tidak ada 404', async () => {
    const del = await call('DELETE', '/product-categories/Biskuit%20Kering');
    assert.equal(del.status, 204);
    const { rows } = await client.query(`SELECT 1 FROM product_categories WHERE name = 'Biskuit Kering'`);
    assert.equal(rows.length, 0);
    assert.equal((await call('DELETE', '/product-units/dus')).status, 204);

    await expectProblem(await call('PATCH', '/product-categories/Tidak%20Ada', { name: 'Apa Saja' }), 404, 'NOT_FOUND');
    await expectProblem(await call('DELETE', '/product-categories/Tidak%20Ada'), 404, 'NOT_FOUND');
});

test('pilihan yang tidak lagi dipakai produk bisa diubah lalu dihapus', async () => {
    await client.query(`UPDATE products SET category = 'Keripik' WHERE name = 'Kacang Atom'`);
    const renamed = await call('PATCH', '/product-categories/Kacang', { name: 'Kacang Goreng' });
    assert.equal(renamed.status, 200);
    assert.equal((await call('DELETE', '/product-categories/Kacang%20Goreng')).status, 204);
});

test('Origin asing ditolak untuk perubahan pilihan', async () => {
    await expectProblem(await call('POST', '/product-units', { name: 'kg' }, { origin: 'https://jahat.example' }),
        403, 'FORBIDDEN');
});
