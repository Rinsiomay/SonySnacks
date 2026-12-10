import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';

// Satu satunya cara apps/api membuka koneksi Prisma ke PostgreSQL.
// Zona sesi selalu UTC (keputusan ketua tim 10 Des 2026): adapter-pg mengirim timestamptz tanpa offset
// dan membuang offset saat membaca, jadi zona sesi lain (mis. Asia/Bangkok di PostgreSQL lokal) menggeser
// nilai yang tersimpan bagi pembaca di luar Prisma. Tanggal usaha tetap dihitung eksplisit di Asia/Jakarta
// (src/utils/business-date.js), tidak bergantung setelan ini.
export function createPrisma() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL belum diisi di apps/api/.env');
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL, options: '-c TimeZone=UTC' });
  return new PrismaClient({ adapter });
}
