// Membuktikan akibat arsip produk di semua permukaan (FS-04, kontrak §3 "Arsip produk", PRD FR-03):
// - produk arsip hilang dari katalog publik, daftar default, hitungan dashboard, dan bot, fotonya 404;
// - tidak bisa dipilih untuk penjualan, barang masuk, atau penyesuaian stok baru, dan tidak ada yang tertulis;
// - detail, riwayat, mutasi, koreksi transaksi lama, harga acuan mitra, dan rekap tetap bekerja;
// - nama, kategori, dan satuannya tetap terkunci; arsip lalu aktif kembali tidak mengubah data apa pun.
// Semua perubahan lewat endpoint HTTP sungguhan. Tiap tes memakai produk buatannya sendiri, jadi tidak saling
// bergantung. Setiap larangan didahului atau diikuti bukti bahwa hal yang sama berhasil saat produk aktif.
// LLM diganti pemilih tool palsu dan Telegram diganti pengirim palsu; tidak ada panggilan ke layanan nyata.
// PERHATIAN: tes ini menjalankan seed, yang mengosongkan semua tabel di database .env.
import 'dotenv/config';
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/app.js';
import { createPrisma } from '../src/db.js';
import { createBotMemory } from '../src/bot/memory.js';
import { createLocalInterpreter } from '../src/bot/nlu/interpreter.js';
import { SALE_PREVIEW_CHANGED_REPLY } from '../src/bot/conversation.js';
import { businessDateToday } from '../src/utils/business-date.js';
import { connect } from './helpers/db.js';

const TODAY = businessDateToday().ymd;
const TELEGRAM_SECRET = 'tes-telegram-secret';
// PNG 1x1 minimal, sama dengan products.test.js.
const PNG = Buffer.from(
    '89504e470d0a1a0a0000000d4948445200000001000000010806000000'
    + '1f15c4890000000d49444154789c6360000002000154a24f5f0000000049454e44ae426082',
    'hex',
);

let server, base, prisma, client, cookie, uploadDir, partnerId;
let previousUploadDir;

// ---------- Bot palsu ----------

const ownerChats = new Set();
const ownerUsers = new Map();
const botReplies = [];
const toolQueue = [];
const chooser = {
    async chooseTool() {
        const next = toolQueue.shift();
        if (!next) throw new Error('antrean tool kosong');
        return next;
    },
};
let localInterpreter;
// Diisi tes yang ingin mengganti jawaban penerjemah; null = penerjemah lokal sungguhan (nlu/interpreter.js).
let interpretOverride = null;
let messageSeq = 1;

// Percakapan baru dengan chat sendiri, jadi draf tes lain tidak terbawa. Mengembalikan fungsi kirim pesan.
function newChat() {
    const chat = String(700000 + ownerChats.size);
    ownerChats.add(chat);
    ownerUsers.set(chat, 'admin');
    return async (text, tool) => {
        if (tool) toolQueue.push(tool);
        const sent = botReplies.length;
        const res = await fetch(`${base}/webhooks/telegram`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': TELEGRAM_SECRET },
            body: JSON.stringify({ update_id: messageSeq, message: { message_id: messageSeq++, chat: { id: Number(chat) }, text } }),
        });
        assert.equal(res.status, 200);
        assert.equal(botReplies.length, sent + 1, `tidak ada balasan untuk "${text}"`);
        return botReplies.at(-1);
    };
}

