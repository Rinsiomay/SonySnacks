// Pemeriksaan hidup (/healthz) dan kesiapan (/readyz) untuk proxy dan verifikasi deploy (H-05).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';

const servers = [];
after(async () => { for (const s of servers) await new Promise((r) => s.close(r)); });

async function start(prisma) {
    const server = createApp({ prisma }).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    servers.push(server);
    return `http://127.0.0.1:${server.address().port}`;
}

test('/healthz: 200 tanpa database dan tanpa sesi', async () => {
    const origin = await start({});
    const res = await fetch(`${origin}/healthz`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await res.json(), { status: 'ok' });
});

test('/readyz: 200 bila database menjawab', async () => {
    let called = 0;
    const origin = await start({ $queryRaw: async () => { called += 1; return [{ '?column?': 1 }]; } });
    const res = await fetch(`${origin}/readyz`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { status: 'ok' });
    assert.equal(called, 1);
});

test('/readyz: 503 tanpa detail galat bila database gagal', async () => {
    const origin = await start({ $queryRaw: async () => { throw new Error('password authentication failed host=rahasia'); } });
    const res = await fetch(`${origin}/readyz`);
    assert.equal(res.status, 503);
    const text = await res.text();
    assert.deepEqual(JSON.parse(text), { status: 'unavailable' });
    assert.ok(!/rahasia|password/i.test(text));
});
