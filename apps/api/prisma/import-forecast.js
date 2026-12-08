// Impor hasil perkiraan serahan Data Science ke `revenue_forecasts` (FS-11, kontrak-api §9, Q-05).
// Berkas = keluaran data-science/scripts/predict_forecast.py:
//   { as_of_date, forecasts: [ { horizon, period_from, period_to, revenue, status, method, reason, updated_at } ] }
// - Periode wajib minggu kalender (Senin–Minggu) dan bulan kalender sesudah as_of_date, persis seperti
//   predict_forecast.py menghitungnya.
// - as_of_date paling lama 7 hari sebelum hari ini (Asia/Jakarta) dan tidak di masa depan, supaya perkiraan
//   contoh di hasil/handoff/ (periodenya sudah lewat) tertolak. --today hanya untuk tes di database lokal.
// - Tabel tidak punya unique key: dalam satu transaksi, baris lama dengan (horizon, period_from) yang sama
//   dihapus lalu baris baru dibuat, jadi impor ulang tidak membuat baris ganda.
// - status not_configured tidak disimpan: API menjawab not_configured bila belum ada baris sama sekali.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createPrisma } from '../src/db.js';
import { businessDateToday } from '../src/utils/business-date.js';
import { ImportError, assertLocalDatabase, parseArgs, parseYmd, runIfMain, toYmd } from './import-shared.js';

const HORIZONS = new Set(['week', 'month']);
const STORED_STATUSES = new Set(['available', 'insufficient_data']);
const MAX_AS_OF_AGE_DAYS = 7; // satu siklus pembaruan mingguan Q-05
const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
const DAY_MS = 86_400_000;

// Minggu dan bulan kalender berikutnya dari as_of, sama dengan predict_forecast.py:
// minggu = Senin sesudah as_of (as_of Senin → Senin depan), bulan = bulan sesudah bulan as_of.
export function nextPeriods(asOfYmd) {
  const asOf = parseYmd(asOfYmd);
  const weekday = (asOf.getUTCDay() + 6) % 7; // Senin = 0
  const weekFrom = new Date(asOf.getTime() + (7 - weekday) * DAY_MS);
  const year = asOf.getUTCFullYear();
  const month = asOf.getUTCMonth();
  return {
    week: { from: toYmd(weekFrom), to: toYmd(new Date(weekFrom.getTime() + 6 * DAY_MS)) },
    month: { from: toYmd(new Date(Date.UTC(year, month + 1, 1))), to: toYmd(new Date(Date.UTC(year, month + 2, 0))) },
  };
}

const emptyToNull = (value) => (typeof value === 'string' && value.trim() === '' ? null : value);

