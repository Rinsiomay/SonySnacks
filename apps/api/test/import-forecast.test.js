// Membuktikan impor perkiraan FS-11: keluaran predict_forecast.py tersimpan di revenue_forecasts
// (termasuk insufficient_data dengan revenue dan method NULL), periode/enum/CHECK yang salah ditolak tanpa
// menulis apa pun, dan impor ulang tidak membuat baris ganda per (horizon, period_from).
// PERHATIAN: tes ini mengosongkan revenue_forecasts di database .env.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { nextPeriods } from '../prisma/import-forecast.js';
import { businessDateToday } from '../src/utils/business-date.js';
import { connect } from './helpers/db.js';

const HANDOFF = path.resolve('../../data-science/hasil/handoff');
const METHOD = 'Stage2_Hybrid_SARIMAX_MA56_Kal4Fase';
const REASON = 'Cakupan data operasional 28 hari terakhir hanya 0/28 hari (minimum >=14 hari; total historis 857 hari).';

function runImport(args) {
  return spawnSync(process.execPath, ['prisma/import-forecast.js', ...args], { encoding: 'utf8' });
}

let client;
let dir;
function writeJson(name, payload) {
  const file = path.join(dir, name);
  writeFileSync(file, typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2));
  return file;
}

// Bentuk keluaran predict_forecast.py untuk as_of hari ini (Asia/Jakarta).
const today = businessDateToday().ymd;
function validPayload({ weekRevenue = 48000000, updatedAt = '2026-12-13T16:30:00Z' } = {}) {
  const p = nextPeriods(today);
  return {
    as_of_date: today,
    forecasts: [
      { horizon: 'week', period_from: p.week.from, period_to: p.week.to, revenue: weekRevenue, status: 'available',
        method: METHOD, reason: null, updated_at: updatedAt },
      { horizon: 'month', period_from: p.month.from, period_to: p.month.to, revenue: null, status: 'insufficient_data',
        method: null, reason: REASON, updated_at: updatedAt },
    ],
  };
}

async function storedRows() {
  const { rows } = await client.query(
    `SELECT horizon::text, period_from::text, period_to::text, revenue::text, status::text, method, reason,
            to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS updated_at
     FROM revenue_forecasts ORDER BY 1, 2`); // horizon sebagai teks: month lalu week
  return rows;
}

