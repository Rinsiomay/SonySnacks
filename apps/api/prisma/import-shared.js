// Bagian bersama skrip impor serahan Data Science (FS-11): argumen, penjaga database lokal,
// tanggal YYYY-MM-DD, dan cara mencetak kesalahan.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Kesalahan yang sudah jelas penyebabnya: dicetak apa adanya beserta rinciannya, exit code 1.
export class ImportError extends Error {
  constructor(message, details = []) {
    super(message);
    this.details = details;
  }
}

// Argumen sederhana: `--nama nilai`, `--nama=nilai`, atau flag `--nama` untuk tipe boolean.
export function parseArgs(argv, spec) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const match = /^--([^=]+)(?:=(.*))?$/.exec(argv[i]);
    if (!match || !(match[1] in spec)) throw new ImportError(`Argumen tidak dikenal: ${argv[i]}`);
    const [, name, inline] = match;
    if (spec[name] === 'boolean') {
      if (inline !== undefined) throw new ImportError(`--${name} tidak menerima nilai`);
      args[name] = true;
    } else {
      const value = inline ?? argv[(i += 1)];
      if (value === undefined || value === '') throw new ImportError(`--${name} butuh nilai`);
      args[name] = value;
    }
  }
  return args;
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

// Skrip impor hanya menulis ke PostgreSQL lokal, kecuali --allow-remote diberikan dengan sengaja.
// Dicek sebelum membuka koneksi apa pun.
export function assertLocalDatabase(allowRemote) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new ImportError('DATABASE_URL belum diisi di apps/api/.env');
  let host;
  try {
    host = new URL(url).hostname;
  } catch {
    throw new ImportError('DATABASE_URL tidak bisa dibaca sebagai URL');
  }
  const local = LOCAL_HOSTS.has(host);
  if (!local && !allowRemote) {
    throw new ImportError(`DATABASE_URL menunjuk host "${host}", bukan database lokal. `
      + 'Tambahkan --allow-remote hanya bila memang sengaja mengimpor ke database bersama.');
  }
  return { host, local };
}

const YMD = /^\d{4}-\d{2}-\d{2}$/;

// Tanggal kalender YYYY-MM-DD yang benar-benar ada, sebagai Date UTC tengah malam (nilai kolom DATE).
export function parseYmd(value) {
  if (typeof value !== 'string' || !YMD.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return null;
  return date;
}

export function toYmd(date) {
  return date.toISOString().slice(0, 10);
}

// Jalankan main() hanya bila berkas dijalankan langsung (`node prisma/...`), bukan saat diimpor tes.
export function runIfMain(metaUrl, main) {
  if (!process.argv[1] || path.resolve(process.argv[1]) !== fileURLToPath(metaUrl)) return;
  const MAX_DETAILS = 50;
  main().catch((err) => {
    console.error(err.message);
    if (err instanceof ImportError) {
      for (const detail of err.details.slice(0, MAX_DETAILS)) console.error(`  - ${detail}`);
      if (err.details.length > MAX_DETAILS) console.error(`  ... dan ${err.details.length - MAX_DETAILS} kesalahan lain`);
    }
    process.exit(1);
  });
}
