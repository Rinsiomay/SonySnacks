// Modul NLU bot di dalam api: pencocokan katalog dan tanggal/periode (kode, bukan LLM).
// Kasus sama dengan apps/ai-service/tests/test_dates.py supaya perilakunya tidak bergeser saat dipindah.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mentionedDate, findPeriod } from '../src/bot/nlu/dates.js';
import { createCatalog } from '../src/bot/nlu/catalog.js';
import { createGeminiToolChooser } from '../src/bot/nlu/llm.js';

const BD = '2026-12-10';
const MENTIONED = [
    ['ambil 5 bal basreng toko B', null], ['kirim 1-2 bal kerupuk', null], ['stok kacang atom', null],
    ['jual 3 pak eceran', null], ['hari ini ambil 5 bal basreng', BD],
    ['kemarin ambil 5 bal basreng', '2026-12-09'], ['kmrn toko B ambil kerupuk', '2026-12-09'],
    ['Kemaren ambil basreng', '2026-12-09'], ['kemarin lusa ambil basreng', '2026-12-08'],
    ['besok kirim kerupuk', '2026-12-11'], ['lusa kirim kerupuk', '2026-12-12'],
    ['3 hari lalu ambil basreng', '2026-12-07'], ['2 hari yang lalu ambil basreng', '2026-12-08'],
    ['2026-12-08 ambil basreng', '2026-12-08'], ['tgl 8/12 ambil basreng', '2026-12-08'],
    ['8/12/2026 ambil basreng', '2026-12-08'], ['8-12-26 ambil basreng', '2026-12-08'],
    ['tanggal 8 ambil basreng', '2026-12-08'], ['tgl. 3 kirim kerupuk', '2026-12-03'],
    ['8 desember ambil basreng', '2026-12-08'], ['5 Des 2025 ambil basreng', '2025-12-05'],
    ['tanggal 8 november ambil basreng', '2026-11-08'], ['31/2 ambil basreng', null],
    ['tanggal 32 ambil basreng', null], ['kemarin, eh 8/12 ambil basreng', '2026-12-09'],
];
for (const [text, expected] of MENTIONED) {
    test(`mentionedDate: ${text}`, () => assert.equal(mentionedDate(text, BD), expected));
}
test('mentionedDate lintas tahun', () => assert.equal(mentionedDate('kemarin ambil basreng', '2027-01-01'), '2026-12-31'));

const SAT = '2026-12-12';
const PERIODS = [
    ['toko B ambil basreng berapa', ['2026-12-01', SAT]], ['omzet hari ini', [SAT, SAT]],
    ['laba kemarin', ['2026-12-11', '2026-12-11']], ['rekap minggu ini', ['2026-12-07', SAT]],
    ['penjualan minggu lalu', ['2026-11-30', '2026-12-06']], ['laba bulan ini', ['2026-12-01', SAT]],
    ['omzet bulan lalu', ['2026-11-01', '2026-11-30']], ['penjualan november', ['2026-11-01', '2026-11-30']],
    ['omzet nov', ['2026-11-01', '2026-11-30']], ['penjualan januari', ['2026-01-01', '2026-01-31']],
    ['laba 7 hari terakhir', ['2026-12-06', SAT]], ['omzet tgl 1-10', ['2026-12-01', '2026-12-10']],
    ['laba 1 sampai 5 desember', ['2026-12-01', '2026-12-05']], ['omzet 8 desember', ['2026-12-08', '2026-12-08']],
    ['omzet tahun ini', ['2026-01-01', SAT]], ['omzet tgl 10-20', ['2026-12-10', SAT]],
    ['omzet 31/2', null], ['omzet besok', null], ['laku berapa 10-5', null],
];
for (const [text, expected] of PERIODS) {
    test(`findPeriod: ${text}`, () => {
        const got = findPeriod(text, SAT);
        assert.deepEqual(got && [got.from, got.to], expected);
    });
}
test('findPeriod minggu lalu/ini di hari Senin', () => {
    assert.deepEqual(findPeriod('omzet minggu lalu', '2026-12-07'), { from: '2026-11-30', to: '2026-12-06' });
    assert.deepEqual(findPeriod('omzet minggu ini', '2026-12-07'), { from: '2026-12-07', to: '2026-12-07' });
});
test('findPeriod bulan lalu di Januari', () => {
    assert.deepEqual(findPeriod('laba bulan lalu', '2027-01-05'), { from: '2026-12-01', to: '2026-12-31' });
});

