// Membuktikan gerbang webhook WAHA (kontrak §12 "Format WAHA", PRD FR-16, tugas H-05):
// tanda tangan HMAC-SHA512 atas body mentah, whitelist sebelum apa pun, event dan chat yang diabaikan,
// id @lid, percakapan yang sama dengan kanal lain (YA membukukan tepat sekali), dan balasan lewat sendText.
// ai-service dan WAHA diganti server HTTP palsu lokal; tidak ada panggilan ke layanan nyata.
// PERHATIAN: tes ini menjalankan seed, yang mengosongkan semua tabel di database .env.
import 'dotenv/config';
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawnSync } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { createPrisma } from '../src/db.js';
import { createSaleBooker } from '../src/bot/sale-booker.js';
import { messageIdempotencyKey } from '../src/bot/idempotency-key.js';
import { verifyWahaSignature } from '../src/clients/waha.js';
import { connect } from './helpers/db.js';
const KEY = 'tes-hmac-key';
const WAHA_KEY = 'tes-waha-api-key';
const SESSION = 'sesi-tes';
const OWNER = '6280000000001'; // nomor palsu, terikat ke admin
const OWNER_READONLY = '6280000000002'; // nomor palsu, di whitelist tanpa akun admin
const STRANGER = '6289999999999'; // nomor palsu
let prisma, client, app, emptyKeyApp, fakeAi, fakeWaha, basreng, adminId;
const aiCalls = [];
const aiQueue = [];
const wahaSends = [];
const lidLookups = [];
const lidAnswers = new Map(); // lid -> { status, body }
const extraServers = [];
function listen(server) {
    return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${server.address().port}`)));
}
function readJson(req) {
    return new Promise((resolve) => {
        let data = '';
        req.on('data', (c) => { data += c; });
        req.on('end', () => resolve(data ? JSON.parse(data) : null));
    });
}
function startFakeAi() {
    return http.createServer(async (req, res) => {
        const body = await readJson(req);
        if (req.method !== 'POST' || req.url !== '/internal/interpret') return res.writeHead(404).end();
        aiCalls.push(body);
        const next = aiQueue.shift() ?? aiBody('di_luar_konteks');
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(next));
    });
}
function startFakeWaha() {
    return http.createServer(async (req, res) => {
        const body = await readJson(req);
        const json = (status, data) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data));
        if (req.method === 'POST' && req.url === '/api/sendText') {
            wahaSends.push({ headers: req.headers, body });
            if (fakeWaha.beforeSend) await fakeWaha.beforeSend();
            if (fakeWaha.failSend) return json(500, {});
            return json(201, {});
        }
        const lid = req.url.match(new RegExp(`^/api/${SESSION}/lids/(.+)$`));
        if (req.method === 'GET' && lid) {
            const id = decodeURIComponent(lid[1]);
            lidLookups.push({ id, headers: req.headers });
            const answer = lidAnswers.get(id) ?? { status: 200, body: { lid: id, pn: null } };
            return json(answer.status, answer.body);
        }
        return json(404, {});
    });
}
async function startApp(config, { saleBooker } = {}) {
    const server = createApp({ prisma, bot: { config, saleBooker } }).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    extraServers.push(server);
    return { server, url: `http://127.0.0.1:${server.address().port}/api/v1/webhooks/waha` };
}
function botConfig(overrides = {}) {
    return {
        engine: 'ai-service',
        wahaWebhookHmacKey: KEY,
        wahaBaseUrl: fakeWaha.url,
        wahaApiKey: WAHA_KEY,
        wahaSession: SESSION,
        ownerNumbers: new Set([OWNER, OWNER_READONLY]),
        ownerUsers: new Map([[OWNER, 'admin']]),
        aiServiceUrl: fakeAi.url,
        aiTimeoutMs: 2000,
        aiInternalKey: 'tes-internal-key',
        ...overrides,
    };
}
before(async () => {
    const seed = spawnSync(process.execPath, ['prisma/seed.js'], { encoding: 'utf8' });
    assert.equal(seed.status, 0, `seed gagal: ${seed.stderr}`);
    prisma = createPrisma();
    client = await connect();
    fakeAi = { server: startFakeAi() };
    fakeAi.url = await listen(fakeAi.server);
    fakeWaha = { server: startFakeWaha() };
    fakeWaha.url = await listen(fakeWaha.server);
    app = await startApp(botConfig());
    emptyKeyApp = await startApp(botConfig({ wahaWebhookHmacKey: '' }));
    const { rows } = await client.query(`SELECT id, name, stock FROM products WHERE name = 'Basreng'`);
    basreng = rows[0];
    adminId = (await client.query(`SELECT id FROM users WHERE username = 'admin'`)).rows[0].id;
});
after(async () => {
    for (const s of [...extraServers, fakeAi.server, fakeWaha.server]) {
        await new Promise((resolve) => s.close(resolve));
    }
    await prisma.$disconnect();
    await client.end();
});
beforeEach(() => {
    aiCalls.length = 0;
    aiQueue.length = 0;
    wahaSends.length = 0;
    lidLookups.length = 0;
    lidAnswers.clear();
    fakeWaha.failSend = false;
    fakeWaha.beforeSend = null;
});
function aiBody(intent, { items = [], partner = null } = {}) {
    return { intent, items, partner_name_raw: partner, missing_fields: [], answer_text: null };
}
const aiItem = (product, { quantity = null, unit = null, stock = null } = {}) => ({
    product_name_raw: product.name, product_id: product.id, matched: true, quantity, unit, stock,
});
const newId = () => `false_${randomUUID()}`;
const chat = (number) => `${number}@c.us`;
function envelope(from, text, { id = newId(), event = 'message', payload = {} } = {}) {
    return {
        id: `evt_${randomUUID()}`, timestamp: Date.now(), event, session: SESSION, engine: 'GOWS',
        payload: { id, timestamp: Date.now(), from, fromMe: false, to: chat('6281111111111'), body: text, hasMedia: false, ...payload },
    };
}
const sign = (raw, key = KEY) => createHmac('sha512', key).update(raw).digest('hex');
function post(payload, { url = app.url, signature, signedBody, raw = JSON.stringify(payload) } = {}) {
    const sig = signature === undefined ? sign(signedBody ?? raw) : signature;
    return fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(sig !== null ? { 'x-webhook-hmac': sig } : {}) },
        body: raw,
    });
}
// Kirim satu pesan dari pemilik dan kembalikan teks balasan terakhir (atau null).
async function say(text, { id = newId(), from = chat(OWNER), url = app.url } = {}) {
    const before = wahaSends.length;
    const res = await post(envelope(from, text, { id }), { url });
    assert.equal(res.status, 200);
    return wahaSends.length > before ? wahaSends.at(-1).body.text : null;
}
async function counts() {
    const { rows } = await client.query(
        `SELECT (SELECT count(*) FROM transactions)::int AS transactions,
                (SELECT count(*) FROM transaction_items)::int AS items,
                (SELECT count(*) FROM stock_movements)::int AS movements,
                (SELECT count(*) FROM idempotency_requests)::int AS idempotency,
                (SELECT sum(stock) FROM products)::int AS stock_total`);
    return rows[0];
}
async function expectForbidden(res) {
    assert.equal(res.status, 403);
    assert.match(res.headers.get('content-type') || '', /application\/problem\+json/);
    assert.equal((await res.json()).code, 'FORBIDDEN');
}
const SALE_TEXT = 'ambil 5 bal basreng Mitra Dummy Toko 01';
const saleBody = () => aiBody('catat_penjualan', {
    items: [aiItem(basreng, { quantity: 5, unit: 'bal' })], partner: 'Mitra Dummy Toko 01',
});
const stockInBody = () => aiBody('catat_barang_masuk', { items: [aiItem(basreng, { quantity: 20, unit: 'bal' })] });
const basrengStock = async () =>
    (await client.query('SELECT stock FROM products WHERE id = $1', [basreng.id])).rows[0].stock;

