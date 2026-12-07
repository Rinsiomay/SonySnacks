// Membuktikan gerbang webhook WhatsApp FS-08 (kontrak §12, PRD FR-16):
// webhook tanpa tanda tangan sah ditolak, pengirim di luar whitelist tidak diteruskan,
// pesan pemilik diteruskan ke ai-service lalu ringkasan dikirim balik tanpa menulis DB,
// cek stok dibaca dari PostgreSQL, pengiriman ulang tidak menggandakan efek, dan YA
// belum menyimpan apa pun karena POST /sales (FS-06) belum ada.
// ai-service dan Kapso diganti server HTTP palsu lokal; tidak ada panggilan ke layanan nyata.
// PERHATIAN: tes ini menjalankan seed, yang mengosongkan semua tabel di database .env.
import 'dotenv/config';
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawnSync } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { createPrisma } from '../src/db.js';
import { createBotMemory } from '../src/bot/memory.js';
import { connect } from './helpers/db.js';

const SECRET = 'tes-secret';
const OWNER = '6280000000001'; // nomor palsu
const STRANGER = '6289999999999'; // nomor palsu
const PHONE_ID = 'tes-phone';

let prisma, client, app, emptySecretApp, fakeAi, fakeKapso, basreng, kacang;
let clock = Date.now();
const aiCalls = [];
const aiQueue = [];
const kapsoSends = [];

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
    const server = http.createServer(async (req, res) => {
        const body = await readJson(req);
        if (req.method !== 'POST' || req.url !== '/internal/interpret') {
            res.writeHead(404).end();
            return;
        }
        aiCalls.push(body);
        const next = aiQueue.shift() ?? { status: 200, body: aiBody('di_luar_konteks') };
        res.writeHead(next.status, { 'content-type': 'application/json' }).end(JSON.stringify(next.body));
    });
    return server;
}

function startFakeKapso() {
    return http.createServer(async (req, res) => {
        const body = await readJson(req);
        if (req.method === 'POST' && req.url === `/${PHONE_ID}/messages`) kapsoSends.push({ headers: req.headers, body });
        res.writeHead(200, { 'content-type': 'application/json' }).end('{}');
    });
}

async function startApp(config) {
    const server = createApp({ prisma, bot: { config, memory: createBotMemory({ now: () => clock }) } }).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    return { server, url: `http://127.0.0.1:${server.address().port}/api/v1/webhooks/whatsapp` };
}

function botConfig(overrides = {}) {
    return {
        webhookSecret: SECRET,
        ownerNumbers: new Set([OWNER]),
        aiServiceUrl: fakeAi.url,
        aiTimeoutMs: 2000,
        kapsoBaseUrl: fakeKapso.url,
        kapsoApiKey: 'tes-key',
        kapsoPhoneNumberId: PHONE_ID,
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
    fakeKapso = { server: startFakeKapso() };
    fakeKapso.url = await listen(fakeKapso.server);
    app = await startApp(botConfig());
    emptySecretApp = await startApp(botConfig({ webhookSecret: '' }));
    const { rows } = await client.query(`SELECT id, name, stock FROM products WHERE name IN ('Basreng', 'Kacang Atom')`);
    basreng = rows.find((r) => r.name === 'Basreng');
    kacang = rows.find((r) => r.name === 'Kacang Atom');
    assert.equal(basreng.stock, 50);
    assert.equal(kacang.stock, 0);
});

after(async () => {
    for (const s of [app.server, emptySecretApp.server, fakeAi.server, fakeKapso.server]) {
        await new Promise((resolve) => s.close(resolve));
    }
    await prisma.$disconnect();
    await client.end();
});

beforeEach(() => {
    aiCalls.length = 0;
    aiQueue.length = 0;
    kapsoSends.length = 0;
});

function aiBody(intent, { items = [], partner = null, missing = [], answer = null } = {}) {
    return { intent, items, partner_name_raw: partner, missing_fields: missing, answer_text: answer };
}

function aiItem(product, { quantity = null, unit = null, matched = true, raw, stock = null } = {}) {
    return {
        product_name_raw: raw ?? product?.name ?? 'tidak ada',
        product_id: matched ? product.id : null,
        matched,
        quantity,
        unit,
        stock,
    };
}

const newId = () => `wamid.tes-${randomUUID()}`;

