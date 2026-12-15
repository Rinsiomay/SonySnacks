// Membuktikan dokumentasi API (Swagger/OpenAPI) tidak terbuka publik di produksi (H-05).
import 'dotenv/config';
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createApp, resolveDocsMode } from '../src/app.js';
import { createPrisma } from '../src/db.js';

let prisma;
const servers = [];
const saved = { NODE_ENV: process.env.NODE_ENV, API_DOCS: process.env.API_DOCS };

before(() => {
    const seed = spawnSync(process.execPath, ['prisma/seed.js'], { encoding: 'utf8' });
    assert.equal(seed.status, 0, `seed gagal: ${seed.stderr}`);
    prisma = createPrisma();
});
after(async () => {
    for (const s of servers) await new Promise((resolve) => s.close(resolve));
    await prisma.$disconnect();
    for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
});

// Mode dibaca saat createApp, jadi env diatur dulu lalu app dibuat.
async function startWith({ nodeEnv, apiDocs }) {
    if (nodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = nodeEnv;
    if (apiDocs === undefined) delete process.env.API_DOCS; else process.env.API_DOCS = apiDocs;
    const server = createApp({ prisma }).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    servers.push(server);
    return `http://127.0.0.1:${server.address().port}`;
}
async function loginCookie(origin) {
    const res = await fetch(`${origin}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: 'admin', password: process.env.SEED_ADMIN_PASSWORD }),
    });
    assert.equal(res.status, 200);
    return (res.headers.get('set-cookie') || '').split(';')[0];
}

test('resolveDocsMode: kosong = admin di produksi, open di luar produksi', () => {
    assert.equal(resolveDocsMode(undefined, 'production'), 'admin');
    assert.equal(resolveDocsMode('', 'production'), 'admin');
    assert.equal(resolveDocsMode('bebas', 'production'), 'admin');
    assert.equal(resolveDocsMode(undefined, 'test'), 'open');
    assert.equal(resolveDocsMode('off', 'production'), 'off');
    assert.equal(resolveDocsMode('OPEN', 'production'), 'open');
});

test('produksi: /docs dan /openapi.json ditolak 401 tanpa sesi, terbuka dengan sesi admin', async () => {
    const origin = await startWith({ nodeEnv: 'production', apiDocs: undefined });
    for (const path of ['/api/v1/docs/', '/api/v1/docs', '/api/v1/openapi.json']) {
        const res = await fetch(`${origin}${path}`, { redirect: 'manual' });
        assert.equal(res.status, 401, path);
        assert.equal((await res.json()).code, 'AUTH_REQUIRED');
    }
    const forged = await fetch(`${origin}/api/v1/openapi.json`, { headers: { cookie: 'sonysnacks_session=palsu' } });
    assert.equal(forged.status, 401);

    const cookie = await loginCookie(origin);
    const spec = await fetch(`${origin}/api/v1/openapi.json`, { headers: { cookie } });
    assert.equal(spec.status, 200);
    assert.ok((await spec.json()).paths);
    const ui = await fetch(`${origin}/api/v1/docs/`, { headers: { cookie } });
    assert.equal(ui.status, 200);
    assert.match(ui.headers.get('content-type') || '', /html/);
});

test('produksi: sesi non-admin ditolak 403 di /docs dan /openapi.json', async () => {
    // Kolom role dibatasi CHECK hanya 'admin', jadi sesi non-admin disimulasikan lewat Prisma tiruan.
    const fake = {
        authSession: {
            findUnique: async () => ({
                id: 'sesi-uji', revokedAt: null, expiresAt: new Date(Date.now() + 60_000),
                user: { id: 'u1', username: 'tamu', name: 'Tamu', role: 'viewer' },
            }),
        },
    };
    process.env.NODE_ENV = 'production';
    delete process.env.API_DOCS;
    const server = createApp({ prisma: fake }).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    servers.push(server);
    const origin = `http://127.0.0.1:${server.address().port}`;
    for (const path of ['/api/v1/docs/', '/api/v1/openapi.json']) {
        const res = await fetch(`${origin}${path}`, { headers: { cookie: 'sonysnacks_session=apa-saja' } });
        assert.equal(res.status, 403, path);
        assert.equal((await res.json()).code, 'FORBIDDEN');
    }
});
test('API_DOCS=off di produksi: tidak dipasang (404)', async () => {
    const origin = await startWith({ nodeEnv: 'production', apiDocs: 'off' });
    assert.equal((await fetch(`${origin}/api/v1/docs/`)).status, 404);
    assert.equal((await fetch(`${origin}/api/v1/openapi.json`)).status, 404);
});

test('di luar produksi tanpa API_DOCS: tetap terbuka', async () => {
    const origin = await startWith({ nodeEnv: 'test', apiDocs: undefined });
    assert.equal((await fetch(`${origin}/api/v1/openapi.json`)).status, 200);
    assert.equal((await fetch(`${origin}/api/v1/docs/`)).status, 200);
});
