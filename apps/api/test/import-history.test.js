// Membuktikan impor histori FS-11: CSV serahan DS masuk utuh (857 baris, Rp6.774.060.500), aman diulang,
// pola ganti sumber dalam satu transaksi, dan berkas rusak ditolak tanpa menulis apa pun.
// PERHATIAN: tes ini mengosongkan historical_daily_revenue di database .env.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { connect } from './helpers/db.js';

const HEADER = 'date,revenue,source,revenue_definition,is_dummy';
const DS_ROWS = 857;
const DS_TOTAL = '6774060500';

function runImport(args = [], env = {}) {
  return spawnSync(process.execPath, ['prisma/import-history.js', ...args],
    { env: { ...process.env, HISTORICAL_ACTIVE_SOURCE: '', ...env }, encoding: 'utf8' });
}

let client;
let dir;
function writeCsv(name, lines) {
  const file = path.join(dir, name);
  writeFileSync(file, `${lines.join('\r\n')}\r\n`);
  return file;
}

async function summary() {
  const { rows } = await client.query(
    `SELECT count(*)::int AS row_count, COALESCE(sum(revenue), 0)::text AS total,
            min(date)::text AS min_date, max(date)::text AS max_date,
            array_agg(DISTINCT source ORDER BY source) AS sources
     FROM historical_daily_revenue`);
  return rows[0];
}

function assertImported(result) {
  assert.equal(result.status, 0, `impor gagal: ${result.stderr}`);
}

