// TRUST_PROXY (H-05): kunci pembatas login memakai IP klien dari X-Forwarded-For hanya bila diaktifkan.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp, resolveTrustProxy } from '../src/app.js';
const saved = process.env.TRUST_PROXY;
const servers = [];
after(async () => {
    if (saved === undefined) delete process.env.TRUST_PROXY; else process.env.TRUST_PROXY = saved;
    for (const s of servers) await new Promise((r) => s.close(r));
});
async function start(trustProxy) {
    if (trustProxy === undefined) delete process.env.TRUST_PROXY; else process.env.TRUST_PROXY = trustProxy;
    const prisma = { user: { findUnique: async () => null } };
    const server = createApp({ prisma }).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    servers.push(server);
    return `http://127.0.0.1:${server.address().port}/api/v1/auth/login`;
}
const attempt = (url, username, xff) => fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': xff },
    body: JSON.stringify({ username, password: 'salah-salah' }),
});
async function fail5(url, username, xff) {
    for (let i = 0; i < 5; i += 1) assert.equal((await attempt(url, username, xff)).status, 401);
}
test('resolveTrustProxy: hanya angka positif yang mengaktifkan', () => {
    assert.equal(resolveTrustProxy(undefined), false);
    assert.equal(resolveTrustProxy(''), false);
    assert.equal(resolveTrustProxy('false'), false);
    assert.equal(resolveTrustProxy('0'), false);
    assert.equal(resolveTrustProxy('1'), 1);
});
test('TRUST_PROXY mati: X-Forwarded-For diabaikan, alamat langsung jadi kunci', async () => {
    const url = await start(undefined);
    await fail5(url, 'tp-mati', '203.0.113.1');
    // IP klien lain di header tidak melepas batas karena kuncinya alamat langsung.
    assert.equal((await attempt(url, 'tp-mati', '203.0.113.2')).status, 429);
});
test('TRUST_PROXY=1: kunci memakai IP klien dari X-Forwarded-For', async () => {
    const url = await start('1');
    await fail5(url, 'tp-hidup', '203.0.113.11');
    assert.equal((await attempt(url, 'tp-hidup', '203.0.113.11')).status, 429);
    // Klien lain di belakang proxy yang sama tidak ikut terblokir.
    assert.equal((await attempt(url, 'tp-hidup', '203.0.113.12')).status, 401);
});