// Validasi seluruh isi berkas terhadap enum, CHECK revenue_forecasts, Q-05, dan periode yang benar.
export function validateForecastPayload(payload, todayYmd) {
  const errors = [];
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
    return { rows: [], errors: ['isi berkas harus objek { as_of_date, forecasts } keluaran predict_forecast.py'] };
  }
  const asOf = parseYmd(payload.as_of_date);
  if (!asOf) {
    errors.push(`as_of_date "${payload.as_of_date ?? ''}" bukan tanggal YYYY-MM-DD yang valid`);
  } else {
    const ageDays = (parseYmd(todayYmd).getTime() - asOf.getTime()) / DAY_MS;
    if (ageDays < 0) errors.push(`as_of_date ${payload.as_of_date} masih di masa depan (hari ini ${todayYmd}, Asia/Jakarta)`);
    if (ageDays > MAX_AS_OF_AGE_DAYS) {
      errors.push(`as_of_date ${payload.as_of_date} lebih dari ${MAX_AS_OF_AGE_DAYS} hari sebelum hari ini ${todayYmd} `
        + '(Asia/Jakarta); perkiraan lama atau contoh tidak boleh diimpor');
    }
  }
  if (!Array.isArray(payload.forecasts) || payload.forecasts.length === 0) {
    errors.push('forecasts harus array berisi minimal satu perkiraan');
    return { rows: [], errors };
  }
  const expected = asOf ? nextPeriods(payload.as_of_date) : null;
  const seenHorizons = new Set();
  const rows = [];
  payload.forecasts.forEach((item, index) => {
    const at = `forecasts[${index}]`;
    const itemErrors = [];
    if (item === null || typeof item !== 'object' || Array.isArray(item)) {
      errors.push(`${at}: harus objek`);
      return;
    }
    const { horizon, period_from: periodFrom, period_to: periodTo, revenue, status, updated_at: updatedAt } = item;
    const method = emptyToNull(item.method ?? null);
    const reason = emptyToNull(item.reason ?? null);

    if (!HORIZONS.has(horizon)) itemErrors.push(`horizon "${horizon}" harus week atau month`);
    else if (seenHorizons.has(horizon)) itemErrors.push(`horizon ${horizon} ganda`);
    else seenHorizons.add(horizon);

    const from = parseYmd(periodFrom);
    const to = parseYmd(periodTo);
    if (!from) itemErrors.push(`period_from "${periodFrom}" bukan tanggal YYYY-MM-DD yang valid`);
    if (!to) itemErrors.push(`period_to "${periodTo}" bukan tanggal YYYY-MM-DD yang valid`);
    if (from && to && to < from) itemErrors.push(`period_to ${periodTo} sebelum period_from ${periodFrom}`);
    if (from && to && expected && HORIZONS.has(horizon)) {
      const want = expected[horizon];
      if (periodFrom !== want.from || periodTo !== want.to) {
        itemErrors.push(`periode ${periodFrom}..${periodTo} bukan ${horizon === 'week' ? 'minggu' : 'bulan'} kalender `
          + `berikutnya dari as_of_date ${payload.as_of_date} (seharusnya ${want.from}..${want.to})`);
      }
    }

    if (status === 'not_configured') {
      itemErrors.push('status not_configured tidak disimpan; API menjawab not_configured bila belum ada baris');
    } else if (!STORED_STATUSES.has(status)) {
      itemErrors.push(`status "${status}" harus available atau insufficient_data`);
    }
    if (status === 'available') {
      if (!Number.isSafeInteger(revenue) || revenue < 0) itemErrors.push('status available wajib revenue bilangan bulat >= 0');
      if (method === null) itemErrors.push('status available wajib method (label model atau baseline, Q-05)');
    } else if (STORED_STATUSES.has(status)) {
      if (revenue !== null && revenue !== undefined) itemErrors.push(`status ${status} wajib revenue null`);
      if (method !== null) itemErrors.push(`status ${status} wajib method null (Q-05)`);
      if (reason === null) itemErrors.push(`status ${status} wajib reason`);
    }
    if (method !== null && (typeof method !== 'string' || method.length > 100)) {
      itemErrors.push('method harus teks maksimal 100 karakter atau null');
    }
    if (reason !== null && (typeof reason !== 'string' || reason.length > 255)) {
      itemErrors.push('reason harus teks maksimal 255 karakter atau null');
    }
    if (typeof updatedAt !== 'string' || !ISO_TIMESTAMP.test(updatedAt) || Number.isNaN(Date.parse(updatedAt))) {
      itemErrors.push(`updated_at "${updatedAt ?? ''}" harus waktu ISO 8601 dengan zona, mis. 2026-12-13T16:30:00Z`);
    }

    for (const message of itemErrors) errors.push(`${at}: ${message}`);
    if (itemErrors.length === 0) {
      rows.push({
        horizon,
        periodFrom: from,
        periodTo: to,
        revenue: status === 'available' ? BigInt(revenue) : null,
        status,
        method,
        reason,
        updatedAt: new Date(updatedAt),
      });
    }
  });
  return { rows, errors };
}

async function writeForecasts(prisma, rows) {
  return prisma.$transaction(async (tx) => {
    // Tanpa unique key, kunci ini mencegah dua impor bersamaan membuat baris ganda.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('revenue_forecasts_import'))`;
    // Prisma (adapter-pg) mengirim timestamp tanpa zona; tanpa ini updated_at bergeser sebesar
    // zona waktu sesi database (mis. +07 di PostgreSQL lokal), bukan waktu dari berkas.
    await tx.$executeRaw`SET LOCAL TimeZone = 'UTC'`;
    const results = [];
    for (const row of rows) {
      const { count } = await tx.revenueForecast.deleteMany({ where: { horizon: row.horizon, periodFrom: row.periodFrom } });
      await tx.revenueForecast.create({ data: row });
      results.push({ ...row, replaced: count });
    }
    return results;
  }, { maxWait: 10_000, timeout: 60_000 });
}

async function main() {
  const args = parseArgs(process.argv.slice(2), { file: 'string', today: 'string', 'allow-remote': 'boolean' });
  if (!args.file) throw new ImportError('Pakai: npm run db:import-forecast -- --file <perkiraan.json>');
  if (args.today && args['allow-remote']) throw new ImportError('--today hanya untuk tes di database lokal');
  if (args.today && !parseYmd(args.today)) throw new ImportError(`--today "${args.today}" bukan tanggal YYYY-MM-DD`);
  const { host } = assertLocalDatabase(args['allow-remote']);
  const file = path.resolve(args.file);

  let payload;
  try {
    payload = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  } catch (err) {
    throw new ImportError(`Berkas ${file} tidak bisa dibaca sebagai JSON: ${err.message}`);
  }
  const today = args.today ?? businessDateToday().ymd;
  const { rows, errors } = validateForecastPayload(payload, today);
  if (errors.length) throw new ImportError(`Berkas ${file} ditolak, tidak ada yang ditulis:`, errors);

  const prisma = createPrisma();
  try {
    const results = await writeForecasts(prisma, rows);
    console.log(`Impor perkiraan selesai ke host ${host}, as_of_date ${payload.as_of_date}, berkas ${file}`);
    for (const r of results) {
      console.log(`- ${r.horizon} ${toYmd(r.periodFrom)}..${toYmd(r.periodTo)}: ${r.status}`
        + `${r.revenue === null ? '' : `, revenue ${r.revenue}`}, method ${r.method ?? 'null'}`
        + ` (mengganti ${r.replaced} baris lama)`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

runIfMain(import.meta.url, main);
