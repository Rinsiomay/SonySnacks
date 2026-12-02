import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';

// Satu satunya cara apps/api membuka koneksi Prisma ke PostgreSQL.
export function createPrisma() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL belum diisi di apps/api/.env');
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
  return new PrismaClient({ adapter });
}
