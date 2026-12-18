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
import { messageKeyId, verifyWahaSignature } from '../src/clients/waha.js';
import { POLL_NO, POLL_PROMPT, POLL_YES } from '../src/controllers/waha-webhook.js';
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
const wahaPolls = [];
const wahaPollResponses = []; // id berseri yang dijawab sendPoll palsu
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
        if (req.method === 'POST' && req.url === '/api/sendPoll') {
            wahaPolls.push({ headers: req.headers, body });
            if (fakeWaha.failPoll) return json(500, {});
            const id = `true_${body.chatId}_POLL${randomUUID().slice(0, 8)}`;
            wahaPollResponses.push(id);
            return json(201, { id });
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
    wahaPolls.length = 0;
    wahaPollResponses.length = 0;
    fakeWaha.failPoll = false;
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
    assert.ok(summary.endsWith(POLL_PROMPT));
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
    assert.doesNotMatch(question, /Pilih YA atau BATAL di polling/);
    assert.match(await say('YA'), /Belum ada penjualan yang siap disimpan/);
    assert.deepEqual(await counts(), start);

    const summary = await say('per bal');
    assert.match(summary, /Potongan item Rp10\.000/);
    assert.match(summary, /Total bersih: Rp60\.000/);
    assert.match(summary, /Pilih YA atau BATAL di polling/);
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
    assert.doesNotMatch(rejected, /Pilih YA atau BATAL di polling/);
    // Tidak ada klarifikasi yang diajukan, jadi YA tidak punya draf dan diteruskan sebagai pesan biasa.
    assert.equal(aiCalls.length, 1);
    await say('YA');
    assert.equal(aiCalls.length, 2);
    assert.deepEqual(await counts(), start);
});

// ---- Klarifikasi harga tidak memblokir penjualan baru, dan satu transaksi satu penerima ----

const EXACT_SALE = 'catat penjualan 1 pak kacang atom dan 2 bal basreng ke pembeli langsung';
const productRow = async (name) => (await client.query('SELECT id, name, stock FROM products WHERE name = $1', [name])).rows[0];
async function restock(name, stock = 20) {
    await client.query('UPDATE products SET stock = $2 WHERE name = $1', [name, stock]);
    return productRow(name);
}
async function exactSaleBody() {
    const kacang = await productRow('Kacang Atom');
    return aiBody('catat_penjualan', {
        items: [aiItem(kacang, { quantity: 1, unit: 'pak' }), aiItem(basreng, { quantity: 2, unit: 'bal' })],
    });
}
// Tidak ada draf tersisa: "ya" diteruskan ke penerjemah sebagai pesan biasa.
async function expectNoDraft(label) {
    const calls = aiCalls.length;
    await say('ya');
    assert.equal(aiCalls.length, calls + 1, `masih ada draf: ${label}`);
}

test('klarifikasi harga aktif: penjualan baru lengkap menggantikannya dan tersimpan tepat sekali', async () => {
    const kacang0 = await restock('Kacang Atom');
    const basreng0 = await restock('Basreng');
    const start = await counts();
    // Polling ringkasan lama, lalu potongan yang cakupannya belum jelas.
    aiQueue.push(saleBody());
    await say(SALE_TEXT);
    const oldPoll = wahaPollResponses.at(-1);
    await say('BATAL');
    aiQueue.push(saleBody());
    assert.match(await say(SALE_TEXT + ' potong 2 ribu'), /untuk total transaksi, satu produk, atau per satuan/);

    aiQueue.push(await exactSaleBody());
    const summary = await say(EXACT_SALE);
    assert.deepEqual(aiCalls.at(-1).text, EXACT_SALE);
    assert.match(summary, /^Rincian harga sebelumnya diabaikan/);
    assert.match(summary, /- Kacang Atom 1 pak × Rp11\.000 \(harga normal\) = Rp11\.000, stok 20 → 19 pak/);
    assert.match(summary, /- Basreng 2 bal × Rp14\.000 \(harga normal\) = Rp28\.000, stok 20 → 18 bal/);
    assert.match(summary, /Penerima: Pembeli langsung/);
    assert.match(summary, /Total bersih: Rp39\.000/);
    assert.ok(summary.endsWith(POLL_PROMPT));
    assert.deepEqual(await counts(), start);

    const salePoll = wahaPollResponses.at(-1);
    assert.match(await vote(oldPoll, POLL_YES), /sudah tidak berlaku/);
    assert.deepEqual(await counts(), start);

    const ya = envelope(chat(OWNER), 'YA');
    assert.equal((await post(ya)).status, 200);
    assert.match(wahaSends.at(-1).body.text, /^Penjualan tersimpan: TRX-/);
    const after = await counts();
    assert.deepEqual(after, {
        transactions: start.transactions + 1, items: start.items + 2, movements: start.movements + 2,
        idempotency: start.idempotency + 1, stock_total: start.stock_total - 3,
    });
    // Webhook YA dikirim ulang, YA kedua, dan pilihan polling tidak membukukan lagi.
    assert.equal((await post(ya)).status, 200);
    await say('YA');
    assert.match(await vote(salePoll, POLL_YES), /sudah tidak berlaku/);
    assert.deepEqual(await counts(), after);
    assert.equal((await productRow('Kacang Atom')).stock, kacang0.stock - 1);
    assert.equal((await productRow('Basreng')).stock, basreng0.stock - 2);
    const { rows } = await client.query(`
        SELECT t.partner_id, t.discount_amount::int AS potongan, ti.product_name, ti.quantity, ti.price_source
        FROM transactions t JOIN transaction_items ti ON ti.transaction_id = t.id
        WHERE t.id = (SELECT id FROM transactions WHERE type = 'penjualan' ORDER BY number DESC LIMIT 1)
        ORDER BY ti.product_name`);
    assert.deepEqual(rows, [
        { partner_id: null, potongan: 0, product_name: 'Basreng', quantity: 2, price_source: 'normal' },
        { partner_id: null, potongan: 0, product_name: 'Kacang Atom', quantity: 1, price_source: 'normal' },
    ]);
});