test('verifyWahaSignature: HMAC-SHA512 heksadesimal atas body mentah, huruf besar diterima', () => {
    const raw = Buffer.from('{"a":1}');
    const good = sign(raw);
    assert.equal(good.length, 128);
    assert.equal(verifyWahaSignature(raw, good, KEY), true);
    assert.equal(verifyWahaSignature(raw, good.toUpperCase(), KEY), true);
    assert.equal(verifyWahaSignature(raw, good, 'lain'), false);
    assert.equal(verifyWahaSignature(raw, good.slice(2), KEY), false);
    assert.equal(verifyWahaSignature(raw, good, ''), false);
    assert.equal(verifyWahaSignature('{"a":1}', good, KEY), false);
    assert.equal(verifyWahaSignature(raw, Buffer.from(good, 'hex').toString('base64'), KEY), false);
    assert.equal(verifyWahaSignature(raw, `${'z'.repeat(128)}`, KEY), false);
});

test('tanda tangan sah diterima dan dibalas lewat sendText dengan X-Api-Key, sesi, dan chatId', async () => {
    const from = chat(OWNER);
    const res = await post(envelope(from, 'stok basreng'));
    assert.equal(res.status, 200);
    assert.equal(aiCalls.length, 1);
    assert.equal(wahaSends.length, 1);
    const sent = wahaSends[0];
    assert.equal(sent.headers['x-api-key'], WAHA_KEY);
    assert.equal(sent.body.session, SESSION);
    assert.equal(sent.body.chatId, from);
    assert.equal(typeof sent.body.text, 'string');
    assert.ok(sent.body.text.length > 0);
    // Huruf besar pada tanda tangan yang benar juga diterima.
    const payload = envelope(from, 'stok basreng');
    const raw = JSON.stringify(payload);
    assert.equal((await post(payload, { raw, signature: sign(raw).toUpperCase() })).status, 200);
});