before(async () => {
    const seed = spawnSync(process.execPath, ['prisma/seed.js'], { encoding: 'utf8' });
    assert.equal(seed.status, 0, `seed gagal: ${seed.stderr}`);
    // Foto tes ditulis ke folder sementara, dihapus di after.
    previousUploadDir = process.env.UPLOAD_DIR;
    uploadDir = await mkdtemp(join(tmpdir(), 'sonysnacks-arsip-'));
    process.env.UPLOAD_DIR = uploadDir;
    prisma = createPrisma();
    client = await connect();
    localInterpreter = createLocalInterpreter({ prisma, chooser });
    const bot = {
        config: {
            webhookSecret: 'tidak-dipakai', ownerNumbers: new Set(), ownerUsers: new Map(),
            telegramWebhookSecret: TELEGRAM_SECRET, telegramOwnerChats: ownerChats, telegramOwnerUsers: ownerUsers,
        },
        aiClient: { interpret: async (input) => interpretOverride ?? localInterpreter.interpret(input) },
        telegramMemory: createBotMemory(),
        telegramChannel: { async sendText(_chatId, text) { botReplies.push(text); } },
    };
    server = createApp({ prisma, bot }).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}/api/v1`;
    const login = await fetch(`${base}/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: 'admin', password: process.env.SEED_ADMIN_PASSWORD }),
    });
    assert.equal(login.status, 200);
    cookie = (login.headers.get('set-cookie') || '').split(';')[0];
    partnerId = (await client.query(`SELECT id FROM partners WHERE code = 'MTR-0001'`)).rows[0].id;
});

after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await prisma.$disconnect();
    await client.end();
    await rm(uploadDir, { recursive: true, force: true });
    if (previousUploadDir === undefined) delete process.env.UPLOAD_DIR;
    else process.env.UPLOAD_DIR = previousUploadDir;
});

beforeEach(() => {
    toolQueue.length = 0;
    interpretOverride = null;
});

// ---------- Pembantu ----------

