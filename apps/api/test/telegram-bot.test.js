// Membuktikan bot satu backend lewat webhook Telegram:
// - secret token dan whitelist chat_id menjaga gerbang;
// - LLM hanya memilih tool; pagar di kode membuang produk/mitra/periode yang tidak ada di percakapan,
//   menyamarkan nama mitra sebelum dikirim ke LLM, dan menghitung periode dengan aturan;
// - riwayat percakapan ikut dikirim, jadi "kalau basreng?" memakai periode dari pesan sebelumnya;
// - rekap penjualan bot sama persis dengan GET /dashboard/overview (satu fungsi summarizeSales);
// - LLM gagal dibalas layanan AI belum tersedia tanpa menulis.
// LLM diganti pemilih tool palsu dan Telegram diganti pengirim palsu; tidak ada panggilan ke layanan nyata.
// PERHATIAN: tes ini menjalankan seed, yang mengosongkan semua tabel di database .env.
import 'dotenv/config';
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createApp } from '../src/app.js';
import { createPrisma } from '../src/db.js';
import { createBotMemory } from '../src/bot/memory.js';
import { createLocalInterpreter } from '../src/bot/nlu/interpreter.js';
import { buildRequest, createGeminiToolChooser, LlmError } from '../src/bot/nlu/llm.js';
import { AI_FAILURE_REPLY, HELP_REPLY, PERIOD_UNCLEAR_REPLY } from '../src/bot/conversation.js';
import { businessDateToday } from '../src/utils/business-date.js';
import { connect } from './helpers/db.js';

const SECRET = 'tes-telegram-secret';
const OWNER_CHAT = '111111';
const STRANGER_CHAT = '999999';
const PARTNER = 'Mitra Dummy Toko 01';

let prisma, client, server, base;
let messageSeq = 1;
const sends = [];
const toolQueue = [];
const toolCalls = [];

const chooser = {
    async chooseTool({ history, text }) {
        toolCalls.push({ history, text });
        const next = toolQueue.shift();
        if (!next) throw new Error('antrean tool kosong');
        if (next instanceof Error) throw next;
        return next;
    },
};

async function send(text, { chat = OWNER_CHAT, secret = SECRET } = {}) {
    const res = await fetch(`${base}/webhooks/telegram`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': secret },
        body: JSON.stringify({ update_id: messageSeq, message: { message_id: messageSeq++, chat: { id: Number(chat) }, text } }),
    });
    return res;
}
async function ask(text, tool) {
    if (tool) toolQueue.push(tool);
    const before = sends.length;
    const res = await send(text);
    assert.equal(res.status, 200);
    assert.equal(sends.length, before + 1, `tidak ada balasan untuk "${text}"`);
    return sends.at(-1).text;
}

