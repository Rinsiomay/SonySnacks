// Membuktikan mitra dan harga acuan FS-05 (kontrak §4): daftar & filter mitra,
// tambah & ubah mitra dengan kode MTR-#### dan keunikan nama ternormalisasi,
// serta baca & simpan batch harga acuan per mitra.
// PERHATIAN: tes ini menjalankan seed, yang mengosongkan semua tabel di database .env.
import 'dotenv/config';
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { createPrisma } from '../src/db.js';
import { connect } from './helpers/db.js';

let server, base, prisma, client, cookie, tokoDummy, salesDummy, basreng, kerupuk, makaroni;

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

    const partnerRows = (await client.query(
        `SELECT id, code, name, type FROM partners ORDER BY code ASC`,
    )).rows;
    tokoDummy = partnerRows.find((p) => p.code === 'MTR-0001');
    salesDummy = partnerRows.find((p) => p.code === 'MTR-0002');
    assert.ok(tokoDummy && salesDummy);

    const productRows = (await client.query(
        `SELECT id, name, unit FROM products WHERE name IN ('Basreng', 'Kerupuk', 'Makaroni Pedas')`,
    )).rows;
    basreng = productRows.find((p) => p.name === 'Basreng');
    kerupuk = productRows.find((p) => p.name === 'Kerupuk');
    makaroni = productRows.find((p) => p.name === 'Makaroni Pedas');
    assert.ok(basreng && kerupuk && makaroni);
});

after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await prisma.$disconnect();
    await client.end();
});

function api(path, { method = 'GET', body, withCookie = true, headers = {} } = {}) {
    const h = { ...(withCookie ? { cookie } : {}), ...headers };
    let payload;
    if (body !== undefined) {
        h['content-type'] = 'application/json';
        payload = JSON.stringify(body);
    }
    return fetch(`${base}${path}`, { method, headers: h, body: payload });
}

async function expectProblem(res, status, code) {
    assert.equal(res.status, status);
    assert.match(res.headers.get('content-type') || '', /application\/problem\+json/);
    const body = await res.json();
    assert.equal(body.code, code);
    return body;
}

test('semua endpoint mitra dan harga acuan wajib sesi; Origin asing ditolak', async () => {
    const fakeId = randomUUID();
    const unauth = [
        ['GET', '/partners'],
        ['POST', '/partners'],
        ['GET', `/partners/${fakeId}`],
        ['PATCH', `/partners/${fakeId}`],
        ['GET', `/partners/${fakeId}/price-references`],
        ['PATCH', `/partners/${fakeId}/price-references`],
    ];
    for (const [method, path] of unauth) {
        const res = await api(path, { method, withCookie: false });
        await expectProblem(res, 401, 'AUTH_REQUIRED');
    }

    const mutations = [
        ['POST', '/partners', { name: 'Toko Baru', type: 'toko' }],
        ['PATCH', `/partners/${tokoDummy.id}`, { name: 'Ubah' }],
        ['PATCH', `/partners/${tokoDummy.id}/price-references`, {
            items: [{ product_id: basreng.id, sale_price: '14000' }],
        }],
    ];
    for (const [method, path, body] of mutations) {
        const res = await api(path, { method, body, headers: { origin: 'https://evil.example' } });
        await expectProblem(res, 403, 'FORBIDDEN');
    }
});

test('daftar mitra: urut nama, filter q & type, paginasi, nonaktif disembunyikan', async () => {
    await client.query(
        `INSERT INTO partners (code, name, type, active)
         VALUES ('MTR-9001', 'Mitra Nonaktif', 'toko', false)`,
    );

    const listRes = await api('/partners');
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    assert.equal(listBody.total, 2);
    assert.deepEqual(listBody.data.map((p) => p.code), ['MTR-0002', 'MTR-0001']);

    const filteredRes = await api('/partners?q=toko&type=toko');
    assert.equal(filteredRes.status, 200);
    const filteredBody = await filteredRes.json();
    assert.equal(filteredBody.total, 1);
    assert.equal(filteredBody.data[0].id, tokoDummy.id);

    const pagedRes = await api('/partners?page=2&page_size=1');
    assert.equal(pagedRes.status, 200);
    const pagedBody = await pagedRes.json();
    assert.equal(pagedBody.page, 2);
    assert.equal(pagedBody.page_size, 1);
    assert.equal(pagedBody.total, 2);
    assert.equal(pagedBody.data.length, 1);

    const invalidRes = await api('/partners?type=agen');
    await expectProblem(invalidRes, 422, 'VALIDATION_ERROR');
    await client.query(`DELETE FROM partners WHERE code = 'MTR-9001'`);
});