test('tanda tangan hilang, salah, salah panjang, bukan hex, base64, atau dari body lain ditolak 403 tanpa diteruskan', async () => {
    const start = await counts();
    const payload = envelope(chat(OWNER), 'stok basreng');
    const raw = JSON.stringify(payload);
    const good = sign(raw);
    await expectForbidden(await post(payload, { signature: null }));
    await expectForbidden(await post(payload, { signature: '' }));
    await expectForbidden(await post(payload, { signature: 'abc123' }));
    await expectForbidden(await post(payload, { signature: good.slice(0, 127) }));
    await expectForbidden(await post(payload, { signature: 'z'.repeat(128) }));
    await expectForbidden(await post(payload, { signature: Buffer.from(good, 'hex').toString('base64') }));
    await expectForbidden(await post(payload, { signature: sign(raw, 'kunci-lain') }));
    // Dihitung atas hasil serialisasi ulang (spasi berbeda), bukan body mentah yang dikirim.
    await expectForbidden(await post(payload, { signedBody: JSON.stringify(payload, null, 2) }));
    await expectForbidden(await post(payload, { signedBody: JSON.stringify(envelope(chat(OWNER), 'lain')) }));
    assert.equal(aiCalls.length, 0);
    assert.equal(wahaSends.length, 0);
    assert.equal(lidLookups.length, 0);
    assert.deepEqual(await counts(), start);
});

test('kunci HMAC belum diisi menolak semua permintaan, termasuk yang ditandatangani dengan kunci kosong', async () => {
    const start = await counts();
    const payload = envelope(chat(OWNER), 'stok basreng');
    const raw = JSON.stringify(payload);
    await expectForbidden(await post(payload, { url: emptyKeyApp.url, signature: sign(raw, '') }));
    await expectForbidden(await post(payload, { url: emptyKeyApp.url, signature: sign(raw) }));
    await expectForbidden(await post(payload, { url: emptyKeyApp.url, signature: null }));
    assert.equal(aiCalls.length, 0);
    assert.equal(wahaSends.length, 0);
    assert.deepEqual(await counts(), start);
});