// Setiap POST/PATCH membawa kunci idempotensi baru; endpoint yang tidak memakainya mengabaikannya.
function api(method, path, body, key = randomUUID()) {
    return fetch(`${base}${path}`, {
        method,
        headers: {
            cookie,
            'idempotency-key': key,
            ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
}

async function ok(res, status = 200) {
    const body = await res.json();
    assert.equal(res.status, status, JSON.stringify(body));
    return body;
}

async function expectProblem(res, status, code) {
    const body = await res.json();
    assert.equal(res.status, status, JSON.stringify(body));
    assert.match(res.headers.get('content-type') || '', /application\/problem\+json/);
    assert.equal(body.code, code, JSON.stringify(body));
    return body;
}

const productBody = (name, extra = {}) => ({
    name, category: 'Keripik', unit: 'bal', opening_stock: 20, purchase_price: '11000', normal_sale_price: '14000', ...extra,
});
const createProduct = async (name, extra) =>
    (await ok(await api('POST', '/products', productBody(name, extra)), 201)).product;

async function archive(id) {
    assert.equal((await ok(await api('POST', `/products/${id}/archive`))).active, false);
}
async function restore(id) {
    assert.equal((await ok(await api('POST', `/products/${id}/restore`))).active, true);
}

const listed = async (path, id) => (await ok(await api('GET', `${path}${path.includes('?') ? '&' : '?'}page_size=100`)))
    .data.find((row) => row.id === id);

const saleDraft = (...items) => ({
    transaction_date: TODAY,
    buyer: { type: 'partner', partner_id: partnerId },
    items: items.map(([id, quantity]) => ({ product_id: id, quantity, price_mode: 'auto' })),
});
async function sell(id, quantity) {
    const draft = saleDraft([id, quantity]);
    const { preview_token: token } = await ok(await api('POST', '/sales/calculate-preview', draft));
    return ok(await api('POST', '/sales', { ...draft, preview_token: token }), 201);
}
const stockIn = (id, quantity) => api('POST', '/stock-in', { items: [{ product_id: id, quantity }], transaction_date: TODAY });

// Koreksi jumlah satu item lewat dry-run lalu commit; kembalikan { dryRun, commit }.
async function correct(trx, quantity) {
    const payload = { revision: trx.revision, items: [{ item_id: trx.items[0].id, quantity }] };
    const dryRun = await ok(await api('POST', `/transactions/${trx.id}/corrections/dry-run`, payload));
    const commit = await ok(await api('POST', `/transactions/${trx.id}/corrections/commit`,
        { ...payload, preview_token: dryRun.preview_token }), 201);
    return { dryRun, commit };
}

// Semua yang bisa berubah karena pencatatan: jumlah baris dan stok setiap produk.
async function written() {
    const { rows } = await client.query(
        `SELECT (SELECT count(*) FROM products)::int AS products,
                (SELECT count(*) FROM transactions)::int AS transactions,
                (SELECT count(*) FROM transaction_items)::int AS items,
                (SELECT count(*) FROM stock_movements)::int AS movements,
                (SELECT count(*) FROM correction_logs)::int AS corrections,
                (SELECT count(*) FROM idempotency_requests)::int AS idempotency,
                (SELECT string_agg(sku || ':' || stock, ',' ORDER BY sku) FROM products) AS stocks`);
    return rows[0];
}

// ---------- Yang harus hilang ----------

test('katalog publik: daftar dan detail tidak menampilkan produk arsip, kembali sesudah diaktifkan', async () => {
    const product = await createProduct('Katalog Arsip');
    assert.ok(await listed('/public/products', product.id));
    await ok(await fetch(`${base}/public/products/${product.id}`));

    await archive(product.id);
    assert.equal(await listed('/public/products', product.id), undefined);
    await expectProblem(await fetch(`${base}/public/products/${product.id}`), 404, 'NOT_FOUND');

    await restore(product.id);
    assert.ok(await listed('/public/products', product.id));
    await ok(await fetch(`${base}/public/products/${product.id}`));
});

test('daftar produk: produk arsip keluar dari daftar default dan masuk status=archived, lalu kebalikannya', async () => {
    const product = await createProduct('Daftar Arsip');
    assert.ok(await listed('/products', product.id));
    assert.equal(await listed('/products?status=archived', product.id), undefined);

    await archive(product.id);
    assert.equal(await listed('/products', product.id), undefined);
    assert.equal(await listed('/products?status=active', product.id), undefined);
    const archived = await listed('/products?status=archived', product.id);
    assert.equal(archived.active, false);
    assert.equal(archived.stock, 20);

    await restore(product.id);
    assert.ok(await listed('/products', product.id));
    assert.equal(await listed('/products?status=archived', product.id), undefined);
});

test('dashboard: active_product_count turun satu saat diarsipkan dan kembali saat diaktifkan', async () => {
    const product = await createProduct('Hitungan Arsip');
    const activeCount = async () => (await ok(await api('GET', '/dashboard/overview'))).active_product_count;
    const initial = await activeCount();

    await archive(product.id);
    assert.equal(await activeCount(), initial - 1);
    await restore(product.id);
    assert.equal(await activeCount(), initial);
});

test('foto publik: 200 saat aktif, 404 saat arsip tanpa melepas foto, 200 lagi sesudah aktif kembali', async () => {
    const product = await createProduct('Foto Arsip');
    const form = new FormData();
    form.append('file', new Blob([PNG], { type: 'image/png' }), 'foto.png');
    const upload = await ok(await fetch(`${base}/products/photo-uploads`, { method: 'POST', headers: { cookie }, body: form }), 201);
    const { photo_url: photoUrl } = await ok(await api('PATCH', `/products/${product.id}`, { photo_upload_id: upload.upload_id }));
    const photo = () => fetch(new URL(photoUrl, base));
    assert.equal((await photo()).status, 200);

    await archive(product.id);
    await expectProblem(await photo(), 404, 'NOT_FOUND');
    assert.equal((await ok(await api('GET', `/products/${product.id}`))).photo_url, photoUrl);

    await restore(product.id);
    const again = await photo();
    assert.equal(again.status, 200);
    assert.deepEqual(Buffer.from(await again.arrayBuffer()), PNG);
});

// ---------- Bot ----------

test('penerjemah bot: katalognya tidak mengenal produk arsip dan tidak membawa stoknya', async () => {
    const product = await createProduct('Pilus Rumput Laut');
    const interpret = async () => {
        toolQueue.push({ name: 'cek_stok', args: { produk: ['pilus rumput laut', 'basreng'] } });
        const { items } = await localInterpreter.interpret({ text: 'stok pilus rumput laut sama basreng', business_date: TODAY });
        return items.map(({ matched, product_id: id, stock }) => ({ matched, id, stock }));
    };
    const [active, basreng] = await interpret();
    assert.deepEqual(active, { matched: true, id: product.id, stock: 20 });
    assert.equal(basreng.matched, true);

    await archive(product.id);
    assert.deepEqual(await interpret(), [{ matched: false, id: null, stock: null }, basreng]);

    await restore(product.id);
    assert.deepEqual(await interpret(), [active, basreng]);
});

test('percakapan bot: daftar stok dan cek stok tidak menyebut stok produk arsip', async () => {
    const product = await createProduct('Sale Pisang', { opening_stock: 37 });
    const ask = newChat();
    const askAll = () => ask('stok apa aja', { name: 'cek_stok', args: { produk: [] } });
    const askOne = () => ask('stok sale pisang', { name: 'cek_stok', args: { produk: ['sale pisang'] } });
    assert.match(await askAll(), /- Sale Pisang: 37 bal/);
    assert.match(await askOne(), /- Sale Pisang: 37 bal/);

    await archive(product.id);
    const all = await askAll();
    assert.doesNotMatch(all, /Sale Pisang/);
    assert.match(all, /- Basreng: /);
    const one = await askOne();
    assert.match(one, /Produk tidak dikenal: sale pisang/);
    assert.doesNotMatch(one, /37/);

    await restore(product.id);
    assert.match(await askAll(), /- Sale Pisang: 37 bal/);
    assert.match(await askOne(), /- Sale Pisang: 37 bal/);
});

// Pagar kedua di conversation.js: penerjemah lain (ai-service) bisa masih mengirim produk yang baru diarsipkan.
test('percakapan bot: hasil penerjemah yang masih mencocokkan produk arsip ditolak untuk semua intent', async () => {
    const product = await createProduct('Usus Crispy', { opening_stock: 37 });
    const translated = (intent, quantity) => ({
        intent, partner_name_raw: null, missing_fields: [],
        items: [{ product_name_raw: 'usus crispy', product_id: product.id, matched: true, quantity, unit: 'bal', stock: 37 }],
    });
    const cases = [
        ['stok usus crispy', translated('cek_stok', null), /- Usus Crispy: 37 bal/],
        ['jual 3 bal usus crispy langsung', translated('catat_penjualan', 3), /Ringkasan penjualan/],
        ['masuk 3 bal usus crispy', translated('catat_barang_masuk', 3), /Ringkasan barang masuk/],
    ];
    for (const [text, result, accepted] of cases) {
        interpretOverride = result;
        assert.match(await newChat()(text), accepted);
    }

    await archive(product.id);
    const before = await written();
    for (const [text, result] of cases) {
        interpretOverride = result;
        const ask = newChat();
        const reply = await ask(text);
        assert.match(reply, /Produk tidak dikenal: usus crispy/);
        assert.doesNotMatch(reply, /37|Ringkasan/);
        interpretOverride = { intent: 'di_luar_konteks', items: [], missing_fields: [] };
        await ask('ya');
    }
    assert.deepEqual(await written(), before);
});

test('bot: ringkasan penjualan yang produknya diarsipkan sebelum YA tidak dibukukan', async () => {
    const product = await createProduct('Stik Keju');
    const propose = async (ask) => assert.match(await ask('jual 3 bal stik keju langsung', {
        name: 'catat_penjualan',
        args: { items: [{ produk: 'stik keju', jumlah: 3, satuan: 'bal' }], pembeli_langsung: true },
    }), /Ringkasan penjualan[\s\S]*Stik Keju 3 bal/);

    // Pembanding: urutan yang sama tanpa arsip memang membukukan.
    const control = newChat();
    await propose(control);
    assert.match(await control('ya'), /Penjualan tersimpan: TRX-[\s\S]*Stik Keju 17 bal/);

    const ask = newChat();
    await propose(ask);
    await archive(product.id);
    const before = await written();
    assert.equal(await ask('ya'), SALE_PREVIEW_CHANGED_REPLY);
    assert.deepEqual(await written(), before);
});

test('bot: ringkasan barang masuk yang produknya diarsipkan sebelum YA tidak dibukukan', async () => {
    const product = await createProduct('Emping Melinjo');
    const propose = async (ask) => assert.match(await ask('masuk 5 bal emping melinjo', {
        name: 'catat_barang_masuk',
        args: { items: [{ produk: 'emping melinjo', jumlah: 5, satuan: 'bal' }] },
    }), /Ringkasan barang masuk[\s\S]*Emping Melinjo 5 bal/);

    const control = newChat();
    await propose(control);
    assert.match(await control('ya'), /Barang masuk tersimpan: BM-[\s\S]*Emping Melinjo: 25 bal/);

    const ask = newChat();
    await propose(ask);
    await archive(product.id);
    const before = await written();
    assert.match(await ask('ya'), /Barang masuk tidak tersimpan: Produk Emping Melinjo sudah diarsipkan\. .*Tidak ada data berubah\./);
    assert.deepEqual(await written(), before);
});

// ---------- Pencatatan baru ----------

test('penjualan baru: pratinjau produk arsip 422 pada barisnya, tanpa menulis', async () => {
    const active = await createProduct('Jual Aktif');
    const product = await createProduct('Jual Arsip');
    const draft = saleDraft([active.id, 1], [product.id, 1]);
    await ok(await api('POST', '/sales/calculate-preview', draft));

    await archive(product.id);
    const before = await written();
    const problem = await expectProblem(await api('POST', '/sales/calculate-preview', draft), 422, 'VALIDATION_ERROR');
    assert.deepEqual(problem.errors.map((e) => e.path), ['/items/1/product_id']);
    assert.deepEqual(await written(), before);
});

test('penjualan baru: produk diarsipkan antara pratinjau dan simpan 409 PREVIEW_CHANGED, tanpa menulis', async () => {
    const product = await createProduct('Simpan Arsip');
    const draft = saleDraft([product.id, 2]);
    const { preview_token: token } = await ok(await api('POST', '/sales/calculate-preview', draft));

    await archive(product.id);
    const before = await written();
    await expectProblem(await api('POST', '/sales', { ...draft, preview_token: token }), 409, 'PREVIEW_CHANGED');
    assert.deepEqual(await written(), before);

    // Pratinjau yang sama berlaku lagi sesudah aktif, jadi penolakan tadi memang karena arsip.
    await restore(product.id);
    const saved = await ok(await api('POST', '/sales', { ...draft, preview_token: token }), 201);
    assert.deepEqual(saved.items[0].stock_change, { before: 20, after: 18 });
});

test('barang masuk baru untuk produk arsip 422 di item terkait, tanpa menulis', async () => {
    const product = await createProduct('Masuk Arsip');
    await ok(await stockIn(product.id, 5), 201);

    await archive(product.id);
    const before = await written();
    const problem = await expectProblem(await stockIn(product.id, 5), 422, 'VALIDATION_ERROR');
    assert.deepEqual(problem.errors.map((e) => e.path), ['/items/0/product_id']);
    assert.deepEqual(await written(), before);

    await restore(product.id);
    await ok(await stockIn(product.id, 5), 201);
});

test('penyesuaian stok baru untuk produk arsip 404 NOT_FOUND, tanpa menulis', async () => {
    const product = await createProduct('Sesuai Arsip');
    const adjust = (counted, expected) => api('POST', `/products/${product.id}/stock-adjustments`, {
        counted_stock: counted, reason: 'rusak', expected_stock_before: expected,
    });
    await ok(await adjust(18, 20), 201);

    await archive(product.id);
    const before = await written();
    await expectProblem(await adjust(15, 18), 404, 'NOT_FOUND');
    assert.deepEqual(await written(), before);

    await restore(product.id);
    await ok(await adjust(15, 18), 201);
});

test('kirim ulang penyesuaian stok dan barang masuk yang sudah tersimpan mengulang hasil semula walau produk diarsipkan', async () => {
    const product = await createProduct('Ulang Arsip');
    const requests = [
        ['/stock-in', { items: [{ product_id: product.id, quantity: 5 }], transaction_date: TODAY }, randomUUID()],
        [`/products/${product.id}/stock-adjustments`,
            { counted_stock: 22, reason: 'rusak', expected_stock_before: 25 }, randomUUID()],
    ];
    const saved = [];
    for (const [path, body, key] of requests) saved.push(await ok(await api('POST', path, body, key), 201));

    await archive(product.id);
    const before = await written();
    for (const [i, [path, body, key]] of requests.entries()) {
        assert.deepEqual(await ok(await api('POST', path, body, key), 201), saved[i]);
    }
    assert.deepEqual(await written(), before);
});

// ---------- Yang harus tetap bekerja ----------

test('detail, riwayat transaksi, detail transaksi, mutasi, rekap, dan angka dashboard sama persis selama produk terarsip', async () => {
    const product = await createProduct('Riwayat Arsip');
    const sale = await sell(product.id, 5);
    const paths = {
        riwayat: `/transactions?product_id=${product.id}`,
        transaksi: `/transactions/${sale.id}`,
        mutasi: `/products/${product.id}/stock-movements`,
        rekap: `/reports/sales-summary?from=${TODAY}&to=${TODAY}`,
        dashboard: `/dashboard/overview?from=${TODAY}&to=${TODAY}`,
    };
    const readAll = async () => {
        const result = {};
        for (const [name, path] of Object.entries(paths)) result[name] = await ok(await api('GET', path));
        delete result.rekap.generated_at;
        delete result.dashboard.active_product_count; // memang turun, dibuktikan di tes dashboard
        return result;
    };
    const before = await readAll();
    assert.deepEqual(before.riwayat.data.map((t) => t.matched_quantity), [-5, 20]);
    assert.equal(before.transaksi.items[0].product_id, product.id);
    assert.deepEqual(before.mutasi.data.map((m) => [m.direction, m.quantity]), [['out', 5], ['in', 20]]);
    const recap = before.rekap.products.find((p) => p.product_id === product.id);
    assert.deepEqual([recap.quantity, recap.net_sales], [5, '70000']);

    await archive(product.id);
    assert.deepEqual(await readAll(), before);
    const detail = await ok(await api('GET', `/products/${product.id}`));
    assert.equal(detail.active, false);
    assert.deepEqual({ ...detail, updated_at: null }, { ...product, active: false, stock: 15, updated_at: null });
});

test('koreksi penjualan dan barang masuk lama tetap bisa untuk produk arsip dan mengubah stoknya', async () => {
    const product = await createProduct('Koreksi Arsip');
    const sale = await sell(product.id, 5);
    const receipt = await ok(await stockIn(product.id, 10), 201);

    await archive(product.id);
    const { dryRun, commit } = await correct(sale, 4);
    assert.deepEqual(dryRun.changes.map((c) => [c.product_id, c.stock_delta, c.stock_before, c.stock_after]),
        [[product.id, 1, 25, 26]]);
    assert.equal(dryRun.totals_after.net_sales, '56000');
    assert.equal(commit.transaction.revision, 2);
    assert.equal(commit.transaction.items[0].quantity, 4);

    const second = await correct(receipt, 8);
    assert.deepEqual(second.commit.changes.map((c) => [c.stock_delta, c.stock_after]), [[-2, 24]]);

    const detail = await ok(await api('GET', `/products/${product.id}`));
    assert.equal(detail.stock, 24);
    assert.equal(detail.active, false, 'koreksi tidak boleh mengaktifkan produk kembali');
    const { data: movements } = await ok(await api('GET', `/products/${product.id}/stock-movements`));
    assert.deepEqual(movements.slice(0, 2).map((m) => m.correction_id), [second.commit.correction_id, commit.correction_id]);
});

test('harga acuan mitra produk arsip tetap terdaftar dan dapat diubah', async () => {
    const product = await createProduct('Acuan Arsip');
    const path = `/partners/${partnerId}/price-references`;
    const setPrice = (price) => api('PATCH', path, { items: [{ product_id: product.id, sale_price: price }] });
    const references = async () => (await ok(await api('GET', `${path}?product_id=${product.id}`))).data;
    await ok(await setPrice('13000'));
    const before = await references();
    assert.deepEqual(before.map((r) => [r.name, r.sale_price]), [['Acuan Arsip', '13000']]);

    await archive(product.id);
    assert.deepEqual(await references(), before);
    const { data: all } = await ok(await api('GET', `${path}?page_size=100`));
    assert.ok(all.some((r) => r.product_id === product.id));
    await ok(await setPrice('12500'));
    assert.deepEqual((await references()).map((r) => r.sale_price), ['12500']);
});

// ---------- Nama dan pilihan tetap terkunci ----------

test('nama produk arsip ditolak 409 untuk produk baru dan ganti nama, tanpa beda kapital dan spasi tepi', async () => {
    const product = await createProduct('Nama Arsip');
    const other = await createProduct('Nama Lain');
    await archive(product.id);
    const before = await written();
    for (const name of ['Nama Arsip', 'nama ARSIP', '  Nama Arsip  ']) {
        await expectProblem(await api('POST', '/products', productBody(name)), 409, 'DUPLICATE_NAME');
        await expectProblem(await api('PATCH', `/products/${other.id}`, { name }), 409, 'DUPLICATE_NAME');
    }
    assert.deepEqual(await written(), before);
    // Isian yang sama dengan nama lain diterima, jadi yang ditolak memang namanya.
    await createProduct('Nama Arsip Dua');
});

for (const [label, path, field, unused, used] of [
    ['kategori', '/product-categories', 'category', 'Kategori Lama', 'Kategori Arsip'],
    ['satuan', '/product-units', 'unit', 'sak', 'renteng'],
]) {
    test(`${label} produk arsip tetap dihitung di product_count dan tidak bisa diubah atau dihapus`, async () => {
        const count = async () => (await ok(await api('GET', `${path}?page_size=100`)))
            .data.find((option) => option.name === used)?.product_count;
        await ok(await api('POST', path, { name: unused }), 201);
        await ok(await api('PATCH', `${path}/${encodeURIComponent(unused)}`, { name: used })); // belum dipakai: boleh
        assert.equal(await count(), 0);

        const product = await createProduct(`Pilihan ${label}`, { [field]: used });
        await archive(product.id);
        assert.equal(await count(), 1);
        const option = `${path}/${encodeURIComponent(used)}`;
        await expectProblem(await api('PATCH', option, { name: unused }), 409, 'OPTION_IN_USE');
        await expectProblem(await api('DELETE', option), 409, 'OPTION_IN_USE');
        assert.equal(await count(), 1);
        assert.equal((await ok(await api('GET', `/products/${product.id}`)))[field], used);
    });
}

// ---------- Tidak ada data yang berubah ----------

test('arsip lalu aktif kembali: baris produk identik kecuali updated_at, semua tabel terkait tidak berubah', async () => {
    const product = await createProduct('Utuh Arsip', { description: 'Deskripsi tetap.' });
    // Isi setiap tabel terkait untuk produk ini: penjualan, koreksi, penyesuaian, dan harga acuan.
    await ok(await api('PATCH', `/partners/${partnerId}/price-references`,
        { items: [{ product_id: product.id, sale_price: '13000' }] }));
    await correct(await sell(product.id, 5), 4);
    await ok(await api('POST', `/products/${product.id}/stock-adjustments`,
        { counted_stock: 13, reason: 'rusak', expected_stock_before: 16 }), 201);

    const productRow = async () => {
        const { updated_at: _, ...row } = (await client.query('SELECT * FROM products WHERE id = $1', [product.id])).rows[0];
        return row;
    };
    // Jumlah dan sidik isi setiap tabel; kolom active dan updated_at produk diperiksa lewat productRow.
    const tables = async () => {
        const result = {};
        for (const table of ['products', 'transactions', 'transaction_items', 'stock_movements', 'correction_logs', 'partner_prices']) {
            const row = table === 'products' ? `(to_jsonb(t) - 'active' - 'updated_at')` : 'to_jsonb(t)';
            result[table] = (await client.query(
                `SELECT count(*)::int AS jumlah, md5(string_agg(${row}::text, ',' ORDER BY t.id)) AS isi FROM ${table} t`)).rows[0];
        }
        return result;
    };
    const rowBefore = await productRow();
    const tablesBefore = await tables();
    assert.equal(rowBefore.stock, 13);
    assert.equal(rowBefore.active, true);
    assert.ok(Object.values(tablesBefore).every((t) => t.jumlah > 0));

    await archive(product.id);
    assert.deepEqual(await productRow(), { ...rowBefore, active: false });
    assert.deepEqual(await tables(), tablesBefore);

    await restore(product.id);
    assert.deepEqual(await productRow(), rowBefore);
    assert.deepEqual(await tables(), tablesBefore);
});
