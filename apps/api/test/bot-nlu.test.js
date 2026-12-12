// Modul NLU bot di dalam api: pencocokan katalog dan tanggal/periode (kode, bukan LLM).
// Kasus sama dengan apps/ai-service/tests/test_dates.py supaya perilakunya tidak bergeser saat dipindah.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mentionedDate, findPeriod } from '../src/bot/nlu/dates.js';
import { createCatalog } from '../src/bot/nlu/catalog.js';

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