function msg(id, from, text, { type = 'text' } = {}) {
    return {
        message: {
            id,
            timestamp: String(Math.floor(Date.now() / 1000)),
            type,
            from,
            ...(type === 'text' ? { text: { body: text } } : {}),
            kapso: { direction: 'inbound' },
        },
        conversation: { id: 'conv-tes', phone_number: from, phone_number_id: PHONE_ID },
        is_new_conversation: false,
        phone_number_id: PHONE_ID,
    };
}

const sign = (raw, secret = SECRET) => createHmac('sha256', secret).update(raw).digest('hex');

function send(payload, { url = app.url, event = 'whatsapp.message.received', signature, signedBody } = {}) {
    const raw = JSON.stringify(payload);
    const sig = signature === undefined ? sign(signedBody ?? raw) : signature;
    return fetch(url, {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
            ...(event ? { 'x-webhook-event': event } : {}),
            ...(sig !== null ? { 'x-webhook-signature': sig } : {}),
        },
        body: raw,
    });
}

// Kirim satu pesan teks dari pemilik dan kembalikan teks balasan terakhir (atau null).
async function say(text, { id = newId(), from = OWNER } = {}) {
    const before = kapsoSends.length;
    const res = await send(msg(id, from, text));
    assert.equal(res.status, 200);
    return kapsoSends.length > before ? kapsoSends.at(-1).body.text.body : null;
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

async function expectProblem(res, status, code) {
    assert.equal(res.status, status);
    assert.match(res.headers.get('content-type') || '', /application\/problem\+json/);
    const body = await res.json();
    assert.equal(body.code, code);
    return body;
}

const SALE_TEXT = 'ambil 5 bal basreng Mitra Dummy Toko 01';
const saleResponse = () => ({
    status: 200,
    body: aiBody('catat_penjualan', {
        items: [aiItem(basreng, { quantity: 5, unit: 'bal' })],
        partner: 'Mitra Dummy Toko 01',
    }),
});

async function createDraft() {
    aiQueue.push(saleResponse());
    const reply = await say(SALE_TEXT);
    assert.match(reply, /Ringkasan penjualan/);
    aiCalls.length = 0;
    return reply;
}

test('webhook tanpa tanda tangan sah ditolak 403 FORBIDDEN tanpa diteruskan', async () => {
    const start = await counts();
    const payload = msg(newId(), OWNER, 'stok basreng');
    await expectProblem(await send(payload, { signature: null }), 403, 'FORBIDDEN');
    await expectProblem(await send(payload, { signature: 'abc123' }), 403, 'FORBIDDEN');
    await expectProblem(await send(payload, { signature: sign(JSON.stringify(payload), 'secret-lain') }), 403, 'FORBIDDEN');
    await expectProblem(await send(payload, { signedBody: JSON.stringify(msg(newId(), OWNER, 'lain')) }), 403, 'FORBIDDEN');
    await expectProblem(await send(payload, { url: emptySecretApp.url, signature: sign(JSON.stringify(payload), '') }),
        403, 'FORBIDDEN');
    assert.equal(aiCalls.length, 0);
    assert.equal(kapsoSends.length, 0);
    assert.deepEqual(await counts(), start);
});

test('pengirim di luar whitelist dijawab 200 tanpa diteruskan ke ai-service dan tanpa balasan', async () => {
    const start = await counts();
    const res = await send(msg(newId(), STRANGER, SALE_TEXT));
    assert.equal(res.status, 200);
    const noPhone = msg(newId(), '', SALE_TEXT);
    noPhone.conversation.phone_number = '';
    assert.equal((await send(noPhone)).status, 200);
    assert.equal(aiCalls.length, 0);
    assert.equal(kapsoSends.length, 0);
    assert.deepEqual(await counts(), start);
});

test('pesan pemilik diteruskan ke ai-service dan ringkasan dikirim balik tanpa menulis DB', async () => {
    const start = await counts();
    const id = newId();
    aiQueue.push(saleResponse());
    const res = await send(msg(id, OWNER, SALE_TEXT));
    assert.equal(res.status, 200);

    assert.equal(aiCalls.length, 1);
    assert.deepEqual(Object.keys(aiCalls[0]).sort(), ['business_date', 'message_id', 'text']);
    assert.equal(aiCalls[0].message_id, id);
    assert.equal(aiCalls[0].text, SALE_TEXT);
    assert.match(aiCalls[0].business_date, /^\d{4}-\d{2}-\d{2}$/);

    assert.equal(kapsoSends.length, 1);
    const sent = kapsoSends[0];
    assert.equal(sent.headers['x-api-key'], 'tes-key');
    assert.equal(sent.body.to, OWNER);
    assert.equal(sent.body.messaging_product, 'whatsapp');
    const text = sent.body.text.body;
    for (const part of ['Ringkasan penjualan', 'Basreng 5 bal', 'stok sekarang 50 bal',
        'Penerima: Mitra Dummy Toko 01', 'Balas YA']) {
        assert.ok(text.includes(part), `balasan tidak memuat "${part}": ${text}`);
    }
    assert.deepEqual(await counts(), start);

    assert.match(await say('batal'), /Dibatalkan/);
});

test('YA setelah ringkasan: simpan belum aktif (menunggu FS-06), tidak ada data berubah, draf dihapus', async () => {
    const start = await counts();
    await createDraft();
    const reply = await say('YA');
    assert.match(reply, /belum aktif/);
    assert.match(reply, /web/);
    assert.equal(aiCalls.length, 0);
    assert.deepEqual(await counts(), start);
    assert.equal((await client.query('SELECT stock FROM products WHERE id = $1', [basreng.id])).rows[0].stock, 50);

    // Draf sudah dihapus: ya berikutnya diperlakukan sebagai pesan baru ke ai-service.
    await say('ya');
    assert.equal(aiCalls.length, 1);
    assert.deepEqual(await counts(), start);
});

test('BATAL menghapus draf; teks lain saat draf aktif meminta YA/BATAL dan draf tetap ada', async () => {
    const start = await counts();
    await createDraft();
    assert.match(await say('hmm gimana ya'), /Balas YA untuk simpan atau BATAL/);
    assert.equal(aiCalls.length, 0);
    assert.match(await say('Batal.'), /Dibatalkan/);
    assert.equal(aiCalls.length, 0);
    await say('ya');
    assert.equal(aiCalls.length, 1, 'setelah batal tidak ada draf lagi');
    assert.deepEqual(await counts(), start);
});

test('draf lebih dari 10 menit kedaluwarsa dan tidak disimpan', async () => {
    const start = await counts();
    await createDraft();
    clock += 10 * 60 * 1000 + 1;
    assert.match(await say('ya'), /kedaluwarsa/);
    assert.equal(aiCalls.length, 0);
    assert.deepEqual(await counts(), start);
    await say('ya');
    assert.equal(aiCalls.length, 1, 'draf kedaluwarsa sudah dihapus');
});

test('cek_stok dijawab dari PostgreSQL, bukan dari angka ai-service', async () => {
    const start = await counts();
    aiQueue.push({ status: 200, body: aiBody('cek_stok', { items: [aiItem(basreng, { stock: 999 })] }) });
    const reply = await say('stok basreng');
    assert.match(reply, /Basreng: 50 bal/);
    assert.ok(!reply.includes('999'));

    aiQueue.push({ status: 200, body: aiBody('cek_stok') });
    const all = await say('stok semua');
    const { rows } = await client.query('SELECT name, stock, unit FROM products WHERE active ORDER BY name');
    assert.equal(rows.length, 5);
    for (const r of rows) assert.ok(all.includes(`${r.name}: ${r.stock} ${r.unit}`), `tidak ada ${r.name}: ${all}`);

    aiQueue.push({ status: 200, body: aiBody('cek_stok', {
        items: [aiItem(null, { matched: false, raw: 'seblak' })],
    }) });
    assert.match(await say('stok seblak'), /seblak.*tidak dikenal|tidak dikenal.*seblak/);
    assert.deepEqual(await counts(), start);
});

test('di luar konteks, produk/mitra tidak dikenal, data kurang, dan stok kurang dibalas sopan tanpa menulis', async () => {
    const start = await counts();
    aiQueue.push({ status: 200, body: aiBody('di_luar_konteks') });
    assert.match(await say('barang masuk 10 bal'), /hanya untuk cek stok dan catat penjualan/);

    aiQueue.push({ status: 200, body: aiBody('catat_penjualan', {
        items: [aiItem(null, { matched: false, raw: 'seblak', quantity: 3 })],
        partner: 'Mitra Dummy Toko 01',
    }) });
    const unknown = await say('ambil 3 seblak Mitra Dummy Toko 01');
    assert.match(unknown, /seblak/);
    assert.match(unknown, /tidak dikenal/);

    aiQueue.push({ status: 200, body: aiBody('catat_penjualan', {
        items: [aiItem(basreng, { quantity: 5, unit: 'bal' })],
        missing: ['penerima'],
    }) });
    assert.match(await say('ambil 5 bal basreng'), /belum lengkap.*ke siapa/);

    aiQueue.push({ status: 200, body: aiBody('catat_penjualan', {
        items: [aiItem(basreng, { quantity: 5, unit: 'bal' })],
        partner: 'toko B',
    }) });
    assert.match(await say('ambil 5 bal basreng toko B'), /Mitra "toko B" tidak ditemukan/);

    aiQueue.push({ status: 200, body: aiBody('catat_penjualan', {
        items: [aiItem(kacang, { quantity: 1, unit: 'pak' })],
    }) });
    assert.match(await say('jual 1 pak kacang atom langsung'), /tinggal 0 pak/);

    aiQueue.push({ status: 200, body: aiBody('catat_penjualan', {
        items: [aiItem(basreng, { quantity: 2.5, unit: 'bal' })],
    }) });
    assert.match(await say('jual 2,5 bal basreng langsung'), /bilangan bulat/);

    aiQueue.push({ status: 200, body: aiBody('catat_penjualan', {
        items: [aiItem(basreng, { quantity: 2, unit: 'pak' })],
    }) });
    assert.match(await say('jual 2 pak basreng langsung'), /tidak sesuai katalog/);

    aiQueue.push({ status: 200, body: aiBody('catat_penjualan', {
        items: [aiItem(basreng, { quantity: 2 }), aiItem(basreng, { quantity: 3 })],
    }) });
    assert.match(await say('jual 2 basreng dan 3 basreng langsung'), /lebih dari sekali/);

    // Tidak ada satu pun yang membuat draf: ya berikutnya diteruskan ke ai-service.
    aiCalls.length = 0;
    await say('ya');
    assert.equal(aiCalls.length, 1);
    assert.deepEqual(await counts(), start);
});

test('pengiriman ulang webhook yang sama tidak menggandakan efek; batch diproses semua', async () => {
    const start = await counts();
    const payload = msg(newId(), OWNER, SALE_TEXT);
    aiQueue.push(saleResponse());
    assert.equal((await send(payload)).status, 200);
    assert.equal((await send(payload)).status, 200);
    assert.equal(aiCalls.length, 1);
    assert.equal(kapsoSends.length, 1);

    const yaPayload = msg(newId(), OWNER, 'ya');
    await send(yaPayload);
    await send(yaPayload);
    assert.equal(kapsoSends.length, 2);
    assert.match(kapsoSends[1].body.text.body, /belum aktif/);
    assert.equal(aiCalls.length, 1);

    aiQueue.push({ status: 200, body: aiBody('di_luar_konteks') });
    aiQueue.push({ status: 200, body: aiBody('di_luar_konteks') });
    const a = msg(newId(), OWNER, 'halo');
    const b = msg(newId(), OWNER, 'apa kabar');
    assert.equal((await send({ type: 'whatsapp.message.received', batch: true, data: [a, b] })).status, 200);
    assert.equal(aiCalls.length, 3);
    assert.equal(kapsoSends.length, 4);
    assert.deepEqual(await counts(), start);
});

test('ai-service gagal atau jawabannya di luar kontrak: balasan gangguan, 200, tanpa menulis', async () => {
    const start = await counts();
    aiQueue.push({ status: 503, body: { type: 'about:blank', title: 'Service Unavailable', status: 503, code: 'AI_UNAVAILABLE' } });
    assert.match(await say('stok basreng'), /gangguan/);
    aiQueue.push({ status: 200, body: aiBody('lainnya') });
    assert.match(await say('stok basreng'), /gangguan/);
    assert.equal(aiCalls.length, 2);
    assert.deepEqual(await counts(), start);
});

test('/start, tanya_profil, event lain, dan pesan bukan teks', async () => {
    const start = await counts();
    assert.match(await say('/start'), /Halo/);
    assert.equal(aiCalls.length, 0);

    aiQueue.push({ status: 200, body: aiBody('tanya_profil', { answer: 'Toko buka jam 08.00.' }) });
    assert.equal(await say('jam buka?'), 'Toko buka jam 08.00.');

    const sentEvent = await send(msg(newId(), OWNER, 'stok basreng'), { event: 'whatsapp.message.sent' });
    assert.equal(sentEvent.status, 200);
    const image = await send(msg(newId(), OWNER, '', { type: 'image' }));
    assert.equal(image.status, 200);
    assert.equal(aiCalls.length, 1);
    assert.equal(kapsoSends.length, 2);
    assert.deepEqual(await counts(), start);
});