before(async () => {
    const seed = spawnSync(process.execPath, ['prisma/seed.js'], { encoding: 'utf8' });
    assert.equal(seed.status, 0, `seed gagal: ${seed.stderr}`);
    prisma = createPrisma();
    client = await connect();
    const config = {
        webhookSecret: 'tidak-dipakai',
        ownerNumbers: new Set(),
        ownerUsers: new Map(),
        telegramWebhookSecret: SECRET,
        telegramOwnerChats: new Set([OWNER_CHAT]),
        telegramOwnerUsers: new Map([[OWNER_CHAT, 'admin']]),
    };
    const bot = {
        config,
        aiClient: createLocalInterpreter({ prisma, chooser }),
        telegramMemory: createBotMemory(),
        telegramChannel: { async sendText(chatId, text) { sends.push({ chatId, text }); } },
    };
    server = createApp({ prisma, bot }).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}/api/v1`;
});

after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await prisma.$disconnect();
    await client.end();
});

beforeEach(() => {
    toolQueue.length = 0;
    toolCalls.length = 0;
});

test('secret salah ditolak 403; chat di luar whitelist diabaikan tanpa memanggil LLM', async () => {
    assert.equal((await send('stok', { secret: 'salah' })).status, 403);
    const before = sends.length;
    const res = await send('stok basreng', { chat: STRANGER_CHAT });
    assert.equal(res.status, 200);
    assert.equal(sends.length, before);
    assert.equal(toolCalls.length, 0);
});

test('nama mitra disamarkan ke LLM; produk dan mitra karangan LLM dibuang', async () => {
    const reply = await ask(`ambil kerupuk buat ${PARTNER}`, {
        name: 'catat_penjualan',
        args: { items: [{ produk: 'seblak', jumlah: 3 }], penerima: 'toko Z' },
    });
    assert.equal(toolCalls[0].text, 'ambil kerupuk buat MITRA_1');
    // "seblak" dan "toko Z" tidak ada di pesan: dibuang. Penerima diisi kode dari mitra terdaftar yang memang
    // disebut di pesan, jadi bot hanya menanyakan produk.
    assert.match(reply, /produk apa/);
    assert.doesNotMatch(reply, /ke siapa/);
});

test('penjualan lewat Telegram tersimpan setelah YA; rekap bot sama dengan dashboard; riwayat dipakai', async () => {
    const today = businessDateToday().ymd;
    const summary = await ask(`ambil 3 bal kerupuk buat ${PARTNER}`, {
        name: 'catat_penjualan',
        args: { items: [{ produk: 'kerupuk', jumlah: 3, satuan: 'bal' }], penerima: 'MITRA_1' },
    });
    assert.match(summary, /Ringkasan penjualan/);
    assert.match(summary, new RegExp(`Penerima: ${PARTNER}`));
    const saved = await ask('ya');
    assert.match(saved, /Penjualan tersimpan: TRX-/);

    const recap = await ask('laba hari ini berapa', { name: 'ringkasan_penjualan', args: { periode: 'hari ini' } });
    const { rows: [trx] } = await client.query(`
        SELECT sum(ti.quantity * ti.sale_price - ti.discount_amount - ti.allocated_transaction_discount)::bigint AS net,
               sum(ti.quantity * ti.purchase_price)::bigint AS cost
        FROM transactions t JOIN transaction_items ti ON ti.transaction_id = t.id
        WHERE t.type = 'penjualan' AND t.date = $1::date`, [today]);
    const rp = (n) => `Rp${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
    assert.match(recap, /Kerupuk: 3 bal/);
    assert.ok(recap.includes(`omzet ${rp(trx.net)}, laba ${rp(BigInt(trx.net) - BigInt(trx.cost))}.`), recap);

    // Sama dengan dashboard (rumus yang sama).
    const login = await fetch(`${base}/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: process.env.WEB_ORIGIN ?? 'http://localhost:3000' },
        body: JSON.stringify({ username: 'admin', password: process.env.SEED_ADMIN_PASSWORD }),
    });
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const overview = await (await fetch(`${base}/dashboard/overview?from=${today}&to=${today}`, { headers: { cookie } })).json();
    assert.equal(overview.net_sales, String(trx.net));
    assert.ok(recap.includes(`omzet ${rp(overview.net_sales)}, laba ${rp(overview.profit)}.`));

    // Lanjutan: periode "hari ini" diambil dari riwayat, produk dari pesan sekarang.
    const followUp = await ask('kalau basreng?', {
        name: 'ringkasan_penjualan', args: { produk: ['basreng'], periode: 'hari ini' },
    });
    const sent = toolCalls.at(-1);
    assert.ok(sent.history.every((turn) => turn.role === 'user'));
    assert.equal(sent.history.at(-1).text, 'laba hari ini berapa');
    assert.match(followUp, /Belum ada penjualan/);
});

test('pesan berharga dan pesan penerima campuran tidak ikut jadi riwayat penerjemah', async () => {
    const item = (produk, jumlah, satuan, penerima) => ({ produk, jumlah, satuan, ...(penerima ? { penerima } : {}) });
    // Data kurang: tidak ada klarifikasi yang tertahan. "5 bal" tidak boleh digabung tanpa diskonnya.
    await ask(`jual kerupuk ke ${PARTNER} diskon 5%`, {
        name: 'catat_penjualan', args: { items: [{ produk: 'kerupuk' }], penerima: 'MITRA_1' },
    });
    await ask('5 bal', { name: 'catat_penjualan', args: { items: [] } });
    assert.ok(toolCalls.at(-1).history.every((h) => !/diskon/.test(h.text)));
    // Dua toko yang belum terdaftar dikenali dari penerima per barang.
    const mixed = await ask('1 bal kerupuk ke toko X, 1 bal basreng ke toko Y', {
        name: 'catat_penjualan', args: { items: [item('kerupuk', 1, 'bal', 'toko X'), item('basreng', 1, 'bal', 'toko Y')] },
    });
    assert.match(mixed, /satu penerima.*dua pesan terpisah/s);
    await ask('halo', { name: 'bantuan', args: {} });
    assert.ok(toolCalls.at(-1).history.every((h) => !/toko X/.test(h.text)));
});

test('periode yang tidak jelas ditanyakan ulang; periode karangan LLM tidak dipakai', async () => {
    assert.equal(await ask('omzet 31/2', { name: 'ringkasan_penjualan', args: { periode: '31/2' } }), PERIOD_UNCLEAR_REPLY);
    // LLM mengarang "tahun lalu" yang tidak ada di percakapan: diabaikan, pesan sekarang yang dibaca (bawaan bulan ini).
    const reply = await ask('omzet berapa', { name: 'ringkasan_penjualan', args: { periode: 'tahun lalu' } });
    const today = businessDateToday().ymd;
    assert.match(reply, new RegExp(`1 \\S+ ${today.slice(0, 4)}`));
});

test('bantuan, daftar mitra (nama saja), dan mitra salah menyebut mitra terdaftar', async () => {
    assert.equal(await ask('kamu siapa', { name: 'bantuan', args: {} }), HELP_REPLY);
    assert.equal(await ask('ada mitra apa aja', { name: 'daftar_mitra', args: {} }),
        'Mitra aktif:\n- Mitra Dummy Sales 01 (sales)\n- Mitra Dummy Toko 01 (toko)');
    const miss = await ask('ambil 3 bal basreng buat toko a', {
        name: 'catat_penjualan', args: { items: [{ produk: 'basreng', jumlah: 3, satuan: 'bal' }], penerima: 'toko a' },
    });
    assert.match(miss, /Mitra "toko a" tidak ditemukan\. Mitra terdaftar: Mitra Dummy Sales 01, Mitra Dummy Toko 01\./);
});

test('LLM gagal: balas layanan AI belum tersedia tanpa menulis', async () => {
    const { rows: [{ n }] } = await client.query('SELECT count(*)::int AS n FROM transactions');
    assert.equal(await ask('ambil 2 bal basreng', new LlmError('LLM gagal (429)')), AI_FAILURE_REPLY);
    const { rows: [{ n: after }] } = await client.query('SELECT count(*)::int AS n FROM transactions');
    assert.equal(after, n);
});

test('Gemini: riwayat hanya berisi giliran user, model cadangan dipakai saat 429, 400 tidak dicoba ulang', async () => {
    const req = buildRequest({ history: [{ role: 'user', text: 'a' }, { role: 'bot', text: 'b' }], text: 'c' });
    assert.deepEqual(req.contents, [
        { role: 'user', parts: [{ text: JSON.stringify({ riwayat_pengelola: ['a'], pesan_terakhir: 'c' }) }] },
    ]);
    assert.equal(req.toolConfig.functionCallingConfig.mode, 'ANY');

    const tried = [];
    const fakeHttp = (statusByModel) => ({
        async post(url) {
            const model = url.split('/models/')[1].split(':')[0];
            tried.push(model);
            const status = statusByModel[model];
            if (status !== 200) throw Object.assign(new Error('http'), { response: { status } });
            return { data: { candidates: [{ content: { parts: [{ functionCall: { name: 'cek_stok', args: {} } }] } }] } };
        },
    });
    const fallback = createGeminiToolChooser({ apiKey: 'k', models: ['m1', 'm2'], http: fakeHttp({ m1: 429, m2: 200 }) });
    assert.deepEqual(await fallback.chooseTool({ text: 'stok' }), { name: 'cek_stok', args: {}, model: 'm2' });
    assert.deepEqual(tried, ['m1', 'm2']);

    tried.length = 0;
    const bad = createGeminiToolChooser({ apiKey: 'k', models: ['m1', 'm2'], http: fakeHttp({ m1: 400, m2: 200 }) });
    await assert.rejects(bad.chooseTool({ text: 'stok' }), LlmError);
    assert.deepEqual(tried, ['m1']);
});