test('katalog: nama resmi, alias kamus, typo satu kandidat; nama asing tidak ditebak', () => {
    const c = createCatalog([
        { id: 'a', sku: 'SKU-0001', name: 'Basreng' }, { id: 'b', sku: 'SKU-0002', name: 'Kerupuk' },
        { id: 'c', sku: 'SKU-0005', name: 'Kacang Atom' },
    ]);
    assert.equal(c.match('BASRENG!')?.id, 'a');
    assert.equal(c.match('krupuk')?.id, 'b');
    assert.equal(c.match('atom')?.id, 'c');
    assert.equal(c.match('basrengg')?.id, 'a');
    assert.equal(c.match('seblak'), null);
    assert.equal(c.match(''), null);
});

test('summarizeSales: rincian per toko, filter produk hanya menghitung baris produk itu', async () => {
    const { summarizeSales } = await import('../src/utils/sales-summary.js');
    const line = (productId, productName, quantity, salePrice, purchasePrice) => ({
        productId, productName, unit: 'bal', quantity, salePrice, purchasePrice, discountAmount: 0n, allocatedTransactionDiscount: 0n,
    });
    const rows = [
        { partnerName: 'Toko A', items: [line('b', 'Basreng', 2, 14000n, 11000n), line('k', 'Kerupuk', 3, 10000n, 7000n)] },
        { partnerName: 'Toko B', items: [line('b', 'Basreng', 5, 13500n, 11000n)] },
        { partnerName: 'Toko A', items: [line('k', 'Kerupuk', 1, 10000n, 7000n)] },
    ];
    const prisma = { transaction: { findMany: async () => rows } };
    const all = await summarizeSales(prisma, { fromDate: new Date(), toDate: new Date() });
    assert.equal(all.netSales, 58000n + 67500n + 10000n);
    assert.deepEqual(all.partners.map((p) => [p.name, p.transactionCount, p.netSales, p.profit]),
        [['Toko A', 2, 68000n, 18000n], ['Toko B', 1, 67500n, 12500n]]);
    const basreng = await summarizeSales(prisma, { fromDate: new Date(), toDate: new Date(), productIds: ['b'] });
    assert.equal(basreng.transactionCount, 2);
    assert.deepEqual(basreng.products.map((p) => [p.name, p.quantity]), [['Basreng', 7]]);
});

test('interpreter: mitra terdaftar di pesan sekarang mengisi penerima yang dilupakan LLM', async () => {
    const { createLocalInterpreter } = await import('../src/bot/nlu/interpreter.js');
    const prisma = {
        product: { findMany: async () => [{ id: 'b', sku: 'SKU-0001', name: 'Basreng', unit: 'bal', stock: 9 }] },
        partner: { findMany: async () => [{ name: 'Toko A' }, { name: 'Toko B' }, { name: 'Toko C' }] },
    };
    const sent = [];
    const it = createLocalInterpreter({ prisma, chooser: { async chooseTool(input) {
        sent.push(input.text);
        return { name: 'ringkasan_penjualan', args: { produk: ['basreng'], periode: 'minggu ini' } };
    } } });
    const one = await it.interpret({ text: 'toko c minggu ini basreng berapa', business_date: '2026-12-12' });
    assert.equal(sent[0], 'MITRA_1 minggu ini basreng berapa');
    assert.equal(one.partner_name_raw, 'Toko C');
    // Dua toko disebut: tidak ditebak.
    const two = await it.interpret({ text: 'toko a sama toko b minggu ini basreng berapa', business_date: '2026-12-12' });
    assert.equal(two.partner_name_raw, null);
});