test('pengirim di luar whitelist dijawab 200 tanpa balasan, tanpa penerjemah, tanpa tulis DB', async () => {
    const start = await counts();
    const id = newId();
    assert.equal((await post(envelope(chat(STRANGER), SALE_TEXT, { id }))).status, 200);
    // @lid yang dipetakan ke nomor di luar whitelist sama saja.
    lidAnswers.set('111@lid', { status: 200, body: { lid: '111@lid', pn: chat(STRANGER) } });
    assert.equal((await post(envelope('111@lid', SALE_TEXT))).status, 200);
    assert.equal(aiCalls.length, 0);
    assert.equal(wahaSends.length, 0);
    assert.deepEqual(await counts(), start);
    assert.ok(await say('stok basreng', { id }));
    assert.equal(aiCalls.length, 1);
});

test('fromMe, event selain message, grup, status, media, dan isi kosong diabaikan dengan 200', async () => {
    const start = await counts();
    const owner = chat(OWNER);
    const cases = [
        envelope(owner, SALE_TEXT, { payload: { fromMe: true } }),
        envelope(owner, SALE_TEXT, { event: 'message.ack' }),
        envelope(owner, SALE_TEXT, { event: 'session.status' }),
        envelope(owner, SALE_TEXT, { event: 'message.any' }),
        envelope(`${OWNER}-1234567890@g.us`, SALE_TEXT),
        envelope('status@broadcast', SALE_TEXT),
        envelope('120363000000000000@newsletter', SALE_TEXT),
        envelope(OWNER, SALE_TEXT),
        envelope(owner, '', { payload: { hasMedia: true } }),
        envelope(owner, '   '),
        envelope(owner, null),
        { event: 'message', session: SESSION },
        { event: 'message', payload: 'bukan objek' },
    ];
    for (const payload of cases) assert.equal((await post(payload)).status, 200);
    assert.equal(aiCalls.length, 0);
    assert.equal(wahaSends.length, 0);
    assert.equal(lidLookups.length, 0);
    assert.deepEqual(await counts(), start);
});

test('sesi hilang atau berbeda diabaikan sebelum memetakan nomor atau menyimpan id pesan', async () => {
    const start = await counts();
    const id = newId();
    const wrong = { ...envelope('555@lid', SALE_TEXT, { id }), session: 'sesi-lain' };
    const missing = envelope(chat(OWNER), SALE_TEXT, { id });
    delete missing.session;
    for (const payload of [wrong, missing]) assert.equal((await post(payload)).status, 200);
    assert.equal(lidLookups.length, 0);
    assert.equal(aiCalls.length, 0);
    assert.equal(wahaSends.length, 0);
    assert.deepEqual(await counts(), start);
    assert.ok(await say('stok basreng', { id }));
    assert.equal(aiCalls.length, 1);
});

test('caption media dari pemilik mendapat arahan kirim teks tanpa masuk penerjemah atau pembukuan', async () => {
    const start = await counts();
    const media = { payload: { hasMedia: true } };
    assert.equal((await post(envelope(chat(STRANGER), SALE_TEXT, media))).status, 200);
    assert.equal(wahaSends.length, 0);
    const message = envelope(chat(OWNER), SALE_TEXT, media);
    assert.equal((await post(message)).status, 200);
    assert.equal((await post(message)).status, 200);
    assert.equal(wahaSends.length, 1);
    assert.match(wahaSends[0].body.text, /kirim ulang sebagai pesan teks/i);
    assert.equal(aiCalls.length, 0);
    assert.deepEqual(await counts(), start);
});

test('id @lid dipetakan lewat WAHA ke nomor whitelist dan balasan ke id @lid yang sama', async () => {
    lidAnswers.set('222@lid', { status: 200, body: { lid: '222@lid', pn: chat(OWNER) } });
    const res = await post(envelope('222@lid', 'stok basreng'));
    assert.equal(res.status, 200);
    assert.equal(lidLookups.length, 1);
    assert.equal(lidLookups[0].id, '222@lid');
    assert.equal(lidLookups[0].headers['x-api-key'], WAHA_KEY);
    assert.equal(aiCalls.length, 1);
    assert.equal(wahaSends.length, 1);
    assert.equal(wahaSends[0].body.chatId, '222@lid');
});

