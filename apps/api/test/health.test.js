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

test('/readyz: permintaan serentak berbagi probe, hasil 200 dan 503 disimpan lima detik', async (t) => {
    t.mock.timers.enable({ apis: ['Date'] });
    let called = 0;
    let fail = false;
    const origin = await start({
        async $queryRaw() {
            called += 1;
            await new Promise((resolve) => setTimeout(resolve, 30));
            if (fail) throw new Error('database sementara tidak tersedia');
        },
    });
    const check = async (status) => {
        const responses = await Promise.all(Array.from({ length: 4 }, () => fetch(`${origin}/readyz`)));
        for (const response of responses) {
            assert.equal(response.status, status);
            assert.equal(response.headers.get('cache-control'), 'no-store');
            await response.json();
        }
    };
    await check(200);
    assert.equal(called, 1);

    fail = true;
    t.mock.timers.tick(4999);
    await check(200);
    assert.equal(called, 1);
    t.mock.timers.tick(1);
    await check(503);
    assert.equal(called, 2);

    fail = false;
    t.mock.timers.tick(4999);
    await check(503);
    assert.equal(called, 2);
    t.mock.timers.tick(1);
    await check(200);
    assert.equal(called, 3);
});
