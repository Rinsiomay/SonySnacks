// Impor seri historis serahan Data Science ke `historical_daily_revenue` (FS-11, Q-04 di docs/PRD.md).
// - Sumber aktif diatur lewat HISTORICAL_ACTIVE_SOURCE (default sony_buku_v1). Setiap baris CSV wajib
//   memakai label itu.
// - Pola ganti sumber (keputusan ketua tim 9 Des 2026): dalam SATU transaksi, baris label lain dihapus,
//   lalu baris file di-upsert pada unik (date, source). Setelah impor hanya ada satu sumber per hari.
// - Seluruh file divalidasi dulu. Satu baris salah = tidak ada yang ditulis.
// - Terpisah dari seed.js: seed (dan npm test) mengosongkan tabel ini, impor tidak menyentuh tabel lain.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPrisma } from '../src/db.js';
import { DEFAULT_HISTORY_SOURCE } from '../src/utils/analytics.js';
import { ImportError, assertLocalDatabase, parseArgs, parseYmd, runIfMain } from './import-shared.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_FILE = path.resolve(HERE, '../../../data-science/hasil/handoff/historical_daily_revenue.csv');
export const DEFAULT_SOURCE = DEFAULT_HISTORY_SOURCE;

const HEADER = 'date,revenue,source,revenue_definition,is_dummy';
const COLUMN_COUNT = HEADER.split(',').length;
const REVENUE_DEFINITIONS = new Set(['setelah_diskon', 'kotor', 'belum_diketahui']);
// CSV serahan DS menulis boolean gaya Python (False); JSON-nya false.
const BOOLEANS = new Map([['False', false], ['false', false], ['True', true], ['true', true]]);
const BIGINT_MAX = 9223372036854775807n;

// Baca dan validasi seluruh CSV. Nomor baris mengikuti berkas (header = baris 1).
export function parseHistoryCsv(text, activeSource) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  if (lines.at(-1) === '') lines.pop();
  if (lines[0] !== HEADER) {
    return { rows: [], errors: [`baris 1: header harus "${HEADER}", ditemukan "${lines[0] ?? ''}"`] };
  }
  if (lines.length === 1) return { rows: [], errors: ['berkas tidak berisi baris data'] };

  const rows = [];
  const errors = [];
  const lineOfDate = new Map();
  for (let i = 1; i < lines.length; i += 1) {
    const lineNo = i + 1;
    const lineErrors = [];
    const cells = lines[i].split(',');
    if (lines[i].includes('"')) {
      lineErrors.push('tanda kutip tidak didukung');
    } else if (cells.length !== COLUMN_COUNT) {
      lineErrors.push(`harus ${COLUMN_COUNT} kolom, ditemukan ${cells.length}`);
    } else {
      const [date, revenue, source, revenueDefinition, isDummy] = cells.map((cell) => cell.trim());
      if (!parseYmd(date)) lineErrors.push(`date "${date}" bukan tanggal YYYY-MM-DD yang valid`);
      if (!/^\d+$/.test(revenue) || BigInt(revenue) > BIGINT_MAX) {
        lineErrors.push(`revenue "${revenue}" harus bilangan bulat rupiah >= 0`);
      }
      if (source !== activeSource) {
        lineErrors.push(`source "${source}" bukan sumber aktif "${activeSource}" (atur HISTORICAL_ACTIVE_SOURCE)`);
      }
      if (!REVENUE_DEFINITIONS.has(revenueDefinition)) {
        lineErrors.push(`revenue_definition "${revenueDefinition}" harus salah satu dari ${[...REVENUE_DEFINITIONS].join(', ')}`);
      }
      if (!BOOLEANS.has(isDummy)) lineErrors.push(`is_dummy "${isDummy}" harus False/false atau True/true`);
      if (lineOfDate.has(date)) lineErrors.push(`date ${date} ganda, sudah ada di baris ${lineOfDate.get(date)}`);
      else lineOfDate.set(date, lineNo);
      if (lineErrors.length === 0) {
        rows.push({ date, revenue: BigInt(revenue), revenueDefinition, isDummy: BOOLEANS.get(isDummy) });
      }
    }
    for (const message of lineErrors) errors.push(`baris ${lineNo}: ${message}`);
  }
  return { rows, errors };
}