test('id @lid tanpa nomor (pn null) atau pencarian gagal dibuang tanpa balasan dan tanpa penerjemah', async () => {
    const start = await counts();
    lidAnswers.set('333@lid', { status: 200, body: { lid: '333@lid', pn: null } });
    lidAnswers.set('444@lid', { status: 500, body: {} });
    const warn = console.warn;
    const logs = [];
    console.warn = (...a) => logs.push(a.join(' '));
    try {
        assert.equal((await post(envelope('333@lid', 'stok basreng'))).status, 200);
        assert.equal((await post(envelope('444@lid', 'stok basreng'))).status, 200);
    } finally {
        console.warn = warn;
    }
    assert.equal(lidLookups.length, 2);
    assert.equal(aiCalls.length, 0);
    assert.equal(wahaSends.length, 0);
    assert.deepEqual(await counts(), start);
    for (const line of logs) assert.ok(!/333|444|basreng/.test(line), line);
});

test('YA membukukan penjualan tepat sekali; pengiriman ulang dan YA kedua tidak menulis lagi', async () => {
    const start = await counts();
    const stock0 = await basrengStock();
    const id = newId();
    aiQueue.push(saleBody());
    const summary = await say(SALE_TEXT, { id });
    assert.match(summary, /Ringkasan penjualan/);
    assert.match(summary, /Balas YA/);
    assert.deepEqual(await counts(), start, 'belum ada yang disimpan sebelum YA');
    // Pengiriman ulang pesan yang sama dibuang.
    const sends = wahaSends.length;
    assert.equal((await post(envelope(chat(OWNER), SALE_TEXT, { id }))).status, 200);
    assert.equal(wahaSends.length, sends);
    assert.equal(aiCalls.length, 1);
    const yaId = newId();
    const reply = await say('YA', { id: yaId });
    assert.match(reply, /^Penjualan tersimpan: TRX-\d{3}\./);
    const after = await counts();
    assert.equal(after.transactions, start.transactions + 1);
    assert.equal(after.idempotency, start.idempotency + 1);
    assert.equal(await basrengStock(), stock0 - 5);
    const { rows } = await client.query(
        `SELECT channel, recorded_by FROM transactions ORDER BY created_at DESC LIMIT 1`);
    assert.deepEqual(rows[0], { channel: 'whatsapp', recorded_by: adminId });
    const { rows: idem } = await client.query(
        `SELECT count(*)::int AS n FROM idempotency_requests WHERE operation = 'sales:whatsapp' AND request_key = $1`,
        [messageIdempotencyKey(id)]);
    assert.equal(idem[0].n, 1);
    // Kiriman ulang YA yang sama dan YA baru tanpa draf tidak menulis.
    assert.equal((await post(envelope(chat(OWNER), 'YA', { id: yaId }))).status, 200);
    aiQueue.push(aiBody('di_luar_konteks'));
    await say('YA');
    assert.deepEqual(await counts(), after);
});

test('YA membukukan barang masuk tepat sekali', async () => {
    const start = await counts();
    const stock0 = await basrengStock();
    aiQueue.push(stockInBody());
    const summary = await say('masuk 20 bal basreng dari pabrik');
    assert.match(summary, /Ringkasan barang masuk/);
    assert.deepEqual(await counts(), start);
    await say('YA');
    assert.equal(await basrengStock(), stock0 + 20);
    const after = await counts();
    assert.equal(after.movements, start.movements + 1);
    aiQueue.push(aiBody('di_luar_konteks'));
    await say('YA');
    assert.deepEqual(await counts(), after);
    assert.equal(await basrengStock(), stock0 + 20);
});

test('nomor tanpa akun admin hanya bisa membaca: cek stok jalan, penjualan dan barang masuk ditolak tanpa tulis', async () => {
    const start = await counts();
    const readonly = chat(OWNER_READONLY);
    aiQueue.push(aiBody('cek_stok', { items: [aiItem(basreng, { stock: 50 })] }));
    const stock = await say('stok basreng', { from: readonly });
    assert.match(stock, /Basreng/);
    aiQueue.push(saleBody());
    assert.match(await say(SALE_TEXT, { from: readonly }), /belum terikat/);
    aiQueue.push(stockInBody());
    assert.match(await say('masuk 20 bal basreng', { from: readonly }), /belum terikat/);
    aiQueue.push(aiBody('di_luar_konteks'));
    await say('YA', { from: readonly });
    assert.deepEqual(await counts(), start);
});

