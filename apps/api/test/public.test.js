// Membuktikan katalog publik jadi ujung ke ujung: daftar dari database, tanpa harga/stok,
// dan detail produk benar-benar bisa dibuka (regresi bug route Express 5).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createApp } from '../src/app.js';
import { createPrisma } from '../src/db.js';
import { connect } from './helpers/db.js';

let server, base, prisma, client;
before(async () => {
    const seed = spawnSync(process.execPath, ['prisma/seed.js'], { encoding: 'utf8' });
    assert.equal(seed.status, 0, `seed gagal: ${seed.stderr}`);
    prisma = createPrisma();
    server = createApp({ prisma }).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}/api/v1`;
    client = await connect();
});
after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await prisma.$disconnect();
    await client.end();
});

test('daftar publik berisi PublicProduct tanpa harga dan stok', async () => {
    const res = await fetch(`${base}/public/products`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.deepEqual(Object.keys(body).sort(), ['data', 'page', 'page_size', 'total']);
    assert.equal(body.page, 1);
    assert.equal(body.page_size, 20);
    assert.ok(body.data.length > 0);
    for (const product of body.data) {
        assert.deepEqual(Object.keys(product).sort(), ['description', 'id', 'name', 'photo_url']);
    }
});

test('detail produk aktif ditemukan lewat route :id', async () => {
    const { rows } = await client.query('SELECT id FROM products WHERE active = true ORDER BY name LIMIT 1');
    assert.equal(rows.length, 1);
    const res = await fetch(`${base}/public/products/${rows[0].id}`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.id, rows[0].id);
    assert.deepEqual(Object.keys(body).sort(), ['description', 'id', 'name', 'photo_url']);
});

test('UUID tidak ditemukan menghasilkan 404 problem+json', async () => {
    const res = await fetch(`${base}/public/products/11111111-1111-1111-1111-111111111111`);
    assert.equal(res.status, 404);
    assert.match(res.headers.get('content-type'), /application\/problem\+json/);
    assert.equal((await res.json()).code, 'NOT_FOUND');
});

test('id bukan UUID dan page_size di luar batas ditolak 422', async () => {
    const badId = await fetch(`${base}/public/products/abc`);
    assert.equal(badId.status, 422);
    assert.equal((await badId.json()).code, 'VALIDATION_ERROR');

    const badPage = await fetch(`${base}/public/products?page_size=999`);
    assert.equal(badPage.status, 422);
    assert.equal((await badPage.json()).code, 'VALIDATION_ERROR');
});

const PROFILE_ENV = {
    PUBLIC_BUSINESS_NAME: 'Sony Snack (data uji)',
    PUBLIC_BUSINESS_ADDRESS: 'Alamat uji, belum resmi (Q-07)',
    PUBLIC_BUSINESS_MAPS_URL: 'https://maps.google.com/?q=uji',
    PUBLIC_CONTACT_NAME: 'Kontak uji',
    PUBLIC_WHATSAPP_NUMBER: '+62 812-0000-0000',
};
async function withEnv(values, fn) {
    const saved = Object.fromEntries(Object.keys(values).map((k) => [k, process.env[k]]));
    Object.assign(process.env, values);
    try {
        return await fn();
    } finally {
        for (const [k, v] of Object.entries(saved)) {
            if (v === undefined) delete process.env[k];
            else process.env[k] = v;
        }
    }
}

test('GET /public/business-profile tanpa sesi: lima field kontrak §2 dari konfigurasi, nomor hanya digit', async () => {
    await withEnv(PROFILE_ENV, async () => {
        const res = await fetch(`${base}/public/business-profile`);
        assert.equal(res.status, 200);
        assert.deepEqual(await res.json(), {
            name: 'Sony Snack (data uji)',
            address: 'Alamat uji, belum resmi (Q-07)',
            maps_url: 'https://maps.google.com/?q=uji',
            contact_name: 'Kontak uji',
            whatsapp_number: '6281200000000',
        });
    });
});

test('GET /public/business-profile: konfigurasi kosong atau tidak sah -> 404 NOT_FOUND, bukan kontak setengah jadi', async () => {
    const cases = [
        { PUBLIC_BUSINESS_NAME: '' },
        { PUBLIC_WHATSAPP_NUMBER: '0812' },
        { PUBLIC_BUSINESS_MAPS_URL: 'http://maps.google.com/?q=uji' },
    ];
    for (const override of cases) {
        await withEnv({ ...PROFILE_ENV, ...override }, async () => {
            const res = await fetch(`${base}/public/business-profile`);
            assert.equal(res.status, 404, JSON.stringify(override));
            assert.equal((await res.json()).code, 'NOT_FOUND');
        });
    }
});