before(async () => {
  client = await connect();
  await client.query('DELETE FROM revenue_forecasts');
  dir = mkdtempSync(path.join(os.tmpdir(), 'fs11-perkiraan-'));
});
after(async () => {
  await client?.query('DELETE FROM revenue_forecasts');
  await client?.end();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

describe('periode minggu dan bulan kalender berikutnya (sama dengan predict_forecast.py)', () => {
  test('Rabu 9 Des 2026: minggu 14–20 Des, bulan Januari 2027', () => {
    assert.deepEqual(nextPeriods('2026-12-09'), {
      week: { from: '2026-12-14', to: '2026-12-20' }, month: { from: '2027-01-01', to: '2027-01-31' },
    });
  });
  test('Minggu memberi Senin besok; Senin memberi Senin depan; Februari kabisat', () => {
    assert.equal(nextPeriods('2026-12-13').week.from, '2026-12-14');
    assert.equal(nextPeriods('2026-12-14').week.from, '2026-12-21');
    assert.deepEqual(nextPeriods('2028-01-15').month, { from: '2028-02-01', to: '2028-02-29' });
  });
});

describe('impor berkas valid', () => {
  test('menyimpan available dan insufficient_data dengan revenue dan method NULL, updated_at dari berkas', async () => {
    const file = writeJson('valid.json', validPayload());
    const result = runImport(['--file', file]);
    assert.equal(result.status, 0, `impor gagal: ${result.stderr}`);
    const p = nextPeriods(today);
    assert.deepEqual(await storedRows(), [
      { horizon: 'month', period_from: p.month.from, period_to: p.month.to, revenue: null, status: 'insufficient_data',
        method: null, reason: REASON, updated_at: '2026-12-13T16:30:00Z' },
      { horizon: 'week', period_from: p.week.from, period_to: p.week.to, revenue: '48000000', status: 'available',
        method: METHOD, reason: null, updated_at: '2026-12-13T16:30:00Z' },
    ]);
  });

  test('impor ulang berkas yang sama tidak membuat baris ganda', async () => {
    const result = runImport(['--file', path.join(dir, 'valid.json')]);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /mengganti 1 baris lama/);
    const { rows } = await client.query(
      'SELECT horizon, period_from, count(*)::int AS n FROM revenue_forecasts GROUP BY 1, 2');
    assert.equal(rows.length, 2);
    assert.ok(rows.every((r) => r.n === 1));
  });

  test('berkas baru untuk periode yang sama menggantikan nilai lama', async () => {
    const file = writeJson('revisi.json', validPayload({ weekRevenue: 50000000, updatedAt: '2026-12-13T17:00:00+07:00' }));
    assert.equal(runImport(['--file', file]).status, 0);
    const rows = await storedRows();
    assert.equal(rows.length, 2);
    assert.equal(rows.find((r) => r.horizon === 'week').revenue, '50000000');
    assert.equal(rows[0].updated_at, '2026-12-13T10:00:00Z');
  });

  test('method dan reason berupa string kosong disimpan sebagai NULL', async () => {
    const payload = validPayload();
    payload.forecasts[0].reason = '';
    payload.forecasts[1].method = '';
    assert.equal(runImport(['--file', writeJson('kosong.json', payload)]).status, 0);
    const rows = await storedRows();
    assert.equal(rows.find((r) => r.horizon === 'week').reason, null);
    assert.equal(rows.find((r) => r.horizon === 'month').method, null);
  });
});

describe('perkiraan contoh di hasil/handoff', () => {
  const examples = JSON.parse(readFileSync(path.join(HANDOFF, 'revenue_forecasts.json'), 'utf8'));
  const fallback = { as_of_date: '2026-10-25', forecasts: examples.fallback_insufficient_data_example };

  test('berkas contoh revenue_forecasts.json bukan bentuk predict_forecast.py dan ditolak', async () => {
    const before = await storedRows();
    const result = runImport(['--file', path.join(HANDOFF, 'revenue_forecasts.json')]);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /as_of_date/);
    assert.deepEqual(await storedRows(), before);
  });

  test('contoh fallback (as_of 2026-10-25) ditolak untuk hari ini karena periodenya sudah lewat', async () => {
    const before = await storedRows();
    const result = runImport(['--file', writeJson('fallback.json', fallback)]);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /lebih dari 7 hari sebelum hari ini/);
    assert.deepEqual(await storedRows(), before);
  });

  test('contoh fallback bisa dipakai di tes lokal dengan --today', async () => {
    const result = runImport(['--file', path.join(dir, 'fallback.json'), '--today', '2026-10-26']);
    assert.equal(result.status, 0, result.stderr);
    const { rows } = await client.query(
      `SELECT horizon::text, revenue, method, status::text FROM revenue_forecasts
       WHERE period_from IN ('2026-10-26', '2026-11-01') ORDER BY horizon`);
    assert.deepEqual(rows, [
      { horizon: 'month', revenue: null, method: null, status: 'insufficient_data' },
      { horizon: 'week', revenue: null, method: null, status: 'insufficient_data' },
    ]);
  });

  test('--today tidak boleh dipakai bersama --allow-remote', () => {
    const result = runImport(['--file', path.join(dir, 'fallback.json'), '--today', '2026-10-26', '--allow-remote']);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /--today hanya untuk tes di database lokal/);
  });
});

