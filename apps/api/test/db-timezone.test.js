// Membuktikan zona sesi UTC di createPrisma() (keputusan ketua tim 10 Des 2026): timestamptz yang ditulis
// dan dibaca lewat Prisma sama dengan yang dibaca pg biasa, walau zona bawaan server bukan UTC.
// Selama tes, zona bawaan database .env disetel Asia/Jakarta lalu dikembalikan ke setelan semula.
import 'dotenv/config';
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createPrisma } from '../src/db.js';
import { connect } from './helpers/db.js';

const INSTANT = '2026-12-13T16:30:00.000Z';
let admin, previousTimeZone;

// ALTER DATABASE hanya berlaku untuk koneksi baru, jadi klien pg dan Prisma dibuka sesudahnya.
async function setDatabaseTimeZone(value) {
  const { rows } = await admin.query('SELECT current_database() AS name');
  const database = admin.escapeIdentifier(rows[0].name);
  await admin.query(value === null
    ? `ALTER DATABASE ${database} RESET timezone`
    : `ALTER DATABASE ${database} SET timezone = ${admin.escapeLiteral(value)}`);
}

before(async () => {
  admin = await connect();
  const { rows } = await admin.query(
    `SELECT substring(s FROM '^timezone=(.*)$') AS tz
     FROM pg_db_role_setting, unnest(setconfig) AS s
     WHERE setdatabase = (SELECT oid FROM pg_database WHERE datname = current_database()) AND setrole = 0
       AND s LIKE 'timezone=%'`);
  previousTimeZone = rows[0]?.tz ?? null;
  await setDatabaseTimeZone('Asia/Jakarta');
  await admin.query('DELETE FROM revenue_forecasts');
});

after(async () => {
  await admin.query('DELETE FROM revenue_forecasts');
  await setDatabaseTimeZone(previousTimeZone);
  await admin.end();
});

test('timestamptz lewat createPrisma() dan pg biasa sama dalam UTC', async () => {
  const outside = await connect();
  const prisma = createPrisma();
  try {
    assert.equal((await outside.query('SHOW TimeZone')).rows[0].TimeZone, 'Asia/Jakarta');
    const [session] = await prisma.$queryRaw`SHOW TimeZone`;
    assert.equal(session.TimeZone, 'UTC');

    // Ditulis Prisma, dibaca Prisma dan pg.
    const written = await prisma.revenueForecast.create({
      data: {
        horizon: 'week', periodFrom: new Date('2026-12-14T00:00:00Z'), periodTo: new Date('2026-12-20T00:00:00Z'),
        status: 'insufficient_data', reason: 'tes zona', updatedAt: new Date(INSTANT),
      },
    });
    const viaPrisma = await prisma.revenueForecast.findUnique({ where: { id: written.id } });
    assert.equal(viaPrisma.updatedAt.toISOString(), INSTANT);
    const { rows } = await outside.query(
      `SELECT updated_at, to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS utc
       FROM revenue_forecasts WHERE id = $1`, [written.id]);
    assert.equal(rows[0].updated_at.toISOString(), INSTANT);
    assert.equal(rows[0].utc, INSTANT);

    // Ditulis pg dengan zona sesi Asia/Jakarta, dibaca Prisma.
    const inserted = await outside.query(
      `INSERT INTO revenue_forecasts (horizon, period_from, period_to, status, reason, updated_at)
       VALUES ('month', '2027-01-01', '2027-01-31', 'insufficient_data', 'tes zona', $1::timestamptz) RETURNING id`,
      ['2026-12-13 23:30:00+07']);
    const fromPg = await prisma.revenueForecast.findUnique({ where: { id: inserted.rows[0].id } });
    assert.equal(fromPg.updatedAt.toISOString(), INSTANT);
  } finally {
    await prisma.$disconnect();
    await outside.end();
  }
});