test('tambah & ubah mitra: kode berurutan, normalisasi kosong -> null, tolak duplikat', async () => {
    const createRes = await api('/partners', {
        method: 'POST',
        body: {
            name: '  Toko Barokah  ',
            type: 'toko',
            contact: '   ',
            terms_note: '  Tempo 7 hari  ',
        },
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    assert.equal(created.code, 'MTR-0003');
    assert.equal(created.name, 'Toko Barokah');
    assert.equal(created.type, 'toko');
    assert.equal(created.contact, null);
    assert.equal(created.terms_note, 'Tempo 7 hari');
    assert.equal(created.active, true);

    const dupRes = await api('/partners', {
        method: 'POST',
        body: { name: '  toko barokah ', type: 'sales' },
    });
    const dupBody = await expectProblem(dupRes, 409, 'DUPLICATE_NAME');
    assert.equal(dupBody.errors?.[0]?.path, '/name');

    const detailRes = await api(`/partners/${created.id}`);
    assert.equal(detailRes.status, 200);
    assert.equal((await detailRes.json()).code, 'MTR-0003');

    const patchRes = await api(`/partners/${created.id}`, {
        method: 'PATCH',
        body: { contact: '08123456789', terms_note: '' },
    });
    assert.equal(patchRes.status, 200);
    const updated = await patchRes.json();
    assert.equal(updated.name, 'Toko Barokah');
    assert.equal(updated.contact, '08123456789');
    assert.equal(updated.terms_note, null);

    const patchDupRes = await api(`/partners/${created.id}`, {
        method: 'PATCH',
        body: { name: 'mitra dummy toko 01' },
    });
    await expectProblem(patchDupRes, 409, 'DUPLICATE_NAME');

    const emptyPatchRes = await api(`/partners/${created.id}`, {
        method: 'PATCH',
        body: {},
    });
    await expectProblem(emptyPatchRes, 422, 'VALIDATION_ERROR');

    const notFoundRes = await api(`/partners/${randomUUID()}`);
    await expectProblem(notFoundRes, 404, 'NOT_FOUND');

    const invalidIdRes = await api('/partners/bukan-uuid');
    await expectProblem(invalidIdRes, 422, 'VALIDATION_ERROR');
});

test('harga acuan mitra: baca daftar, filter product_id, dan simpan batch atomik', async () => {
    const listRes = await api(`/partners/${tokoDummy.id}/price-references`);
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    assert.equal(listBody.total, 2);
    assert.deepEqual(
        listBody.data.map((r) => [r.name, r.sale_price]),
        [['Basreng', '14000'], ['Kerupuk', '10000']],
    );

    const singleRes = await api(`/partners/${tokoDummy.id}/price-references?product_id=${basreng.id}`);
    assert.equal(singleRes.status, 200);
    const singleBody = await singleRes.json();
    assert.equal(singleBody.total, 1);
    assert.equal(singleBody.data[0].product_id, basreng.id);
    assert.equal(singleBody.data[0].sale_price, '14000');

    // Simpan batch: ubah Basreng dan tambah Makaroni Pedas, Kerupuk tetap berlaku.
    const batchRes = await api(`/partners/${tokoDummy.id}/price-references`, {
        method: 'PATCH',
        body: {
            items: [
                { product_id: basreng.id, sale_price: '14500' },
                { product_id: makaroni.id, sale_price: '11.000' },
            ],
        },
    });
    assert.equal(batchRes.status, 200);
    const batchBody = await batchRes.json();
    assert.equal(batchBody.items.length, 2);
    assert.equal(batchBody.items[0].product_id, basreng.id);
    assert.equal(batchBody.items[0].sale_price, '14500');
    assert.equal(batchBody.items[1].product_id, makaroni.id);
    assert.equal(batchBody.items[1].sale_price, '11000');

    const afterRes = await api(`/partners/${tokoDummy.id}/price-references`);
    const afterBody = await afterRes.json();
    assert.equal(afterBody.total, 3);
    assert.deepEqual(
        afterBody.data.map((r) => [r.name, r.sale_price]),
        [['Basreng', '14500'], ['Kerupuk', '10000'], ['Makaroni Pedas', '11000']],
    );

    // Duplikat product_id dalam satu batch ditolak tanpa mengubah database.
    const dupBatchRes = await api(`/partners/${tokoDummy.id}/price-references`, {
        method: 'PATCH',
        body: {
            items: [
                { product_id: basreng.id, sale_price: '13000' },
                { product_id: basreng.id, sale_price: '13500' },
            ],
        },
    });
    const dupBatchBody = await expectProblem(dupBatchRes, 422, 'VALIDATION_ERROR');
    assert.ok(dupBatchBody.errors.some((e) => e.path === '/items/1/product_id'));

    // Produk tidak dikenal ditolak 422.
    const unknownProductRes = await api(`/partners/${tokoDummy.id}/price-references`, {
        method: 'PATCH',
        body: {
            items: [{ product_id: randomUUID(), sale_price: '12000' }],
        },
    });
    const unknownProductBody = await expectProblem(unknownProductRes, 422, 'VALIDATION_ERROR');
    assert.equal(unknownProductBody.errors?.[0]?.path, '/items/0/product_id');

    // Harga Basreng tetap 14500 setelah dua batch gagal di atas.
    const checkRes = await api(`/partners/${tokoDummy.id}/price-references?product_id=${basreng.id}`);
    assert.equal((await checkRes.json()).data[0].sale_price, '14500');

    // Mitra tidak ada -> 404.
    const missingPartnerRes = await api(`/partners/${randomUUID()}/price-references`);
    await expectProblem(missingPartnerRes, 404, 'NOT_FOUND');
});