test('klarifikasi harga aktif: pesan belum lengkap, pertanyaan lain, dan AI gagal tidak menghilangkannya', async (t) => {
    await restock('Basreng');
    const start = await counts();
    aiQueue.push(saleBody());
    await say(SALE_TEXT + ' potong 2 ribu');
    aiQueue.push({ ...aiBody('catat_penjualan', { items: [aiItem(basreng, { quantity: 2, unit: 'bal' })] }), missing_fields: ['penerima'] });
    assert.match(await say('2 bal basreng'), /Tolong kirim ulang pesan penjualan lengkap/);
    aiQueue.push(aiBody('cek_stok', { items: [aiItem(basreng, { stock: 20 })] }));
    assert.match(await say('stok basreng'), /Tolong kirim ulang pesan penjualan lengkap/);
    t.mock.method(console, 'warn', () => {});
    aiQueue.push({});
    assert.match(await say('2 bal basreng ke pembeli langsung'), /Layanan AI belum tersedia/);
    assert.match(await say('per bal'), /Potongan item Rp10\.000/);
    await say('BATAL');
    // Penjualan baru yang diawali "untuk" bukan jawaban cakupan potongan.
    aiQueue.push(saleBody());
    await say(SALE_TEXT + ' potong 2 ribu');
    aiQueue.push(aiBody('catat_penjualan', { items: [aiItem(basreng, { quantity: 2, unit: 'bal' })] }));
    assert.match(await say('untuk pembeli langsung 2 bal basreng'), /Penerima: Pembeli langsung/);
    await say('BATAL');
    assert.deepEqual(await counts(), start);
});

test('pesan berharga yang gagal validasi tidak meninggalkan klarifikasi yang memblokir pesan berikutnya', async () => {
    await restock('Basreng', 5);
    const start = await counts();
    const unknown = { product_name_raw: 'seblak', product_id: null, matched: false, quantity: 5, unit: 'bal', stock: null };
    const sale = (item, partner = 'Mitra Dummy Toko 01') => aiBody('catat_penjualan', { items: [item], partner });
    const ask5 = aiItem(basreng, { quantity: 5, unit: 'bal' });
    const cases = [
        ['produk tidak dikenal', 'ambil 5 bal seblak Mitra Dummy Toko 01 potong 2 ribu', sale(unknown), /Produk tidak dikenal/],
        ['data kurang', 'ambil basreng Mitra Dummy Toko 01 potong 2 ribu',
            { ...sale(aiItem(basreng)), missing_fields: ['jumlah'] }, /berapa jumlahnya/],
        ['satuan beda', 'ambil 5 pak basreng Mitra Dummy Toko 01 potong 2 ribu',
            sale(aiItem(basreng, { quantity: 5, unit: 'pak' })), /tidak sesuai katalog/],
        ['mitra tidak dikenal', 'ambil 5 bal basreng toko X potong 2 ribu', sale(ask5, 'toko X'), /tidak ditemukan/],
        ['stok kurang', 'ambil 9 bal basreng Mitra Dummy Toko 01 potong 2 ribu',
            sale(aiItem(basreng, { quantity: 9, unit: 'bal' })), /tinggal 5 bal/],
        ['potongan di luar batas', SALE_TEXT + ' diskon 110% total', sale(ask5), /melebihi nilai yang bisa dipotong/],
    ];
    for (const [label, text, body, expected] of cases) {
        aiQueue.push(body);
        assert.match(await say(text), expected, label);
        await expectNoDraft(label);
    }
    // Cakupan sudah dijawab, tetapi potongannya melebihi harga: klarifikasi selesai, tidak menggantung.
    aiQueue.push(sale(ask5));
    await say(SALE_TEXT + ' potong 900 ribu');
    assert.match(await say('per bal'), /melebihi nilai yang bisa dipotong/);
    await expectNoDraft('jawaban cakupan di luar batas');
    assert.deepEqual(await counts(), start);
    await restock('Basreng', 50);
});