before(async () => {
  client = await connect();
  await client.query('TRUNCATE historical_daily_revenue');
  dir = mkdtempSync(path.join(os.tmpdir(), 'fs11-histori-'));
});
after(async () => {
  await client?.end();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

describe('CSV serahan Data Science', () => {
  test('impor menghasilkan 857 baris, total 6774060500, 2023-07-31 s.d. 2026-10-25', async () => {
    const result = runImport();
    assertImported(result);
    assert.match(result.stdout, /857 baris, total pendapatan 6774060500/);
    assert.deepEqual(await summary(), {
      row_count: DS_ROWS, total: DS_TOTAL, min_date: '2023-07-31', max_date: '2026-10-25', sources: ['sony_buku_v1'],
    });
    const { rows } = await client.query(
      `SELECT count(*) FILTER (WHERE revenue = 0)::int AS zero_days,
              count(*) FILTER (WHERE is_dummy)::int AS dummy_rows,
              count(*) FILTER (WHERE revenue_definition <> 'setelah_diskon')::int AS other_definition
       FROM historical_daily_revenue`);
    assert.deepEqual(rows[0], { zero_days: 25, dummy_rows: 0, other_definition: 0 });
  });

  test('menjalankan impor dua kali tetap 857 baris tanpa baris baru', async () => {
    const result = runImport();
    assertImported(result);
    assert.match(result.stdout, /baris baru: 0, baris sudah ada \(diperbarui\): 857/);
    const s = await summary();
    assert.equal(s.row_count, DS_ROWS);
    assert.equal(s.total, DS_TOTAL);
  });
});

describe('pola ganti sumber', () => {
  test('sumber aktif berpindah ke v2: baris v1 hilang, hanya baris v2 yang tersisa', async () => {
    const file = writeCsv('v2.csv', [
      HEADER,
      '2023-07-31,900000,sony_buku_v2_tes,setelah_diskon,False',
      '2026-10-25,1000000,sony_buku_v2_tes,setelah_diskon,False',
      '2026-10-26,0,sony_buku_v2_tes,setelah_diskon,false',
    ]);
    const result = runImport(['--file', file], { HISTORICAL_ACTIVE_SOURCE: 'sony_buku_v2_tes' });
    assertImported(result);
    assert.match(result.stdout, new RegExp(`dihapus: ${DS_ROWS} baris sumber lain \\(sony_buku_v1\\)`));
    assert.deepEqual(await summary(), {
      row_count: 3, total: '1900000', min_date: '2023-07-31', max_date: '2026-10-26', sources: ['sony_buku_v2_tes'],
    });
  });

  test('kembali ke v1 memulihkan 857 baris dan menghapus v2', async () => {
    assertImported(runImport());
    assert.deepEqual(await summary(), {
      row_count: DS_ROWS, total: DS_TOTAL, min_date: '2023-07-31', max_date: '2026-10-25', sources: ['sony_buku_v1'],
    });
  });

  test('hapus label lama dan tulis label baru satu transaksi: gagal saat menulis v2, v1 tetap utuh', async () => {
    // Trigger sementara menggagalkan INSERT v2 setelah DELETE v1 sudah berjalan di transaksi yang sama.
    await client.query(`CREATE FUNCTION fs11_tes_gagal() RETURNS trigger LANGUAGE plpgsql AS
      $$ BEGIN RAISE EXCEPTION 'gagal disengaja oleh tes'; END $$`);
    await client.query(`CREATE TRIGGER fs11_tes_gagal BEFORE INSERT ON historical_daily_revenue
      FOR EACH ROW WHEN (NEW.source = 'sony_buku_v2_gagal') EXECUTE FUNCTION fs11_tes_gagal()`);
    try {
      const file = writeCsv('v2-gagal.csv', [HEADER, '2026-10-26,5000,sony_buku_v2_gagal,setelah_diskon,False']);
      const result = runImport(['--file', file], { HISTORICAL_ACTIVE_SOURCE: 'sony_buku_v2_gagal' });
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /gagal disengaja oleh tes/);
    } finally {
      await client.query('DROP TRIGGER fs11_tes_gagal ON historical_daily_revenue');
      await client.query('DROP FUNCTION fs11_tes_gagal()');
    }
    assert.deepEqual(await summary(), {
      row_count: DS_ROWS, total: DS_TOTAL, min_date: '2023-07-31', max_date: '2026-10-25', sources: ['sony_buku_v1'],
    });
  });
});

describe('berkas tidak valid ditolak dengan nomor baris dan tidak menulis apa pun', () => {
  const ok = '2026-10-26,1000,sony_buku_v1,setelah_diskon,False';
  const cases = [
    { name: 'revenue negatif', lines: [HEADER, ok, '2026-10-27,-5,sony_buku_v1,setelah_diskon,False'], error: /baris 3: revenue "-5"/ },
    { name: 'revenue desimal', lines: [HEADER, '2026-10-27,10.5,sony_buku_v1,setelah_diskon,False'], error: /baris 2: revenue "10\.5"/ },
    { name: 'revenue kosong (bukan NULL)', lines: [HEADER, '2026-10-27,,sony_buku_v1,setelah_diskon,False'], error: /baris 2: revenue ""/ },
    { name: 'enum revenue_definition salah', lines: [HEADER, '2026-10-27,1000,sony_buku_v1,bersih,False'], error: /baris 2: revenue_definition "bersih"/ },
    { name: 'tanggal ganda', lines: [HEADER, ok, ok], error: /baris 3: date 2026-10-26 ganda, sudah ada di baris 2/ },
    { name: 'is_dummy tidak dikenal', lines: [HEADER, '2026-10-27,1000,sony_buku_v1,setelah_diskon,No'], error: /baris 2: is_dummy "No"/ },
    { name: 'header salah', lines: ['tanggal,omzet,source,revenue_definition,is_dummy', ok], error: /baris 1: header harus/ },
    { name: 'tanggal tidak ada di kalender', lines: [HEADER, '2026-02-30,1000,sony_buku_v1,setelah_diskon,False'], error: /baris 2: date "2026-02-30"/ },
    { name: 'source bukan sumber aktif', lines: [HEADER, ok, '2026-10-27,1000,sony_buku_v2,setelah_diskon,False'], error: /baris 3: source "sony_buku_v2" bukan sumber aktif "sony_buku_v1"/ },
    { name: 'jumlah kolom salah', lines: [HEADER, '2026-10-27,1000,sony_buku_v1,setelah_diskon'], error: /baris 2: harus 5 kolom/ },
    { name: 'hanya header', lines: [HEADER], error: /tidak berisi baris data/ },
  ];
  for (const { name, lines, error } of cases) {
    test(name, async () => {
      const result = runImport(['--file', writeCsv(`${name}.csv`, lines)]);
      assert.notEqual(result.status, 0, 'impor seharusnya gagal');
      assert.match(result.stderr, /tidak ada yang ditulis/);
      assert.match(result.stderr, error);
      const s = await summary();
      assert.equal(s.row_count, DS_ROWS);
      assert.equal(s.total, DS_TOTAL);
    });
  }
});

describe('penjaga database', () => {
  test('menolak DATABASE_URL bukan localhost tanpa --allow-remote, sebelum membaca berkas', () => {
    const result = runImport([], { DATABASE_URL: 'postgresql://u:p@db.contoh.invalid:5432/sonysnacks' });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /bukan database lokal.*--allow-remote/);
  });

  test('berkas tidak ada ditolak', () => {
    const result = runImport(['--file', path.join(dir, 'tidak-ada.csv')]);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /tidak bisa dibaca/);
  });
});
