// Membuktikan sesi server: login, /auth/me, /dashboard/overview, logout,
// penolakan tanpa sesi, validasi, Origin, dan pembatasan percobaan login.
import 'dotenv/config';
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

const cookieOf = (res) => (res.headers.get('set-cookie') || '').split(';')[0];

async function login(username = 'admin', password = process.env.SEED_ADMIN_PASSWORD, headers = {}) {
    return fetch(`${base}/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
        body: JSON.stringify({ username, password }),
    });
}

test('login sukses mengembalikan identitas dan cookie sesi yang aman', async () => {
    const res = await login();
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const body = await res.json();
    assert.deepEqual(Object.keys(body).sort(), ['id', 'name', 'role', 'username']);
    assert.equal(body.username, 'admin');
    assert.equal(body.role, 'admin');
    const setCookie = res.headers.get('set-cookie') || '';
    assert.match(setCookie, /HttpOnly/);
    assert.match(setCookie, /SameSite=Lax/);
    assert.match(setCookie, /Path=\//);
    const { rows } = await client.query('SELECT revoked_at FROM auth_sessions');
    assert.equal(rows.length, 1);
    assert.equal(rows[0].revoked_at, null);
});

test('sesi sah membuka /auth/me dan /dashboard/overview; tanpa sesi ditolak', async () => {
    const logged = await login();
    const cookie = cookieOf(logged);
    const identity = await logged.json();

    const me = await fetch(`${base}/auth/me`, { headers: { cookie } });
    assert.equal(me.status, 200);
    assert.deepEqual(await me.json(), identity);
    assert.equal(me.headers.get('cache-control'), 'no-store');

    const overview = await fetch(`${base}/dashboard/overview`, { headers: { cookie } });
    assert.equal(overview.status, 200);
    const body = await overview.json();
    assert.deepEqual(Object.keys(body).sort(), [
        'active_product_count', 'cost_of_goods', 'net_sales', 'period',
        'profit', 'recent_transactions',
    ]);
    assert.equal(body.net_sales, '0');
    assert.equal(body.profit, '0');

    for (const path of ['/auth/me', '/dashboard/overview']) {
        const denied = await fetch(`${base}${path}`);
        assert.equal(denied.status, 401);
        assert.equal((await denied.json()).code, 'AUTH_REQUIRED');
    }
    const bogus = await fetch(`${base}/auth/me`, { headers: { cookie: 'sonysnacks_session=palsu' } });
    assert.equal(bogus.status, 401);
});

test('logout mencabut sesi di database dan menghapus cookie', async () => {
    const logged = await login();
    const cookie = cookieOf(logged);
    const out = await fetch(`${base}/auth/logout`, { method: 'POST', headers: { cookie } });
    assert.equal(out.status, 204);
    assert.match(out.headers.get('set-cookie') || '', /Max-Age=0/);
    const { rows } = await client.query(
        'SELECT revoked_at FROM auth_sessions ORDER BY created_at DESC LIMIT 1',
    );
    assert.notEqual(rows[0].revoked_at, null);
    const afterLogout = await fetch(`${base}/auth/me`, { headers: { cookie } });
    assert.equal(afterLogout.status, 401);
});

test('kredensial salah, body invalid, dan Origin asing ditolak sesuai kontrak', async () => {
    const wrong = await login('admin', 'kata-sandi-salah');
    assert.equal(wrong.status, 401);
    assert.equal((await wrong.json()).code, 'INVALID_CREDENTIALS');

    const invalid = await fetch(`${base}/auth/login`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}',
    });
    assert.equal(invalid.status, 422);
    assert.equal((await invalid.json()).code, 'VALIDATION_ERROR');

    const foreign = await login('admin', process.env.SEED_ADMIN_PASSWORD, {
        origin: 'https://jahat.example',
    });
    assert.equal(foreign.status, 403);
    assert.equal((await foreign.json()).code, 'FORBIDDEN');
});

test('lima kegagalan berturut-turut menghasilkan 429 RATE_LIMITED', async () => {
    for (let i = 0; i < 5; i += 1) await login('pencoba_rate_limit', 'salah');
    const blocked = await login('pencoba_rate_limit', 'salah');
    assert.equal(blocked.status, 429);
    assert.equal((await blocked.json()).code, 'RATE_LIMITED');
});
