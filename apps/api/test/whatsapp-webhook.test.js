// Membuktikan gerbang webhook WhatsApp FS-08 (kontrak §12, PRD FR-16):
// webhook tanpa tanda tangan sah ditolak, pengirim di luar whitelist tidak diteruskan,
// setiap panggilan ai-service membawa X-Internal-Key, ai-service mati dibalas layanan AI belum
// tersedia tanpa menulis, cek stok memakai stok dari ai-service, mitra dicocokkan ternormalisasi,
// penjualan dan barang masuk tersimpan tepat sekali hanya setelah YA (kunci UUIDv5 dari message_id) lewat
// jalur simpan yang sama dengan POST /sales dan POST /stock-in, pengiriman ulang tidak menggandakan efek,
// dan mentioned_date dari ai-service menahan tulis untuk tanggal selain business_date.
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
import { messageIdempotencyKey } from '../src/bot/idempotency-key.js';
import { businessDateToday } from '../src/utils/business-date.js';
import { createSalePreviewStore } from '../src/utils/sale-preview.js';
import { connect } from './helpers/db.js';

const SECRET = 'tes-secret';
const OWNER = '6280000000001'; // nomor palsu
const STRANGER = '6289999999999'; // nomor palsu
const PHONE_ID = 'tes-phone';
const INTERNAL_KEY = 'tes-internal-key';

let prisma, client, app, emptySecretApp, fakeAi, fakeKapso, basreng, kacang, kerupuk, adminId;
let clock = Date.now();
const aiCalls = [];
const aiQueue = [];
const kapsoSends = [];
// Kumulatif lintas tes (tidak dikosongkan beforeEach) untuk membuktikan header X-Internal-Key.
const aiCallsAll = [];
const aiKeysAll = [];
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
    const server = http.createServer(async (req, res) => {
        const body = await readJson(req);
        if (req.method !== 'POST' || req.url !== '/internal/interpret') {
            res.writeHead(404).end();
            return;
        }
        aiCalls.push(body);
        aiCallsAll.push(body);
        aiKeysAll.push(req.headers['x-internal-key']);
        const next = aiQueue.shift() ?? {};
        // { delayMs } menunda jawaban untuk menguji timeout.
        if (next.delayMs) await new Promise((resolve) => setTimeout(resolve, next.delayMs));
        const status = next.status ?? 200;
        const reply = next.body ?? aiBody('di_luar_konteks');
        if (!res.destroyed) res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(reply));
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

async function startApp(config, { memory = createBotMemory({ now: () => clock }), salePreviews } = {}) {
    const server = createApp({ prisma, bot: { config, memory }, salePreviews }).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    extraServers.push(server);
    return { server, memory, url: `http://127.0.0.1:${server.address().port}/api/v1/webhooks/whatsapp` };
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
        aiInternalKey: INTERNAL_KEY,
        ownerUsers: new Map([[OWNER, 'admin']]),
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
    const { rows } = await client.query(`SELECT id, name, stock FROM products WHERE name IN ('Basreng', 'Kacang Atom', 'Kerupuk')`);
    basreng = rows.find((r) => r.name === 'Basreng');
    kacang = rows.find((r) => r.name === 'Kacang Atom');
    kerupuk = rows.find((r) => r.name === 'Kerupuk');
    assert.equal(basreng.stock, 50);
    assert.equal(kacang.stock, 0);
    adminId = (await client.query(`SELECT id FROM users WHERE username = 'admin'`)).rows[0].id;
});

