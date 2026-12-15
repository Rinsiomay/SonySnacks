// Cookie sesi (SameSite) dan CORS yang bisa diatur untuk frontend lintas origin (H-05).
// Bawaan tidak berubah: SameSite=Lax dan tanpa header CORS. ALLOWED_ORIGINS dibaca saat impor,
// jadi tes memakai entri pertama daftar yang aktif.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { ALLOWED_ORIGINS } from '../src/middlewares/auth.js';
import { sessionCookie, clearedSessionCookie } from '../src/utils/session.js';

const KEYS = ['SESSION_COOKIE_SAMESITE', 'SESSION_COOKIE_SECURE', 'CORS_ALLOW_CREDENTIALS', 'NODE_ENV'];
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
const servers = [];
const LISTED = ALLOWED_ORIGINS[0];
function restore() {
    for (const k of KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
}
after(async () => { restore(); for (const s of servers) await new Promise((r) => s.close(r)); });

async function start() {
    const server = createApp({ prisma: {} }).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    servers.push(server);
    return `http://127.0.0.1:${server.address().port}`;
}

test('cookie: bawaan SameSite=Lax tanpa Secure di luar produksi', () => {
    restore();
    delete process.env.SESSION_COOKIE_SAMESITE; delete process.env.SESSION_COOKIE_SECURE; process.env.NODE_ENV = 'test';
    assert.match(sessionCookie('t'), /SameSite=Lax/);
    assert.doesNotMatch(sessionCookie('t'), /Secure/);
    assert.match(clearedSessionCookie(), /SameSite=Lax/);
});

test('cookie: nilai tidak dikenal kembali ke Lax; strict dipatuhi', () => {
    process.env.NODE_ENV = 'test';
    process.env.SESSION_COOKIE_SAMESITE = 'sembarang';
    assert.match(sessionCookie('t'), /SameSite=Lax/);
    process.env.SESSION_COOKIE_SAMESITE = 'strict';
    assert.match(sessionCookie('t'), /SameSite=Strict/);
});

test('cookie: none memaksa Secure, juga pada cookie penghapus', () => {
    process.env.NODE_ENV = 'test';
    process.env.SESSION_COOKIE_SAMESITE = 'none';
    for (const c of [sessionCookie('t'), clearedSessionCookie()]) {
        assert.match(c, /SameSite=None/);
        assert.match(c, /Secure/);
        assert.match(c, /HttpOnly/);
    }
});

test('CORS mati (bawaan): tidak ada header Access-Control-*', async () => {
    delete process.env.CORS_ALLOW_CREDENTIALS;
    const origin = await start();
    const res = await fetch(`${origin}/healthz`, { headers: { origin: LISTED } });
    assert.equal(res.headers.get('access-control-allow-origin'), null);
    const pre = await fetch(`${origin}/api/v1/auth/login`, { method: 'OPTIONS', headers: { origin: LISTED } });
    assert.equal(pre.headers.get('access-control-allow-origin'), null);
});

test('CORS hidup: origin terdaftar diizinkan dengan kredensial, origin lain tidak', async () => {
    process.env.CORS_ALLOW_CREDENTIALS = 'true';
    const origin = await start();
    const ok = await fetch(`${origin}/healthz`, { headers: { origin: LISTED } });
    assert.equal(ok.headers.get('access-control-allow-origin'), LISTED);
    assert.equal(ok.headers.get('access-control-allow-credentials'), 'true');
    assert.match(ok.headers.get('vary') || '', /Origin/);
    const bad = await fetch(`${origin}/healthz`, { headers: { origin: 'https://jahat.example' } });
    assert.equal(bad.headers.get('access-control-allow-origin'), null);
    assert.equal(bad.headers.get('access-control-allow-credentials'), null);
    const none = await fetch(`${origin}/healthz`);
    assert.equal(none.headers.get('access-control-allow-origin'), null);
});

test('CORS hidup: preflight 204 untuk origin terdaftar, tanpa header untuk lainnya', async () => {
    process.env.CORS_ALLOW_CREDENTIALS = 'true';
    const origin = await start();
    const pre = await fetch(`${origin}/api/v1/auth/login`, {
        method: 'OPTIONS',
        headers: { origin: LISTED, 'access-control-request-method': 'POST' },
    });
    assert.equal(pre.status, 204);
    assert.equal(pre.headers.get('access-control-allow-origin'), LISTED);
    assert.match(pre.headers.get('access-control-allow-headers') || '', /Content-Type/);
    assert.match(pre.headers.get('access-control-allow-headers') || '', /Idempotency-Key/);
    assert.match(pre.headers.get('access-control-allow-methods') || '', /POST/);
    const bad = await fetch(`${origin}/api/v1/auth/login`, { method: 'OPTIONS', headers: { origin: 'https://jahat.example' } });
    assert.equal(bad.headers.get('access-control-allow-origin'), null);
});