test('YA yang gagal diproses dibukukan saat WAHA mengirim ulang id yang sama', async (t) => {
    const start = await counts();
    const booker = createSaleBooker({ prisma });
    let attempts = 0;
    const retryApp = await startApp(botConfig(), {
        saleBooker: {
            ...booker,
            async book(...args) {
                attempts += 1;
                if (attempts === 1) throw new Error('database sementara tidak tersedia');
                return booker.book(...args);
            },
        },
    });
    const errorLog = t.mock.method(console, 'error', () => {});
    aiQueue.push(saleBody());
    assert.match(await say(SALE_TEXT, { url: retryApp.url }), /Ringkasan penjualan/);
    const ya = envelope(chat(OWNER), 'YA');
    const failed = await post(ya, { url: retryApp.url });
    assert.equal(failed.status, 500);
    assert.equal(wahaSends.length, 1);
    assert.deepEqual(await counts(), start);
    assert.equal((await post(ya, { url: retryApp.url })).status, 200);
    assert.match(wahaSends.at(-1).body.text, /^Penjualan tersimpan/);
    assert.equal(attempts, 2);
    assert.equal((await counts()).transactions, start.transactions + 1);
    assert.equal(errorLog.mock.callCount(), 1);
});

test('balasan YA dikirim ulang tanpa pembukuan ulang; kiriman serentak berbagi hasil gagal', async (t) => {
    const start = await counts();
    const stock0 = await basrengStock();
    aiQueue.push(saleBody());
    assert.match(await say(SALE_TEXT), /Ringkasan penjualan/);
    const ya = envelope(chat(OWNER), 'YA');
    let notifySend;
    let releaseSend;
    const sendStarted = new Promise((resolve) => { notifySend = resolve; });
    const sendReleased = new Promise((resolve) => { releaseSend = resolve; });
    fakeWaha.beforeSend = () => {
        notifySend();
        return sendReleased;
    };
    fakeWaha.failSend = true;
    t.mock.method(console, 'warn', () => {});
    const first = post(ya);
    try {
        await sendStarted;
        const duplicate = post(ya);
        setTimeout(releaseSend, 100);
        const [failed, failedDuplicate] = await Promise.all([first, duplicate]);
        assert.equal(failed.status, 500);
        assert.equal(failedDuplicate.status, 500);
        assert.equal((await failed.json()).code, 'INTERNAL_ERROR');
    } finally {
        releaseSend();
    }
    assert.equal(wahaSends.length, 2);
    assert.match(wahaSends[1].body.text, /^Penjualan tersimpan/);
    const after = await counts();
    assert.equal(after.transactions, start.transactions + 1);
    assert.equal(after.idempotency, start.idempotency + 1);
    fakeWaha.failSend = false;
    assert.equal((await post(ya)).status, 200);
    assert.equal(wahaSends.length, 3);
    assert.deepEqual(wahaSends[2].body, wahaSends[1].body);
    assert.equal((await post(ya)).status, 200);
    assert.equal(wahaSends.length, 3);
    assert.equal(aiCalls.length, 1);
    assert.deepEqual(await counts(), after);
    assert.equal(await basrengStock(), stock0 - 5);
});

