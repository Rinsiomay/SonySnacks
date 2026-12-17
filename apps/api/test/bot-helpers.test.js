// Tes murni (tanpa database) untuk pembantu bot FS-08: UUIDv5 kunci idempotensi dari message_id,
// deteksi tanggal selain business_date, dan pembacaan WHATSAPP_OWNER_NUMBERS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import Joi from 'joi';
import { messageIdempotencyKey, uuidv5 } from '../src/bot/idempotency-key.js';
import { mentionsOtherDate } from '../src/bot/date-mention.js';
import { loadBotConfig } from '../src/bot/config.js';
import { parseSalePricing } from '../src/bot/sale-pricing.js';
import { mentionedRecipients } from '../src/bot/recipients.js';
test('uuidv5 sama dengan vektor uuid5 Python dan kunci pesan deterministik serta sah', () => {
    assert.equal(uuidv5('6ba7b810-9dad-11d1-80b4-00c04fd430c8', 'python.org'), '886313e1-3b8a-5372-9b90-0c9aee199e5d');
    const a = messageIdempotencyKey('wamid.satu');
    assert.equal(a, messageIdempotencyKey('wamid.satu'));
    assert.notEqual(a, messageIdempotencyKey('wamid.dua'));
    assert.equal(a[14], '5');
    assert.equal(Joi.string().guid().validate(a).error, undefined);
});
test('mentionsOtherDate menandai tanggal selain business_date', () => {
    const today = '2026-12-10';
    for (const text of ['kemarin masuk 20 bal basreng', 'masuk 20 bal tgl 3', '1/1/2020 masuk 5 bal', 'masuk 5 mei',
        'masuk 20 bal 2026-12-09', '31/2 masuk 3 bal']) {
        assert.equal(mentionsOtherDate(text, today), true, text);
    }
    for (const text of ['masuk 20 bal basreng dari pabrik', 'hari ini masuk 20 bal', 'masuk 20 bal 2026-12-10',
        'masuk 20 bal 10/12', 'tgl 10 masuk 20 bal', '10 desember 2026 masuk 5 bal']) {
        assert.equal(mentionsOtherDate(text, today), false, text);
    }
});
test('loadBotConfig membaca nomor dengan pemetaan username opsional dan kunci internal', () => {
    const config = loadBotConfig({ WHATSAPP_OWNER_NUMBERS: '+62 800-0000-0001:admin, 6280000000002' });
    assert.deepEqual([...config.ownerNumbers], ['6280000000001', '6280000000002']);
    assert.deepEqual([...config.ownerUsers], [['6280000000001', 'admin']]);
    const empty = loadBotConfig({});
    assert.equal(empty.ownerNumbers.size, 0);
    assert.equal(empty.ownerUsers.size, 0);
    assert.equal(empty.aiInternalKey, '');
    assert.equal(loadBotConfig({ AI_SERVICE_INTERNAL_KEY: 'x' }).aiInternalKey, 'x');
});

test('potongan satuan dibaca sebagai rupiah eksak; nominal atau instruksi meragukan perlu klarifikasi', () => {
    const items = [{ raw: 'basreng', name: 'Basreng', unit: 'bal', quantity: 3 }];
    const parse = (tail) => parseSalePricing(`jual 3 bal basreng ke Toko 1234 ${tail}`, items, 'Toko 1234');
    assert.deepEqual(parse(''), { status: 'none' });
    assert.deepEqual(parse('potong 2,5rb per bal'), {
        status: 'ready', items: [{ discount: { type: 'rp', value: '7500' } }], discount: null,
    });
    for (const price of ['@13rb', 'harga satuan Rp13.000', 'harga per bal 13rb']) {
        assert.deepEqual(parseSalePricing(`jual 3 bal basreng ${price} ke Toko 1234`, items, 'Toko 1234'), {
            status: 'ready', items: [{ sale_price: '13000' }], discount: null,
        });
    }
    for (const tail of ['potong 2.500rb total', '13.000 per bal', '13000.', '5 persen', 'jangan diskon 5% total',
        'diskon Rp2.000 total atau Rp2.000 per bal', 'diskon 5% total plus potong 2rb']) {
        assert.equal(parse(tail).status, 'clarify', tail);
    }
});

test('diskon dengan pembeli langsung dan satuan pack dibaca tanpa klarifikasi', () => {
    const items = [
        { raw: 'kacang atom', name: 'Kacang Atom', unit: 'pak', quantity: 1 },
        { raw: 'basreng', name: 'Basreng', unit: 'bal', quantity: 2 },
    ];
    const parse = (tail) => parseSalePricing(`1 pack kacang atom dan 2 bal basreng ${tail}`, items, null);
    const total = { status: 'ready', items: [{}, {}], discount: { type: 'persen', value: '5' } };
    for (const buyer of ['pembeli langsung', 'non mitra', 'non-mitra', 'bukan mitra', 'langsung']) {
        assert.deepEqual(parse(`diskon 5% total ke ${buyer}`), total, buyer);
    }
    assert.deepEqual(parse('harga 13rb per pack untuk kacang atom'), {
        status: 'ready', items: [{ sale_price: '13000' }, {}], discount: null,
    });
});

test('mentionedRecipients mengumpulkan penerima berbeda di satu pesan', () => {
    const partners = ['Toko A', 'Toko B', 'Mitra Dummy Sales 01'];
    for (const [text, count] of [
        ['1 pak kacang atom ke Mitra Dummy Sales 01, 1 bal basreng ke non mitra', 2],
        ['1 bal basreng toko a, 2 bal kerupuk TOKO B', 2],
        ['1 bal basreng ke toko A, 2 bal kerupuk ke Toko A', 1],
        ['1 bal basreng ke pembeli langsung, 1 pak atom eceran', 1],
        ['langsung kirim 2 bal basreng ke Toko A', 1],
        ['2 bal basreng', 0],
        // Penerima yang belum terdaftar; model sering membuang yang kedua (eval pc-004).
        ['1 bal basreng ke warung X, 1 bal kerupuk ke warung Y', 2],
        ['1 bal basreng ke warung Bu Ani dan 1 bal kerupuk ke warung Bu Siti', 2],
        ['1 bal basreng ke toko A, 1 bal kerupuk ke warung X', 2],
        ['1 bal basreng ke warung X tadi pagi, 1 bal kerupuk ke warung X', 1],
        ['2 bal basreng ke toko, 1 bal kerupuk', 0],
        // "langsung" milik satu barang (eval pc-003), bukan keterangan cara kirim.
        ['toko A ambil 1 bal basreng, 2 pak kacang atom langsung', 2],
        ['1 bal basreng ke toko A, 2 pak kacang atom ke langsung', 2],
        ['kirim 3 bal kerupuk ke toko A langsung', 1],
        ['kirim ke toko A langsung, 3 bal kerupuk', 1],
    ]) assert.equal(mentionedRecipients(text, partners).length, count, text);
});