describe('berkas tidak valid ditolak dan tidak menulis apa pun', () => {
  const p = nextPeriods(today);
  const edit = (fn) => { const payload = validPayload(); fn(payload); return payload; };
  const cases = [
    { name: 'minggu bukan minggu kalender berikutnya', error: /forecasts\[0\]: periode .* bukan minggu kalender berikutnya/,
      payload: edit((x) => { x.forecasts[0].period_from = p.month.from; x.forecasts[0].period_to = p.month.to; }) },
    { name: 'period_to sebelum period_from', error: /forecasts\[1\]: period_to .* sebelum period_from/,
      payload: edit((x) => { x.forecasts[1].period_to = '2020-01-01'; }) },
    { name: 'tanggal periode tidak valid', error: /forecasts\[0\]: period_from "2026-13-01"/,
      payload: edit((x) => { x.forecasts[0].period_from = '2026-13-01'; }) },
    { name: 'horizon di luar enum', error: /forecasts\[0\]: horizon "day"/,
      payload: edit((x) => { x.forecasts[0].horizon = 'day'; }) },
    { name: 'horizon ganda', error: /forecasts\[1\]: horizon week ganda/,
      payload: edit((x) => { x.forecasts[1] = { ...x.forecasts[0] }; }) },
    { name: 'status di luar enum', error: /forecasts\[0\]: status "ok"/,
      payload: edit((x) => { x.forecasts[0].status = 'ok'; }) },
    { name: 'status not_configured', error: /not_configured tidak disimpan/,
      payload: edit((x) => { x.forecasts[1].status = 'not_configured'; }) },
    { name: 'available tanpa revenue (CHECK)', error: /status available wajib revenue/,
      payload: edit((x) => { x.forecasts[0].revenue = null; }) },
    { name: 'available dengan revenue negatif (CHECK)', error: /status available wajib revenue/,
      payload: edit((x) => { x.forecasts[0].revenue = -1; }) },
    { name: 'available tanpa method (Q-05)', error: /status available wajib method/,
      payload: edit((x) => { x.forecasts[0].method = null; }) },
    { name: 'insufficient_data dengan revenue (CHECK)', error: /status insufficient_data wajib revenue null/,
      payload: edit((x) => { x.forecasts[1].revenue = 1000; }) },
    { name: 'insufficient_data tanpa reason (CHECK)', error: /status insufficient_data wajib reason/,
      payload: edit((x) => { x.forecasts[1].reason = null; }) },
    { name: 'insufficient_data dengan method (Q-05)', error: /status insufficient_data wajib method null/,
      payload: edit((x) => { x.forecasts[1].method = METHOD; }) },
    { name: 'method lebih dari 100 karakter', error: /method harus teks maksimal 100 karakter/,
      payload: edit((x) => { x.forecasts[0].method = 'm'.repeat(101); }) },
    { name: 'reason lebih dari 255 karakter', error: /reason harus teks maksimal 255 karakter/,
      payload: edit((x) => { x.forecasts[1].reason = 'r'.repeat(256); }) },
    { name: 'updated_at tanpa zona waktu', error: /updated_at "2026-12-13 16:30:00"/,
      payload: edit((x) => { x.forecasts[0].updated_at = '2026-12-13 16:30:00'; }) },
    { name: 'as_of_date di masa depan', error: /masih di masa depan/,
      payload: edit((x) => { x.as_of_date = '2999-01-01'; }) },
    { name: 'forecasts kosong', error: /forecasts harus array/,
      payload: edit((x) => { x.forecasts = []; }) },
    { name: 'bukan JSON', error: /tidak bisa dibaca sebagai JSON/, payload: '{ as_of_date: ' },
  ];
  for (const { name, payload, error } of cases) {
    test(name, async () => {
      const before = await storedRows();
      const result = runImport(['--file', writeJson(`${name}.json`, payload)]);
      assert.notEqual(result.status, 0, 'impor seharusnya gagal');
      assert.match(result.stderr, error);
      assert.deepEqual(await storedRows(), before);
    });
  }

  test('menolak DATABASE_URL bukan localhost tanpa --allow-remote', () => {
    const result = spawnSync(process.execPath, ['prisma/import-forecast.js', '--file', path.join(dir, 'valid.json')],
      { env: { ...process.env, DATABASE_URL: 'postgresql://u:p@db.contoh.invalid:5432/sonysnacks' }, encoding: 'utf8' });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /bukan database lokal.*--allow-remote/);
  });
});