// Ganti isi tabel dengan isi file dalam satu transaksi, lalu cocokkan jumlah baris dan total dengan file.
async function writeHistory(prisma, rows, activeSource) {
  const dates = rows.map((r) => r.date);
  const revenues = rows.map((r) => r.revenue.toString());
  const definitions = rows.map((r) => r.revenueDefinition);
  const dummies = rows.map((r) => r.isDummy);
  const fileTotal = rows.reduce((sum, r) => sum + r.revenue, 0n).toString();
  const sorted = [...dates].sort();

  return prisma.$transaction(async (tx) => {
    const otherSources = await tx.$queryRaw`
      DELETE FROM historical_daily_revenue WHERE source <> ${activeSource} RETURNING source`;
    // Tanggal label aktif yang tidak ada di file ikut dihapus, supaya tabel sama persis dengan file.
    const staleDeleted = await tx.$executeRaw`
      DELETE FROM historical_daily_revenue
      WHERE source = ${activeSource} AND NOT ("date" = ANY(${dates}::date[]))`;
    // Satu perintah untuk semua baris: batas waktu transaksi aman juga untuk database jarak jauh.
    const [upsert] = await tx.$queryRaw`
      WITH up AS (
        INSERT INTO historical_daily_revenue ("date", revenue, source, revenue_definition, is_dummy)
        SELECT d, r, ${activeSource}, def::revenue_definition, dummy
        FROM unnest(${dates}::date[], ${revenues}::bigint[], ${definitions}::text[], ${dummies}::boolean[])
          AS t(d, r, def, dummy)
        ON CONFLICT ("date", source) DO UPDATE
          SET revenue = EXCLUDED.revenue, revenue_definition = EXCLUDED.revenue_definition, is_dummy = EXCLUDED.is_dummy
        RETURNING (xmax = 0) AS inserted
      )
      SELECT count(*) FILTER (WHERE inserted)::int AS inserted, count(*) FILTER (WHERE NOT inserted)::int AS updated
      FROM up`;
    const [summary] = await tx.$queryRaw`
      SELECT count(*)::int AS row_count, COALESCE(sum(revenue), 0)::text AS total,
             min("date")::text AS min_date, max("date")::text AS max_date,
             count(DISTINCT source)::int AS source_count
      FROM historical_daily_revenue`;
    const expected = { row_count: rows.length, total: fileTotal, min_date: sorted[0], max_date: sorted.at(-1), source_count: 1 };
    const mismatched = Object.keys(expected).filter((key) => summary[key] !== expected[key]);
    if (mismatched.length) {
      throw new ImportError('Verifikasi setelah impor gagal, transaksi dibatalkan:',
        mismatched.map((key) => `${key}: database ${summary[key]}, file ${expected[key]}`));
    }
    const removedSources = [...new Set(otherSources.map((r) => r.source))];
    return { ...summary, ...upsert, otherDeleted: otherSources.length, removedSources, staleDeleted };
  }, { maxWait: 10_000, timeout: 60_000 });
}

async function main() {
  const args = parseArgs(process.argv.slice(2), { file: 'string', 'allow-remote': 'boolean' });
  const activeSource = process.env.HISTORICAL_ACTIVE_SOURCE?.trim() || DEFAULT_SOURCE;
  if (activeSource.length > 100) throw new ImportError('HISTORICAL_ACTIVE_SOURCE maksimal 100 karakter');
  const { host } = assertLocalDatabase(args['allow-remote']);
  const file = args.file ? path.resolve(args.file) : DEFAULT_FILE;

  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch (err) {
    throw new ImportError(`Berkas ${file} tidak bisa dibaca: ${err.message}`);
  }
  const { rows, errors } = parseHistoryCsv(text, activeSource);
  if (errors.length) throw new ImportError(`Berkas ${file} ditolak, tidak ada yang ditulis:`, errors);

  const prisma = createPrisma();
  try {
    const result = await writeHistory(prisma, rows, activeSource);
    console.log(`Impor histori selesai ke host ${host}, sumber aktif ${activeSource}, berkas ${file}`);
    console.log(`- isi tabel: ${result.row_count} baris, total pendapatan ${result.total}, `
      + `tanggal ${result.min_date} s.d. ${result.max_date}`);
    console.log(`- baris baru: ${result.inserted}, baris sudah ada (diperbarui): ${result.updated}`);
    console.log(`- dihapus: ${result.otherDeleted} baris sumber lain`
      + `${result.removedSources.length ? ` (${result.removedSources.join(', ')})` : ''}, `
      + `${result.staleDeleted} baris sumber aktif yang tidak ada di berkas`);
  } finally {
    await prisma.$disconnect();
  }
}

runIfMain(import.meta.url, main);