test('Gemini hanya menerima pesan pengelola dengan nama mitra disamarkan', async () => {
    const { createLocalInterpreter } = await import('../src/bot/nlu/interpreter.js');
    const partners = [{ name: 'Mitra Dummy Toko 01', active: false }, { name: 'XY', active: true }];
    const prisma = {
        product: { findMany: async () => [] },
        partner: { findMany: async ({ where }) => where?.active ? partners.filter((p) => p.active) : partners },
    };
    const requests = [];
    const chooser = createGeminiToolChooser({
        apiKey: 'test', models: ['test-model'], http: {
            async post(_url, body) {
                requests.push(body);
                const functionCall = { name: 'ringkasan_penjualan', args: { penerima: 'MITRA_2', periode: 'hari ini' } };
                return { data: { candidates: [{ content: { parts: [{ functionCall }] } }] } };
            },
        },
    });
    const result = await createLocalInterpreter({ prisma, chooser }).interpret({
        business_date: SAT,
        history: [
            { role: 'user', text: 'stok kerupuk dan harga buat Mitra Dummy Toko 01?' },
            { role: 'bot', text: 'Harga Rp24.500. Stok tersisa 317 bal.' },
            { role: 'user', text: 'laba hari ini berapa?' },
            { role: 'bot', text: 'Omzet Rp810.000 dan laba Rp73.000.' },
            { role: 'bot', text: 'Ada lagi yang bisa dibantu?' },
        ],
        text: 'kalau xy?',
    });

    assert.deepEqual(requests[0]?.contents, [
        { role: 'user', parts: [{ text: JSON.stringify({
            riwayat_pengelola: ['stok kerupuk dan harga buat MITRA_1?', 'laba hari ini berapa?'],
            pesan_terakhir: 'kalau MITRA_2?',
        }) }] },
    ]);
    const prompt = requests[0].systemInstruction.parts[0].text;
    assert.match(prompt, /riwayat hanya berisi pesan pengelola/i);
    assert.doesNotMatch(prompt, /balasan bot terakhir|bot bertanya/i);
    assert.equal(result.partner_name_raw, 'XY');
    assert.deepEqual(result.period, { from: SAT, to: SAT });
});

test('payload Gemini menyamarkan nama mitra dengan -nya, -ku, dan -mu tanpa memotong kata lain', async () => {
    const { createLocalInterpreter } = await import('../src/bot/nlu/interpreter.js');
    const prisma = {
        product: { findMany: async () => [] },
        partner: { findMany: async () => [{ name: 'Toko Berkah' }, { name: 'Toko A' }] },
    };
    let request;
    const chooser = createGeminiToolChooser({
        apiKey: 'test', models: ['test-model'], http: {
            async post(_url, body) {
                request = body;
                const functionCall = { name: 'ringkasan_penjualan', args: { penerima: 'MITRA_1' } };
                return { data: { candidates: [{ content: { parts: [{ functionCall }] } }] } };
            },
        },
    });
    const result = await createLocalInterpreter({ prisma, chooser }).interpret({
        business_date: SAT,
        history: [
            { role: 'user', text: 'Toko Berkah-nya ambil berapa?' },
            { role: 'user', text: 'laba TOKO BERKAHKU dan Toko Berkahmu' },
            { role: 'user', text: 'toko ambil basreng berapa?' },
        ],
        text: 'laba buat Toko Berkahnya berapa?',
    });
    assert.deepEqual(JSON.parse(request.contents[0].parts[0].text), {
        riwayat_pengelola: ['MITRA_1 ambil berapa?', 'laba MITRA_1 dan MITRA_1', 'toko ambil basreng berapa?'],
        pesan_terakhir: 'laba buat MITRA_1 berapa?',
    });
    assert.doesNotMatch(JSON.stringify(request), /Toko Berkah/i);
    assert.equal(result.partner_name_raw, 'Toko Berkah');
});

test('interpreter: kata tanya dan nama toko yang disalin model sebagai produk dibuang (eval tr-018)', async () => {
    const { createLocalInterpreter } = await import('../src/bot/nlu/interpreter.js');
    const prisma = {
        product: { findMany: async () => [{ id: 'b', sku: 'SKU-0001', name: 'Basreng', unit: 'bal', stock: 9 }] },
        partner: { findMany: async () => [{ name: 'Toko C' }] },
    };
    const chooser = (name, args) => ({ async chooseTool() { return { name, args }; } });
    const recap = await createLocalInterpreter({ prisma, chooser: chooser('ringkasan_penjualan',
        { produk: ['basreng', 'berapa', 'Toko C'], penerima: 'Toko C', periode: 'minggu ini' }) })
        .interpret({ text: 'toko c minggu ini basreng berapa', business_date: '2026-12-12' });
    assert.deepEqual(recap.items.map((i) => i.product_name_raw), ['basreng']);
    assert.equal(recap.partner_name_raw, 'Toko C');
    const stock = await createLocalInterpreter({ prisma, chooser: chooser('cek_stok', { produk: ['stok', 'brp'] }) })
        .interpret({ text: 'stok brp', business_date: '2026-12-12' });
    assert.deepEqual(stock.items, []);
});