test('diskon item dan transaksi tampil di ringkasan dan tersimpan dari pratinjau setelah YA', async () => {
    const start = await counts();
    const { rows: [kerupuk] } = await client.query("SELECT id, name FROM products WHERE name = 'Kerupuk'");
    aiQueue.push(aiBody('catat_penjualan', {
        items: [aiItem(basreng, { quantity: 2, unit: 'bal' }), aiItem(kerupuk, { quantity: 3, unit: 'bal' })],
        partner: 'Mitra Dummy Toko 01',
    }));
    const summary = await say('jual 2 bal basreng dan 3 bal kerupuk ke Mitra Dummy Toko 01 '
        + 'potong Rp5.000 untuk basreng, diskon 10% total');
    assert.match(summary, /Harga normal katalog Rp14\.000 per bal/);
    assert.match(summary, /Potongan item Rp5\.000, bagian potongan transaksi Rp2\.300\n  Tercatat Rp20\.700/);
    assert.match(summary, /Potongan transaksi Rp5\.300\nTotal bersih: Rp47\.700/);
    assert.deepEqual(await counts(), start);
    assert.match(await say('YA'), /^Penjualan tersimpan/);
    const { rows } = await client.query(`
        SELECT t.discount_amount::int AS potongan_transaksi, ti.discount_amount::int AS potongan_item,
            (ti.sale_price * ti.quantity - ti.discount_amount - ti.allocated_transaction_discount)::int AS tercatat
        FROM transactions t JOIN transaction_items ti ON ti.transaction_id = t.id
        WHERE t.type = 'penjualan' AND t.channel = 'whatsapp' AND ti.product_id = $1
        ORDER BY t.number DESC LIMIT 1`, [basreng.id]);
    assert.deepEqual(rows, [{ potongan_transaksi: 5300, potongan_item: 5000, tercatat: 20700 }]);
    assert.equal((await counts()).transactions, start.transactions + 1);
});

test('potongan rupiah ambigu meminta cakupan, dan YA sebelum klarifikasi tidak menyimpan', async () => {
    const start = await counts();
    aiQueue.push(saleBody());
    const question = await say(SALE_TEXT + ' potong 2 ribu');
    assert.match(question, /untuk total transaksi, satu produk, atau per satuan/);
    assert.doesNotMatch(question, /Balas YA/);
    assert.match(await say('YA'), /Belum ada penjualan yang siap disimpan/);
    assert.deepEqual(await counts(), start);

    const summary = await say('per bal');
    assert.match(summary, /Potongan item Rp10\.000/);
    assert.match(summary, /Total bersih: Rp60\.000/);
    assert.match(summary, /Balas YA/);
    assert.equal(aiCalls.length, 1);
    assert.deepEqual(await counts(), start);
    assert.match(await say('YA'), /^Penjualan tersimpan/);
    assert.equal((await counts()).transactions, start.transactions + 1);
});

test('pesan harga membatalkan konfirmasi lama sampai penjualan dengan harga khusus ditulis ulang', async () => {
    const start = await counts();
    aiQueue.push(saleBody());
    assert.match(await say(SALE_TEXT), /Total bersih: Rp70\.000/);
    assert.match(await say('harga 13 ribu'), /Ringkasan sebelumnya perlu diperbarui/);
    assert.match(await say('YA'), /Belum ada penjualan yang siap disimpan/);
    assert.deepEqual(await counts(), start);

    aiQueue.push(saleBody());
    const summary = await say(SALE_TEXT + ' harga 13 ribu per bal');
    assert.match(summary, /Rp13\.000 \(harga khusus\)/);
    assert.match(summary, /Harga normal katalog Rp14\.000 per bal\n  Potongan dari harga normal Rp5\.000/);
    assert.match(summary, /Total bersih: Rp65\.000/);
    assert.deepEqual(await counts(), start);
    assert.match(await say('YA'), /^Penjualan tersimpan/);
    const { rows } = await client.query(`
        SELECT ti.price_source, ti.sale_price::int AS harga
        FROM transactions t JOIN transaction_items ti ON ti.transaction_id = t.id
        WHERE t.type = 'penjualan' AND t.channel = 'whatsapp' AND ti.product_id = $1
        ORDER BY t.number DESC LIMIT 1`, [basreng.id]);
    assert.deepEqual(rows, [{ price_source: 'manual', harga: 13000 }]);
});

test('potongan di luar batas tidak menyiapkan konfirmasi atau mengubah stok', async () => {
    const start = await counts();
    aiQueue.push(saleBody());
    const rejected = await say(SALE_TEXT + ' diskon 110% total');
    assert.match(rejected, /Potongan melebihi nilai yang bisa dipotong/);
    assert.doesNotMatch(rejected, /Balas YA/);
    assert.match(await say('YA'), /Belum ada penjualan yang siap disimpan/);
    assert.match(await say('BATAL'), /Dibatalkan/);
    assert.deepEqual(await counts(), start);
});