test('penerima campuran ditolak tanpa draf; penerima sama tetap bisa beberapa produk', async () => {
    const kacang = await restock('Kacang Atom');
    await restock('Basreng');
    const start = await counts();
    const items = [aiItem(kacang, { quantity: 1, unit: 'pak' }), aiItem(basreng, { quantity: 1, unit: 'bal' })];
    for (const text of [
        '1 pak kacang atom ke Mitra Dummy Sales 01, 1 bal basreng ke non mitra',
        '1 pak kacang atom ke Mitra Dummy Sales 01, 1 bal basreng ke Mitra Dummy Toko 01',
        '1 pak kacang atom ke Mitra Dummy Sales 01, 1 bal basreng ke pembeli langsung diskon 5% total',
    ]) {
        const polls = wahaPolls.length;
        aiQueue.push(aiBody('catat_penjualan', { items, partner: 'Mitra Dummy Sales 01' }));
        assert.match(await say(text), /satu penerima.*dua pesan terpisah/s, text);
        assert.equal(wahaPolls.length, polls, text);
        await expectNoDraft(text);
        assert.deepEqual(await counts(), start, text);
    }
    aiQueue.push(aiBody('catat_penjualan', { items, partner: 'Mitra Dummy Sales 01' }));
    const summary = await say('1 pak kacang atom dan 1 bal basreng ke Mitra Dummy Sales 01');
    assert.match(summary, /Penerima: Mitra Dummy Sales 01/);
    assert.match(summary, /- Basreng 1 bal × Rp13\.500 \(harga mitra\)/);
    assert.match(await say('YA'), /^Penjualan tersimpan/);
    assert.equal((await counts()).items, start.items + 2);
});

// ---- Polling konfirmasi YA/BATAL (pengganti tombol; GOWS tidak mendukung sendButtons) ----

// Event poll.vote WAHA untuk polling `pollId` (id berseri dari jawaban sendPoll).
function voteEnvelope(pollId, options, { from = chat(OWNER), id = newId(), session = SESSION, fromMe = false, pollFromMe = true } = {}) {
    return {
        id: `evt_${randomUUID()}`, timestamp: Date.now(), event: 'poll.vote', session, engine: 'GOWS',
        payload: {
            poll: { id: pollId, from: chat('6281111111111'), fromMe: pollFromMe, to: from },
            vote: { id, from, fromMe, to: chat('6281111111111'), selectedOptions: options, timestamp: Date.now() },
        },
    };
}
// Pilih opsi pada polling dan kembalikan teks balasan terakhir (atau null).
async function vote(pollId, option, opts = {}) {
    const before = wahaSends.length;
    const res = await post(voteEnvelope(pollId, [option], opts));
    assert.equal(res.status, 200);
    return wahaSends.length > before ? wahaSends.at(-1).body.text : null;
}

test('messageKeyId mengambil id mentah dari id berseri WAHA, termasuk @lid, dan membiarkan id pendek', () => {
    assert.equal(messageKeyId('true_6280000000001@c.us_3EB0ABC'), '3EB0ABC');
    assert.equal(messageKeyId('false_111@lid_AAAA_participant@c.us'), 'AAAA');
    assert.equal(messageKeyId('3EB0ABC'), '3EB0ABC');
    assert.equal(messageKeyId(undefined), '');
});