async function interpretSale(text, args) {
    const { createLocalInterpreter } = await import('../src/bot/nlu/interpreter.js');
    const sent = [];
    const prisma = {
        product: { findMany: async () => [
            { id: 'b', sku: 'SKU-0001', name: 'Basreng', unit: 'bal', stock: 9 },
            { id: 'k', sku: 'SKU-0005', name: 'Kacang Atom', unit: 'pak', stock: 9 },
        ] },
        partner: { findMany: async () => [{ name: 'Toko A' }, { name: 'Toko B' }] },
    };
    const chooser = { async chooseTool(input) { sent.push(input); return { name: 'catat_penjualan', args }; } };
    const result = await createLocalInterpreter({ prisma, chooser }).interpret({ text, business_date: SAT });
    return { result, sent };
}

test('interpreter: sebutan pembeli langsung bukan nama mitra atau produk', async () => {
    const items = [{ produk: 'kacang atom', jumlah: 1, satuan: 'pak' }, { produk: 'basreng', jumlah: 2, satuan: 'bal' }];
    for (const buyer of ['pembeli langsung', 'non mitra', 'bukan mitra', 'tanpa mitra']) {
        // Model bisa salah menaruh sebutannya di penerima, di produk, atau melupakannya sama sekali.
        for (const args of [{ items, penerima: buyer }, { items: [...items, { produk: buyer }] }, { items }]) {
            const { result } = await interpretSale(`1 pak kacang atom dan 2 bal basreng ke ${buyer}`, args);
            assert.equal(result.partner_name_raw, null, buyer);
            assert.deepEqual(result.missing_fields, [], buyer);
            assert.deepEqual(result.items.map((i) => i.product_id), ['k', 'b'], buyer);
            assert.equal(result.mixed_recipients, false, buyer);
        }
    }
});

test('interpreter: pack dibaca sebagai pak', async () => {
    const { result, sent } = await interpretSale('1 PACK kacang atom eceran', {
        items: [{ produk: 'kacang atom', jumlah: 1, satuan: 'pack' }], pembeli_langsung: true,
    });
    assert.equal(sent[0].text, '1 pak kacang atom eceran');
    assert.equal(result.items[0].unit, 'pak');
});

test('interpreter: penerima campuran ditandai, penerima sama dan "langsung kirim" tidak', async () => {
    const item = (produk, jumlah, satuan, penerima) => ({ produk, jumlah, satuan, ...(penerima ? { penerima } : {}) });
    const flag = async (text, args) => (await interpretSale(text, args)).result;
    const mixed = await flag('1 pak kacang atom ke toko a, 1 bal basreng ke non mitra',
        { items: [item('kacang atom', 1, 'pak'), item('basreng', 1, 'bal')], penerima: 'MITRA_1' });
    assert.equal(mixed.mixed_recipients, true);
    assert.equal(mixed.partner_name_raw, null);
    assert.equal((await flag('1 pak kacang atom ke toko a, 1 bal basreng langsung',
        { items: [item('kacang atom', 1, 'pak', 'MITRA_1'), item('basreng', 1, 'bal', 'langsung')] })).mixed_recipients, true);
    assert.equal((await flag('1 pak kacang atom ke toko X, 1 bal basreng ke toko Y',
        { items: [item('kacang atom', 1, 'pak', 'toko X'), item('basreng', 1, 'bal', 'toko Y')] })).mixed_recipients, true);
    const same = await flag('langsung kirim 1 pak kacang atom dan 1 bal basreng ke toko a',
        { items: [item('kacang atom', 1, 'pak', 'MITRA_1'), item('basreng', 1, 'bal', 'Toko A')], penerima: 'MITRA_1' });
    assert.equal(same.mixed_recipients, false);
    assert.equal(same.partner_name_raw, 'Toko A');
});

test('interpreter: penerima campuran tetap ketahuan saat model membuang penerima kedua (eval pc-003, pc-004)', async () => {
    const items = [{ produk: 'basreng', jumlah: 1, satuan: 'bal' }, { produk: 'kacang atom', jumlah: 2, satuan: 'pak' }];
    for (const [text, args] of [
        ['toko a ambil 1 bal basreng, 2 pak kacang atom langsung', { items, penerima: 'MITRA_1' }],
        ['1 bal basreng ke warung X, 2 pak kacang atom ke warung Y', { items }],
    ]) {
        const { result } = await interpretSale(text, args);
        assert.equal(result.mixed_recipients, true, text);
        assert.deepEqual(result.missing_fields, [], text);
    }
    const one = (await interpretSale('1 bal basreng dan 2 pak kacang atom ke warung X tadi pagi', { items, penerima: 'warung X' })).result;
    assert.equal(one.mixed_recipients, false);
    assert.equal(one.partner_name_raw, 'warung X');
});