after(async () => {
    for (const s of [...extraServers, fakeAi.server, fakeKapso.server]) {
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

// mentioned_date absen bila tidak diberikan (ai-service lama), supaya pindai teks cadangan ikut teruji.
function aiBody(intent, { items = [], partner = null, missing = [], answer = null, mentioned } = {}) {
    return {
        intent, items, partner_name_raw: partner, missing_fields: missing, answer_text: answer,
        ...(mentioned === undefined ? {} : { mentioned_date: mentioned }),
    };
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
async function say(text, { id = newId(), from = OWNER, url = app.url } = {}) {
    const before = kapsoSends.length;
    const res = await send(msg(id, from, text), { url });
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
    const id = newId();
    const reply = await say(SALE_TEXT, { id });
    assert.match(reply, /Ringkasan penjualan/);
    aiCalls.length = 0;
    return { reply, id };
}

const stockInResponse = ({ quantity = 20, unit = 'bal', items } = {}) => ({
    status: 200,
    body: aiBody('catat_barang_masuk', { items: items ?? [aiItem(basreng, { quantity, unit })] }),
});

const basrengStock = async () =>
    (await client.query('SELECT stock FROM products WHERE id = $1', [basreng.id])).rows[0].stock;

// Tidak ada draf tersisa: "ya" berikutnya diteruskan ke ai-service sebagai pesan baru.
async function expectNoDraft(url = app.url) {
    aiCalls.length = 0;
    await say('ya', { url });
    assert.equal(aiCalls.length, 1, 'masih ada draf aktif');
    aiCalls.length = 0;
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
    for (const part of ['Ringkasan penjualan', 'Basreng 5 bal × Rp14.000 (harga mitra) = Rp70.000, stok 50 → 45 bal',
        'Penerima: Mitra Dummy Toko 01', 'Total bersih: Rp70.000', 'Balas YA']) {
        assert.ok(text.includes(part), `balasan tidak memuat "${part}": ${text}`);
    }
    assert.deepEqual(await counts(), start);

    assert.match(await say('batal'), /Dibatalkan/);
});

// Penjualan lewat bot memakai Kerupuk dan Keripik Singkong Balado supaya stok Basreng (dipakai tes
// barang masuk) tetap 50.
test('catat_penjualan: ringkasan berisi harga dan total, YA membukukan tepat satu penjualan lewat jalur POST /sales', async () => {
    const start = await counts();
    const today = businessDateToday().ymd;
    const { rows: [kerupuk] } = await client.query(`SELECT id, name FROM products WHERE name = 'Kerupuk'`);
    const { rows: [balado] } = await client.query(`SELECT id, name FROM products WHERE name = 'Keripik Singkong Balado'`);
    const { rows: [partner] } = await client.query(`SELECT id FROM partners WHERE name = 'Mitra Dummy Sales 01'`);
    const id = newId();
    const text = 'ambil 3 bal kerupuk dan 2 pak keripik singkong balado Mitra Dummy Sales 01';
    const response = () => ({ status: 200, body: aiBody('catat_penjualan', {
        items: [aiItem(kerupuk, { quantity: 3, unit: 'bal' }), aiItem(balado, { quantity: 2, unit: 'pak' })],
        partner: 'Mitra Dummy Sales 01',
        mentioned: today,
    }) });
    aiQueue.push(response());
    const summary = await say(text, { id });
    for (const part of ['Ringkasan penjualan (belum disimpan)',
        '- Kerupuk 3 bal × Rp10.000 (harga normal) = Rp30.000, stok 40 → 37 bal',
        '- Keripik Singkong Balado 2 pak × Rp11.500 (harga mitra) = Rp23.000, stok 30 → 28 pak',
        'Penerima: Mitra Dummy Sales 01', `Tanggal: ${today}`, 'Total bersih: Rp53.000', 'Balas YA']) {
        assert.ok(summary.includes(part), `ringkasan tidak memuat "${part}": ${summary}`);
    }
    assert.ok(!/laba/i.test(summary), summary);
    assert.deepEqual(await counts(), start);

    // Draf bot sama dengan pratinjau dashboard POST /sales/calculate-preview untuk SaleDraft yang sama.
    const apiBase = app.url.replace('/webhooks/whatsapp', '');
    const login = await fetch(`${apiBase}/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: 'admin', password: process.env.SEED_ADMIN_PASSWORD }),
    });
    assert.equal(login.status, 200);
    const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
    const dashRes = await fetch(`${apiBase}/sales/calculate-preview`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({
            transaction_date: today,
            buyer: { type: 'partner', partner_id: partner.id },
            items: [
                { product_id: kerupuk.id, quantity: 3, price_mode: 'auto' },
                { product_id: balado.id, quantity: 2, price_mode: 'auto' },
            ],
        }),
    });
    const dash = await dashRes.json();
    assert.equal(dashRes.status, 200, JSON.stringify(dash));
    const draft = app.memory.getDraft(OWNER);
    assert.equal(draft.kind, 'penjualan');
    assert.equal(draft.idempotency_key, messageIdempotencyKey(id));
    assert.equal(draft.recorded_by.id, adminId);
    const strip = ({ preview_token, expires_at, ...rest }) => rest;
    assert.deepEqual(strip(draft.preview), strip(dash));
    assert.equal(dash.totals.net_sales, '53000');
    assert.equal(dash.totals.profit, '14000');
    assert.deepEqual(await counts(), start);

    const reply = await say('YA');
    const m = reply.match(/^Penjualan tersimpan: (TRX-\d{3})\.\nSisa stok: Kerupuk 37 bal, Keripik Singkong Balado 28 pak\.\nLaba: Rp14\.000\.$/);
    assert.ok(m, reply);
    assert.equal(aiCalls.length, 1);
    assert.deepEqual(await counts(), {
        transactions: start.transactions + 1,
        items: start.items + 2,
        movements: start.movements + 2,
        idempotency: start.idempotency + 1,
        stock_total: start.stock_total - 5,
    });
    const { rows: [trx] } = await client.query(
        `SELECT id, type, channel, recorded_by, partner_id, to_char(date, 'YYYY-MM-DD') AS date
         FROM transactions WHERE number = $1`, [m[1]]);
    assert.deepEqual({ ...trx, id: undefined }, {
        id: undefined, type: 'penjualan', channel: 'whatsapp', recorded_by: adminId, partner_id: partner.id, date: today,
    });
    const { rows: items } = await client.query(
        `SELECT product_id, quantity, sale_price::text AS sale_price, price_source FROM transaction_items
         WHERE transaction_id = $1 ORDER BY product_name`, [trx.id]);
    assert.deepEqual(items, [
        { product_id: balado.id, quantity: 2, sale_price: '11500', price_source: 'mitra' },
        { product_id: kerupuk.id, quantity: 3, sale_price: '10000', price_source: 'normal' },
    ]);
    const { rows: moves } = await client.query(
        `SELECT i.product_id, m.direction, m.quantity, m.stock_before, m.stock_after, m.created_by
         FROM stock_movements m JOIN transaction_items i ON i.id = m.transaction_item_id
         WHERE m.transaction_id = $1 ORDER BY i.product_name`, [trx.id]);
    assert.deepEqual(moves, [
        { product_id: balado.id, direction: 'out', quantity: 2, stock_before: 30, stock_after: 28, created_by: adminId },
        { product_id: kerupuk.id, direction: 'out', quantity: 3, stock_before: 40, stock_after: 37, created_by: adminId },
    ]);
    const { rows: idem } = await client.query(
        `SELECT user_id, response_status, response_body FROM idempotency_requests
         WHERE operation = 'sales:whatsapp' AND request_key = $1`, [messageIdempotencyKey(id)]);
    assert.equal(idem.length, 1);
    assert.equal(idem[0].user_id, adminId);
    assert.equal(idem[0].response_status, 201);
    assert.equal(idem[0].response_body.number, m[1]);
    assert.equal(idem[0].response_body.channel, 'whatsapp');
    assert.deepEqual(idem[0].response_body.totals, dash.totals);

    // YA kedua: tidak ada draf lagi, diteruskan ke ai-service (di luar konteks) dan tidak menulis.
    const afterBooking = await counts();
    await expectNoDraft();
    assert.deepEqual(await counts(), afterBooking);

    // BSP mengirim ulang pesan asli ke proses yang sama: dibuang, tidak dibalas.
    const before = kapsoSends.length;
    assert.equal((await send(msg(id, OWNER, text))).status, 200);
    assert.equal(aiCalls.length, 0);
    assert.equal(kapsoSends.length, before);

    // Setelah restart (memori baru) pesan yang sama langsung dijawab hasil lama, tanpa draf baru.
    const restarted = await startApp(botConfig());
    aiQueue.push(response());
    assert.equal(await say(text, { id, url: restarted.url }), reply);
    await expectNoDraft(restarted.url);
    assert.deepEqual(await counts(), afterBooking);
});

test('catat_penjualan tanpa perubahan data: nomor tanpa admin dan harga jual belum ada', async () => {
    const start = await counts();
    for (const ownerUsers of [new Map(), new Map([[OWNER, 'tidak-ada']])]) {
        const unmapped = await startApp(botConfig({ ownerUsers }));
        aiQueue.push(saleResponse());
        const reply = await say(SALE_TEXT, { url: unmapped.url });
        assert.match(reply, /belum terikat/);
        assert.match(reply, /web/);
        await expectNoDraft(unmapped.url);
    }

    const { rows: [makaroni] } = await client.query(`SELECT id, name FROM products WHERE name = 'Makaroni Pedas'`);
    aiQueue.push({ status: 200, body: aiBody('catat_penjualan', {
        items: [aiItem(makaroni, { quantity: 1, unit: 'toples' })],
    }) });
    const noPrice = await say('jual 1 toples makaroni pedas langsung');
    assert.match(noPrice, /Harga jual Makaroni Pedas belum tersedia/);
    assert.match(noPrice, /web/);
    await expectNoDraft();
    assert.deepEqual(await counts(), start);
});

test('catat_penjualan: pratinjau kedaluwarsa, harga berubah, atau stok habis sebelum YA tidak menulis', async () => {
    const start = await counts();
    let previewClock = Date.now();
    const previewApp = await startApp(botConfig(), { salePreviews: createSalePreviewStore({ now: () => previewClock }) });
    const { url } = previewApp;
    const { rows: [toko] } = await client.query(`SELECT id FROM partners WHERE name = 'Mitra Dummy Toko 01'`);

    // Token pratinjau lewat 10 menit sementara draf belum (jam terpisah).
    aiQueue.push(saleResponse());
    assert.match(await say(SALE_TEXT, { url }), /Ringkasan penjualan/);
    previewClock += 10 * 60 * 1000 + 1;
    const expired = await say('ya', { url });
    assert.match(expired, /kedaluwarsa/);
    assert.match(expired, /Kirim ulang/);
    await expectNoDraft(url);

    aiQueue.push(saleResponse());
    assert.match(await say(SALE_TEXT, { url }), /Ringkasan penjualan/);
    await client.query('UPDATE partner_prices SET sale_price = 15000 WHERE partner_id = $1 AND product_id = $2',
        [toko.id, basreng.id]);
    try {
        const changed = await say('ya', { url });
        assert.match(changed, /Harga atau stok berubah/);
        assert.match(changed, /Kirim ulang/);
    } finally {
        await client.query('UPDATE partner_prices SET sale_price = 14000 WHERE partner_id = $1 AND product_id = $2',
            [toko.id, basreng.id]);
    }
    await expectNoDraft(url);

    aiQueue.push(saleResponse());
    assert.match(await say(SALE_TEXT, { url }), /Ringkasan penjualan/);
    await client.query('UPDATE products SET stock = 3 WHERE id = $1', [basreng.id]);
    try {
        const short = await say('ya', { url });
        assert.match(short, /Stok tidak cukup: Stok Basreng tersisa 3 bal/);
        assert.match(short, /web/);
    } finally {
        await client.query('UPDATE products SET stock = 50 WHERE id = $1', [basreng.id]);
    }
    await expectNoDraft(url);
    assert.deepEqual(await counts(), start);
});

test('mentioned_date: tanggal lain menahan tulis kedua intent, hari ini lanjut, null memakai pindai teks, nilai tidak sah = AI belum tersedia', async (t) => {
    t.mock.method(console, 'warn', () => {});
    const start = await counts();
    const today = businessDateToday().ymd;
    const cases = [
        { label: /^Penjualan lewat bot hanya untuk tanggal hari ini/, response: saleResponse, text: SALE_TEXT,
            summary: /Ringkasan penjualan/ },
        { label: /^Barang masuk lewat bot hanya untuk tanggal hari ini/, response: stockInResponse,
            text: 'masuk 20 bal basreng dari pabrik', summary: /Ringkasan barang masuk/ },
    ];
    for (const { label, response, text, summary } of cases) {
        const withDate = (mentioned) => {
            const r = response();
            r.body.mentioned_date = mentioned;
            return r;
        };
        aiQueue.push(withDate('2020-01-01'));
        const blocked = await say(text);
        assert.match(blocked, label);
        assert.match(blocked, /web/);
        await expectNoDraft();

        aiQueue.push(withDate(today));
        assert.match(await say(text), summary);
        assert.match(await say('batal'), /Dibatalkan/);

        aiQueue.push(withDate(null));
        assert.match(await say(`kemarin ${text}`), label);
        await expectNoDraft();

        aiQueue.push(withDate(null));
        assert.match(await say(text), summary);
        assert.match(await say('batal'), /Dibatalkan/);

        for (const invalid of ['2026-02-30', '10/12/2026', '', 20261210]) {
            aiQueue.push(withDate(invalid));
            assert.match(await say(text), /Layanan AI belum tersedia/, String(invalid));
        }
        await expectNoDraft();
    }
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

test('klarifikasi harga kedaluwarsa tidak menolak penjualan baru yang lengkap', async () => {
    aiQueue.push(saleResponse());
    assert.match(await say(SALE_TEXT + ' potong 2 ribu'), /per satuan/);
    clock += 600001;
    aiQueue.push(saleResponse());
    const summary = await say(SALE_TEXT);
    assert.match(summary, /Ringkasan penjualan/);
    assert.match(await say('batal'), /Dibatalkan/);
    // Jawaban yang bukan penjualan lengkap tetap diberi tahu bahwa rinciannya kedaluwarsa.
    aiQueue.push(saleResponse());
    await say(SALE_TEXT + ' potong 2 ribu');
    clock += 600001;
    assert.match(await say('per bal'), /Rincian harga kedaluwarsa/);
    await expectNoDraft();
});

test('cek_stok memakai stok dari ai-service', async () => {
    const start = await counts();
    aiQueue.push({ status: 200, body: aiBody('cek_stok', { items: [aiItem(basreng, { stock: 999 })] }) });
    const reply = await say('stok basreng');
    assert.match(reply, /Basreng: 999 bal/);
    assert.ok(!reply.includes(': 50 '));

    // Stok di luar kontrak (tidak ada / bukan bilangan bulat >= 0) diperlakukan sebagai AI tidak tersedia.
    aiQueue.push({ status: 200, body: aiBody('cek_stok', { items: [aiItem(basreng, { stock: null })] }) });
    assert.match(await say('stok basreng'), /Layanan AI belum tersedia/);

    // Daftar penuh dari ai-service dipakai apa adanya.
    const { rows: products } = await client.query('SELECT id, name, unit FROM products WHERE active ORDER BY name');
    const fullItems = products.map((p, i) => aiItem(p, { stock: 100 + i }));
    aiQueue.push({ status: 200, body: aiBody('cek_stok', { items: fullItems }) });
    const full = await say('stok semua dong');
    products.forEach((p, i) => assert.ok(full.includes(`${p.name}: ${100 + i} ${p.unit}`), `tidak ada ${p.name}: ${full}`));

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
    assert.match(await say('rekap minggu ini'), /untuk cek stok, catat penjualan, catat barang masuk, dan rekap/);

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

    const batalPayload = msg(newId(), OWNER, 'batal');
    await send(batalPayload);
    await send(batalPayload);
    assert.equal(kapsoSends.length, 2);
    assert.match(kapsoSends[1].body.text.body, /Dibatalkan/);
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

test('ai-service mati, timeout, 5xx, atau di luar kontrak: layanan AI belum tersedia, log 503 AI_UNAVAILABLE, tanpa menulis', async (t) => {
    const warn = t.mock.method(console, 'warn', () => {});
    const start = await counts();
    aiQueue.push({ status: 503, body: { type: 'about:blank', title: 'Service Unavailable', status: 503, code: 'AI_UNAVAILABLE' } });
    assert.match(await say('stok basreng'), /Layanan AI belum tersedia/);
    aiQueue.push({ status: 200, body: aiBody('lainnya') });
    assert.match(await say('stok basreng'), /Layanan AI belum tersedia/);
    assert.equal(aiCalls.length, 2);

    const slowApp = await startApp(botConfig({ aiTimeoutMs: 200 }));
    aiQueue.push({ delayMs: 800, body: stockInResponse().body });
    assert.match(await say('masuk 20 bal basreng', { url: slowApp.url }), /Layanan AI belum tersedia/);

    const closed = http.createServer();
    const closedUrl = await listen(closed);
    await new Promise((resolve) => closed.close(resolve));
    const downApp = await startApp(botConfig({ aiServiceUrl: closedUrl }));
    assert.match(await say('masuk 20 bal basreng', { url: downApp.url }), /Layanan AI belum tersedia/);

    const logged = warn.mock.calls.filter((c) => String(c.arguments[0]).includes('503 AI_UNAVAILABLE'));
    assert.equal(logged.length, 4);
    assert.ok(logged.every((c) => !String(c.arguments[0]).includes(OWNER)), 'log tidak boleh memuat nomor');
    // Jawaban timeout yang terlambat tidak membuat draf.
    await new Promise((resolve) => setTimeout(resolve, 700));
    await expectNoDraft(slowApp.url);
    assert.deepEqual(await counts(), start);
});

test('AI_SERVICE_INTERNAL_KEY kosong: pesan tidak diteruskan, layanan AI belum tersedia, tanpa menulis', async (t) => {
    t.mock.method(console, 'warn', () => {});
    const start = await counts();
    const noKeyApp = await startApp(botConfig({ aiInternalKey: '' }));
    assert.match(await say('stok basreng', { url: noKeyApp.url }), /Layanan AI belum tersedia/);
    assert.equal(aiCalls.length, 0);
    assert.deepEqual(await counts(), start);
});

test('mitra dicocokkan setelah trim dan tanpa beda kapital; nama lain tidak ditebak', async () => {
    const start = await counts();
    const saleWith = (partner) => ({ status: 200, body: aiBody('catat_penjualan', {
        items: [aiItem(basreng, { quantity: 5, unit: 'bal' })],
        partner,
    }) });
    aiQueue.push(saleWith('  mitra dummy TOKO 01 '));
    assert.match(await say('ambil 5 bal basreng mitra dummy TOKO 01'), /Penerima: Mitra Dummy Toko 01/);
    assert.match(await say('batal'), /Dibatalkan/);
    for (const raw of ['Mitra Dummy', 'mitra_dummy toko 01', 'Mitra Dummy Toko 0%']) {
        aiQueue.push(saleWith(raw));
        assert.match(await say(`ambil 5 bal basreng ${raw}`), new RegExp(`Mitra "${raw}" tidak ditemukan`));
    }
    await expectNoDraft();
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

// Barang masuk lewat bot (kontrak §12 butir 4–6). Dijalankan setelah tes penjualan karena mengubah stok Basreng.
test('catat_barang_masuk: ringkasan lalu YA membukukan tepat satu barang masuk lewat jalur POST /stock-in', async () => {
    const start = await counts();
    const today = businessDateToday().ymd;
    const id = newId();
    aiQueue.push(stockInResponse());
    const summary = await say('masuk 20 bal basreng dari pabrik', { id });
    for (const part of ['Ringkasan barang masuk', 'Basreng 20 bal', '50', '70', 'Sumber: pabrik', `Tanggal: ${today}`, 'Balas YA']) {
        assert.ok(summary.includes(part), `ringkasan tidak memuat "${part}": ${summary}`);
    }
    assert.deepEqual(await counts(), start);

    const reply = await say('YA');
    const m = reply.match(/^Barang masuk tersimpan: (BM-\d{3})\.\nStok terbaru:\n- Basreng: 70 bal$/);
    assert.ok(m, reply);
    assert.deepEqual(await counts(), {
        transactions: start.transactions + 1,
        items: start.items + 1,
        movements: start.movements + 1,
        idempotency: start.idempotency + 1,
        stock_total: start.stock_total + 20,
    });
    const { rows: [trx] } = await client.query(
        `SELECT id, number, type, stock_in_source, channel, recorded_by, to_char(date, 'YYYY-MM-DD') AS date
         FROM transactions WHERE number = $1`, [m[1]]);
    assert.deepEqual({ ...trx, id: undefined }, {
        id: undefined, number: m[1], type: 'barang_masuk', stock_in_source: 'pabrik', channel: 'whatsapp',
        recorded_by: adminId, date: today,
    });
    const { rows: items } = await client.query(
        `SELECT i.product_id, i.quantity, i.unit, i.purchase_price, p.purchase_price AS catalog_price
         FROM transaction_items i JOIN products p ON p.id = i.product_id WHERE i.transaction_id = $1`, [trx.id]);
    assert.equal(items.length, 1);
    assert.equal(items[0].product_id, basreng.id);
    assert.equal(items[0].quantity, 20);
    assert.equal(items[0].unit, 'bal');
    assert.equal(items[0].purchase_price, items[0].catalog_price);
    const { rows: moves } = await client.query(
        'SELECT direction, quantity, stock_before, stock_after, created_by FROM stock_movements WHERE transaction_id = $1',
        [trx.id]);
    assert.deepEqual(moves, [{ direction: 'in', quantity: 20, stock_before: 50, stock_after: 70, created_by: adminId }]);
    const { rows: idem } = await client.query(
        `SELECT user_id FROM idempotency_requests WHERE operation = 'stock-in:whatsapp' AND request_key = $1`,
        [messageIdempotencyKey(id)]);
    assert.deepEqual(idem, [{ user_id: adminId }]);
    assert.equal(await basrengStock(), 70);

    // YA kedua: tidak ada draf lagi, diteruskan ke ai-service (di luar konteks) dan tidak menulis.
    const afterBooking = await counts();
    await expectNoDraft();
    assert.deepEqual(await counts(), afterBooking);

    // BSP mengirim ulang pesan asli yang sama ke proses yang sama: dibuang, tidak dibalas.
    const before = kapsoSends.length;
    assert.equal((await send(msg(id, OWNER, 'masuk 20 bal basreng dari pabrik'))).status, 200);
    assert.equal(aiCalls.length, 0);
    assert.equal(kapsoSends.length, before);

    // Setelah restart (memori baru) pesan yang sama dan YA hanya memutar ulang hasil lama.
    const restarted = await startApp(botConfig());
    aiQueue.push(stockInResponse());
    assert.match(await say('masuk 20 bal basreng dari pabrik', { id, url: restarted.url }), /Ringkasan barang masuk/);
    assert.equal(await say('ya', { url: restarted.url }), reply);
    assert.deepEqual(await counts(), afterBooking);
    assert.equal(await basrengStock(), 70);
});

test('catat_barang_masuk tanpa perubahan data: tanggal lain, data kurang, jumlah atau satuan salah, nomor tanpa admin', async () => {
    const start = await counts();
    aiQueue.push(stockInResponse());
    const otherDate = await say('kemarin masuk 20 bal basreng');
    assert.match(otherDate, /hanya untuk tanggal hari ini/);
    assert.match(otherDate, /web/);
    await expectNoDraft();

    aiQueue.push({ status: 200, body: aiBody('catat_barang_masuk', {
        items: [aiItem(basreng, { quantity: null, unit: 'bal' })], missing: ['jumlah'],
    }) });
    const incomplete = await say('masuk basreng');
    assert.match(incomplete, /belum lengkap/);
    assert.match(incomplete, /web/);
    await expectNoDraft();

    aiQueue.push(stockInResponse({ items: [aiItem(null, { matched: false, raw: 'seblak', quantity: 3 })] }));
    const unknown = await say('masuk 3 bal seblak');
    assert.match(unknown, /tidak dikenal/);
    assert.match(unknown, /web/);
    await expectNoDraft();

    aiQueue.push(stockInResponse({ quantity: 2.5 }));
    assert.match(await say('masuk 2,5 bal basreng'), /bilangan bulat/);
    await expectNoDraft();

    aiQueue.push(stockInResponse({ unit: 'pak' }));
    assert.match(await say('masuk 20 pak basreng'), /tidak sesuai katalog/);
    await expectNoDraft();

    for (const ownerUsers of [new Map(), new Map([[OWNER, 'tidak-ada']])]) {
        const unmapped = await startApp(botConfig({ ownerUsers }));
        aiQueue.push(stockInResponse());
        assert.match(await say('masuk 20 bal basreng', { url: unmapped.url }), /belum terikat/);
        await expectNoDraft(unmapped.url);
    }
    assert.deepEqual(await counts(), start);
});

test('catat_barang_masuk: BATAL, draf kedaluwarsa, dan produk nonaktif saat YA tidak menulis', async () => {
    const start = await counts();
    aiQueue.push(stockInResponse());
    assert.match(await say('masuk 20 bal basreng'), /Ringkasan barang masuk/);
    const cancelled = await say('BATAL');
    assert.match(cancelled, /Dibatalkan/);
    assert.match(cancelled, /web/);
    await expectNoDraft();

    aiQueue.push(stockInResponse());
    assert.match(await say('masuk 20 bal basreng'), /Ringkasan barang masuk/);
    clock += 10 * 60 * 1000 + 1;
    const expired = await say('ya');
    assert.match(expired, /kedaluwarsa/);
    assert.match(expired, /web/);
    await expectNoDraft();

    aiQueue.push(stockInResponse());
    assert.match(await say('masuk 20 bal basreng'), /Ringkasan barang masuk/);
    await client.query('UPDATE products SET active = false WHERE id = $1', [basreng.id]);
    try {
        assert.match(await say('ya'), /tidak tersimpan/);
    } finally {
        await client.query('UPDATE products SET active = true WHERE id = $1', [basreng.id]);
    }
    await expectNoDraft();
    assert.deepEqual(await counts(), start);
});

// Barang masuk batch (FR-16, kontrak §12 butir 4–6): satu pesan, satu ringkasan, satu transaksi.
const BATCH_TEXT = 'masuk 20 bal basreng, 5 pak kacang atom, sama 10 bal kerupuk dari pabrik';
const batchItems = () => [
    aiItem(basreng, { quantity: 20, unit: 'bal' }),
    aiItem(kacang, { quantity: 5, unit: 'pak' }),
    aiItem(kerupuk, { quantity: 10, unit: 'bal' }),
];
const stocks = async () => Object.fromEntries((await client.query(
    'SELECT id, stock FROM products WHERE id = ANY($1)', [[basreng.id, kacang.id, kerupuk.id]])).rows.map((r) => [r.id, r.stock]));

test('catat_barang_masuk beberapa produk: satu ringkasan, satu transaksi batch, kirim ulang tidak menggandakan stok', async () => {
    const start = await counts();
    const before = await stocks();
    const id = newId();
    aiQueue.push(stockInResponse({ items: batchItems() }));
    const summary = await say(BATCH_TEXT, { id });
    const line = (p, q, unit) => `- ${p.name} ${q} ${unit} (stok ${before[p.id]} → ${before[p.id] + q} ${unit})`;
    assert.equal(summary, [
        'Ringkasan barang masuk (belum disimpan):',
        line(basreng, 20, 'bal'), line(kacang, 5, 'pak'), line(kerupuk, 10, 'bal'),
        'Sumber: pabrik', `Tanggal: ${businessDateToday().ymd}`,
        'Balas YA untuk simpan atau BATAL untuk membatalkan.',
    ].join('\n'));
    assert.deepEqual(await counts(), start);

    const reply = await say('ya');
    const number = reply.match(/^Barang masuk tersimpan: (BM-\d{3})\./)?.[1];
    assert.equal(reply, [
        `Barang masuk tersimpan: ${number}.`, 'Stok terbaru:',
        `- Basreng: ${before[basreng.id] + 20} bal`, `- Kacang Atom: ${before[kacang.id] + 5} pak`,
        `- Kerupuk: ${before[kerupuk.id] + 10} bal`,
    ].join('\n'));
    const booked = await counts();
    assert.deepEqual(booked, {
        transactions: start.transactions + 1,
        items: start.items + 3,
        movements: start.movements + 3,
        idempotency: start.idempotency + 1,
        stock_total: start.stock_total + 35,
    });
    const { rows } = await client.query(
        `SELECT stock_in_source, channel, to_char(date, 'YYYY-MM-DD') AS date FROM transactions WHERE number = $1`, [number]);
    assert.deepEqual(rows, [{ stock_in_source: 'pabrik', channel: 'whatsapp', date: businessDateToday().ymd }]);

    const restarted = await startApp(botConfig());
    aiQueue.push(stockInResponse({ items: batchItems() }));
    await say(BATCH_TEXT, { id, url: restarted.url });
    assert.equal(await say('ya', { url: restarted.url }), reply);
    assert.deepEqual(await counts(), booked);
});

test('catat_barang_masuk: satu item bermasalah menolak seluruh batch tanpa draf dan tanpa tulis', async () => {
    const start = await counts();
    const [good, , other] = batchItems();
    const cases = [
        ['tidak dikenal atau ambigu', [good, aiItem(null, { matched: false, raw: 'seblak', quantity: 3 })], /tidak dikenal: seblak/],
        ['duplikat', [good, other, aiItem(basreng, { quantity: 3, unit: 'bal' })], /Basreng disebut lebih dari sekali/],
        ['satuan', [good, aiItem(kacang, { quantity: 5, unit: 'bal' })], /"bal" untuk Kacang Atom tidak sesuai katalog \(pak\)/],
        ['jumlah nol', [good, aiItem(kacang, { quantity: 0, unit: 'pak' })], /Kacang Atom.*bilangan bulat/],
        ['jumlah pecahan', [aiItem(kacang, { quantity: 2.5, unit: 'pak' }), good], /Kacang Atom.*bilangan bulat/],
        ['stok melewati batas', [good, aiItem(kerupuk, { quantity: 2147483647, unit: 'bal' })], /Kerupuk.*bilangan bulat/],
    ];
    for (const [label, items, expected] of cases) {
        aiQueue.push(stockInResponse({ items }));
        const reply = await say(BATCH_TEXT);
        assert.match(reply, expected, label);
        assert.match(reply, /web/, label);
        await expectNoDraft();
    }
    aiQueue.push({ status: 200, body: aiBody('catat_barang_masuk', {
        items: [good, aiItem(kacang)], missing: ['jumlah'],
    }) });
    assert.match(await say('masuk 20 bal basreng sama kacang atom'), /berapa jumlahnya/);
    await expectNoDraft();

    aiQueue.push(stockInResponse({ items: batchItems() }));
    assert.match(await say(`kemarin ${BATCH_TEXT}`), /hanya untuk tanggal hari ini/);
    await expectNoDraft();

    await client.query('UPDATE products SET active = false WHERE id = $1', [kacang.id]);
    try {
        aiQueue.push(stockInResponse({ items: batchItems() }));
        assert.match(await say(BATCH_TEXT), /tidak dikenal: Kacang Atom/);
        await expectNoDraft();
    } finally {
        await client.query('UPDATE products SET active = true WHERE id = $1', [kacang.id]);
    }
    assert.deepEqual(await counts(), start);
});

test('catat_barang_masuk: satuan di luar daftar ("dus", "karton") ditolak walau penerjemah mengosongkannya', async () => {
    const start = await counts();
    for (const [text, unit] of [['masuk 20 dus basreng sama 5 pak kacang atom', 'dus'], ['datang lima karton basreng', 'karton']]) {
        aiQueue.push(stockInResponse({ items: [aiItem(basreng, { quantity: 20 }), aiItem(kacang, { quantity: 5, unit: 'pak' })] }));
        const reply = await say(text);
        assert.match(reply, new RegExp(`Satuan "${unit}" tidak ada`));
        assert.match(reply, /web/);
        await expectNoDraft();
    }
    assert.deepEqual(await counts(), start);
});

test('catat_barang_masuk: produk yang diarsipkan sebelum YA membatalkan seluruh batch', async () => {
    const start = await counts();
    aiQueue.push(stockInResponse({ items: batchItems() }));
    assert.match(await say(BATCH_TEXT), /Ringkasan barang masuk/);
    await client.query('UPDATE products SET active = false WHERE id = $1', [kerupuk.id]);
    try {
        assert.match(await say('ya'), /^Barang masuk tidak tersimpan: Produk Kerupuk sudah diarsipkan\..*Tidak ada data berubah/);
    } finally {
        await client.query('UPDATE products SET active = true WHERE id = $1', [kerupuk.id]);
    }
    await expectNoDraft();
    assert.deepEqual(await counts(), start);
});

test('X-Internal-Key dikirim pada setiap panggilan ai-service', () => {
    assert.ok(aiCallsAll.length > 0);
    assert.equal(aiKeysAll.length, aiCallsAll.length);
    assert.ok(aiKeysAll.every((k) => k === INTERNAL_KEY), JSON.stringify(aiKeysAll));
});