test('ringkasan konfirmasi diikuti polling YA/BATAL ke chat yang sama; balasan lain tanpa polling', async () => {
    const start = await counts();
    aiQueue.push(stockInBody());
    const summary = await say('masuk 20 bal basreng dari pabrik');
    assert.ok(summary.endsWith(POLL_PROMPT));
    assert.doesNotMatch(summary, /Balas YA/);
    assert.equal(wahaPolls.length, 1);
    const poll = wahaPolls[0];
    assert.equal(poll.headers['x-api-key'], WAHA_KEY);
    assert.deepEqual(poll.body, {
        session: SESSION, chatId: chat(OWNER),
        poll: { name: 'Simpan barang masuk ini?', options: [POLL_YES, POLL_NO], multipleAnswers: false },
    });
    assert.match(await say('BATAL'), /Dibatalkan/);
    aiQueue.push(saleBody());
    await say(SALE_TEXT);
    assert.equal(wahaPolls.length, 2);
    assert.equal(wahaPolls.at(-1).body.poll.name, 'Simpan penjualan ini?');
    // Balasan yang tidak meminta konfirmasi tidak membawa polling.
    const polls = wahaPolls.length;
    aiQueue.push(aiBody('cek_stok', { items: [aiItem(basreng, { stock: 50 })] }));
    assert.match(await say('stok basreng', { from: chat(OWNER_READONLY) }), /Basreng/);
    assert.equal(wahaPolls.length, polls);
    assert.deepEqual(await counts(), start);
    await say('BATAL');
});

test('memilih YA di polling membukukan barang masuk tepat sekali; event ulang dan ganti pilihan tidak menulis', async () => {
    const start = await counts();
    const stock0 = await basrengStock();
    aiQueue.push(stockInBody());
    await say('masuk 20 bal basreng dari pabrik');
    // Event poll.vote memakai chat id @lid untuk polling yang sama: tetap cocok lewat id mentah.
    const pollId = `true_222@lid_${messageKeyId(wahaPollResponses.at(-1))}`;
    const voteId = newId();
    assert.match(await vote(pollId, POLL_YES, { id: voteId }), /^Barang masuk tersimpan: /);
    assert.equal(await basrengStock(), stock0 + 20);
    const after = await counts();
    assert.equal(after.movements, start.movements + 1);
    // WAHA mengirim ulang event yang sama: tidak diproses dua kali.
    const sends = wahaSends.length;
    assert.equal((await post(voteEnvelope(pollId, [POLL_YES], { id: voteId }))).status, 200);
    assert.equal(wahaSends.length, sends);
    // Pemilik mengganti pilihan setelah tersimpan: polling sudah tidak berlaku.
    assert.match(await vote(pollId, POLL_NO), /sudah tidak berlaku/);
    assert.match(await vote(pollId, POLL_YES), /sudah tidak berlaku/);
    assert.deepEqual(await counts(), after);
    assert.equal(aiCalls.length, 1, 'pilihan polling tidak lewat penerjemah');
});

test('satu polling membukukan seluruh batch barang masuk sebagai satu transaksi', async () => {
    const start = await counts();
    const { rows: [kerupuk] } = await client.query(`SELECT id, name, stock FROM products WHERE name = 'Kerupuk'`);
    aiQueue.push(aiBody('catat_barang_masuk', { items: [
        aiItem(basreng, { quantity: 20, unit: 'bal' }), aiItem(kerupuk, { quantity: 7, unit: 'bal' }),
    ] }));
    const polls = wahaPolls.length;
    assert.match(await say('masuk 20 bal basreng sama 7 bal kerupuk'), /- Basreng 20 bal[\s\S]*- Kerupuk 7 bal/);
    assert.equal(wahaPolls.length, polls + 1);
    assert.match(await vote(wahaPollResponses.at(-1), POLL_YES),
        new RegExp(`^Barang masuk tersimpan: BM-\\d{3}\\.[\\s\\S]*- Kerupuk: ${kerupuk.stock + 7} bal$`));
    const after = await counts();
    assert.equal(after.transactions, start.transactions + 1);
    assert.equal(after.movements, start.movements + 2);
    await client.query('UPDATE products SET stock = $2 WHERE id = $1', [kerupuk.id, kerupuk.stock]);
});

test('memilih BATAL di polling membatalkan penjualan tanpa tulis DB', async () => {
    const start = await counts();
    aiQueue.push(saleBody());
    await say(SALE_TEXT);
    const pollId = wahaPollResponses.at(-1);
    assert.match(await vote(pollId, POLL_NO), /^Dibatalkan\. Tidak ada data berubah\./);
    assert.match(await vote(pollId, POLL_YES), /sudah tidak berlaku/);
    assert.deepEqual(await counts(), start);
});