test('interpreter: kata "penjualan" bukan produk (eval cp-026)', async () => {
    const { result } = await interpretSale('catat penjualan dong', { items: [{ produk: 'penjualan' }] });
    assert.deepEqual(result.items, []);
    assert.deepEqual(result.missing_fields, ['produk', 'jumlah', 'penerima']);
});

async function interpretStockIn(text, items, tool = 'catat_barang_masuk') {
    const { createLocalInterpreter } = await import('../src/bot/nlu/interpreter.js');
    const prisma = {
        product: { findMany: async () => [
            { id: 'b', sku: 'SKU-0001', name: 'Basreng', unit: 'bal', stock: 9 },
            { id: 'k', sku: 'SKU-0005', name: 'Kacang Atom', unit: 'pak', stock: 9 },
        ] },
        partner: { findMany: async () => [] },
    };
    const chooser = { async chooseTool() { return { name: tool, args: { items } }; } };
    return createLocalInterpreter({ prisma, chooser }).interpret({ text, business_date: SAT });
}

test('interpreter: barang masuk beberapa produk dikembalikan sebagai items[] lengkap', async () => {
    const result = await interpretStockIn('masuk 10 bal basreng sama 5 pak kacang atom',
        [{ produk: 'basreng', jumlah: 10, satuan: 'bal' }, { produk: 'kacang atom', jumlah: 5, satuan: 'pak' }]);
    assert.deepEqual(result.items.map((i) => [i.product_id, i.quantity, i.unit]), [['b', 10, 'bal'], ['k', 5, 'pak']]);
    assert.deepEqual(result.missing_fields, []);
    assert.equal(result.partner_name_raw, null);
});

test('interpreter: baris barang masuk yang tidak terbaca menahan seluruh batch, bukan hilang diam-diam', async () => {
    // "kripik bayam" dibetulkan model jadi nama yang tidak ada di pesan: barisnya dibuang, batch tidak boleh lanjut tanpanya.
    const result = await interpretStockIn('masuk 10 bal basreng sama 5 pak kripik bayam',
        [{ produk: 'basreng', jumlah: 10, satuan: 'bal' }, { produk: 'keripik bayam', jumlah: 5, satuan: 'pak' }]);
    assert.deepEqual(result.missing_fields, ['produk']);
});

test('interpreter: jumlah yang dilupakan model diisi dari angka tepat di depan nama produknya', async () => {
    const read = async (text, tool, items) => (await interpretStockIn(text, items, tool)).items
        .map((i) => [i.product_name_raw, i.quantity, i.unit]);
    assert.deepEqual(await read('jual 3 toples makaroni ke toko X potong 2 ribu', 'catat_penjualan',
        [{ produk: 'makaroni', satuan: 'toples' }]), [['makaroni', 3, 'toples']]);
    assert.deepEqual(await read('masuk 10 bal basreng, 5 bal kerupuk', 'catat_barang_masuk',
        [{ produk: 'basreng' }, { produk: 'kerupuk', jumlah: 5, satuan: 'bal' }]),
    [['basreng', 10, 'bal'], ['kerupuk', 5, 'bal']]);
    // Tidak pernah menebak: rentang, pecahan, nominal, jumlah milik produk lain, dan baris dobel tetap kosong.
    for (const [text, produk] of [
        ['masuk 1-2 bal basreng', 'basreng'], ['masuk 1,5 bal basreng', 'basreng'], ['masuk basreng 20 ribu', 'basreng'],
        ['masuk 5 bal kerupuk sama basreng', 'basreng'], ['masuk 2 bal basreng, 3 bal basreng', 'basreng'],
    ]) assert.equal((await read(text, 'catat_barang_masuk', [{ produk }]))[0][1], null, text);
});

test('interpreter: kemasan di luar katalog yang ikut tersalin model bukan bagian nama produk', async () => {
    const res = await interpretStockIn('masuk 4 dus basreng', [{ produk: 'dus basreng', jumlah: 4 }]);
    assert.deepEqual(res.items.map((i) => [i.product_name_raw, i.matched, i.quantity, i.unit]), [['basreng', true, 4, null]]);
});