test('polling lama tidak bisa menyimpan ringkasan yang lebih baru; polling terbaru dan ketik YA tetap jalan', async () => {
    const start = await counts();
    const stock0 = await basrengStock();
    aiQueue.push(stockInBody());
    await say('masuk 20 bal basreng dari pabrik');
    const oldPoll = wahaPollResponses.at(-1);
    assert.match(await say('batal'), /Dibatalkan/);
    aiQueue.push(saleBody());
    await say(SALE_TEXT);
    const salePoll = wahaPollResponses.at(-1);
    // Polling barang masuk yang sudah dibatalkan tidak boleh menyimpan penjualan yang baru.
    assert.match(await vote(oldPoll, POLL_YES), /sudah tidak berlaku/);
    assert.deepEqual(await counts(), start);
    assert.equal(await basrengStock(), stock0);
    // Polling tak dikenal (misalnya dikirim sebelum server restart) juga basi.
    assert.match(await vote('true_6280000000001@c.us_TIDAKDIKENAL', POLL_YES), /sudah tidak berlaku/);
    assert.deepEqual(await counts(), start);
    // Balasan ketik selain YA/BATAL mengulang permintaan konfirmasi dengan polling baru untuk draf yang sama.
    const polls = wahaPolls.length;
    assert.equal(await say('hmm'), POLL_PROMPT);
    assert.equal(wahaPolls.length, polls + 1);
    // Ketik YA tetap membukukan draf; polling penjualan sesudahnya basi.
    assert.match(await say('ya'), /^Penjualan tersimpan/);
    assert.equal(await basrengStock(), stock0 - 5);
    assert.match(await vote(salePoll, POLL_YES), /sudah tidak berlaku/);
    assert.equal((await counts()).transactions, start.transactions + 1);
});

test('pilihan polling dari luar whitelist, fromMe, polling bukan milik bot, sesi lain, atau opsi asing diabaikan', async () => {
    const start = await counts();
    aiQueue.push(stockInBody());
    await say('masuk 20 bal basreng dari pabrik');
    const pollId = wahaPollResponses.at(-1);
    const sends = wahaSends.length;
    const cases = [
        voteEnvelope(pollId, [POLL_YES], { from: chat(STRANGER) }),
        voteEnvelope(pollId, [POLL_YES], { fromMe: true }),
        voteEnvelope(pollId, [POLL_YES], { pollFromMe: false }),
        voteEnvelope(pollId, [POLL_YES], { session: 'sesi-lain' }),
        voteEnvelope(pollId, [POLL_YES], { from: `${OWNER}-1234567890@g.us` }),
        voteEnvelope(pollId, []),
        voteEnvelope(pollId, [POLL_YES, POLL_NO]),
        voteEnvelope(pollId, ['Simpan semua']),
        { event: 'poll.vote', session: SESSION, payload: { poll: { id: pollId } } },
    ];
    for (const payload of cases) assert.equal((await post(payload)).status, 200);
    // Pemilik lain di whitelist tidak bisa memakai polling milik nomor pertama.
    assert.match(await vote(pollId, POLL_YES, { from: chat(OWNER_READONLY) }), /sudah tidak berlaku/);
    assert.equal(wahaSends.length, sends + 1);
    // Tanda tangan salah ditolak seperti pesan biasa.
    await expectForbidden(await post(voteEnvelope(pollId, [POLL_YES]), { signature: sign('lain') }));
    assert.deepEqual(await counts(), start);
    assert.match(await vote(pollId, POLL_YES), /^Barang masuk tersimpan/);
    assert.equal((await counts()).movements, start.movements + 1);
});

test('polling gagal dikirim: ringkasan tetap terkirim dan ketik YA tetap menyimpan', async (t) => {
    const start = await counts();
    fakeWaha.failPoll = true;
    const warn = t.mock.method(console, 'warn', () => {});
    aiQueue.push(stockInBody());
    const summary = await say('masuk 20 bal basreng dari pabrik');
    assert.ok(summary.endsWith(POLL_PROMPT));
    assert.equal(wahaPolls.length, 1);
    assert.ok(warn.mock.calls.some((c) => /polling konfirmasi gagal/.test(c.arguments[0])));
    assert.deepEqual(await counts(), start);
    assert.match(await say('YA'), /^Barang masuk tersimpan/);
    assert.equal((await counts()).movements, start.movements + 1);
});
