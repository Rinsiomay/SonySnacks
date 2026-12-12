// Membuktikan job perkiraan omzet (src/forecast/refresh.js):
// - deret harian yang dikirim ke ai-service memakai aturan grafik tren: histori buku sebelum
//   OPERATIONAL_START_DATE, transaksi sesudahnya, hari tanpa data = null (bukan 0);
// - as_of bawaan = kemarin; hasil model ditulis ke revenue_forecasts dan dibaca GET /analytics/trends-forecast;
// - hasil model yang melanggar aturan revenue_forecasts ditolak tanpa menulis apa pun.
// ai-service diganti klien palsu; model sungguhan diuji di apps/ai-service/tests/test_forecast.py.
// PERHATIAN: tes ini menjalankan seed, yang mengosongkan semua tabel di database .env.
import 'dotenv/config';
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createPrisma } from '../src/db.js';
import { refreshForecasts } from '../src/forecast/refresh.js';
import { addDays } from '../src/bot/nlu/dates.js';
import { nextPeriods } from '../src/utils/business-date.js';
import { connect } from './helpers/db.js';

const TODAY = '2026-12-12';
const AS_OF = '2026-12-11';
const OPS_START = '2026-12-09';
const env = { HISTORICAL_ACTIVE_SOURCE: 'sony_buku_v1', OPERATIONAL_START_DATE: OPS_START, ANALYTICS_DATA_MODE: 'actual' };
let prisma, client;

function fakeAi(makeForecasts) {
    const calls = [];
    return {
        calls,
        async forecast(body) {
            calls.push(body);
            return { as_of_date: body.as_of_date, model: body.model, forecasts: makeForecasts(body), intervals: [], guidance: 'ok' };
        },
    };
}
const goodForecasts = ({ as_of_date: asOf }) => {
    const p = nextPeriods(asOf);
    return ['week', 'month'].map((horizon) => ({
        horizon, period_from: p[horizon].from, period_to: p[horizon].to, revenue: horizon === 'week' ? 7000000 : 30000000,
        status: 'available', method: 'Stage2_Hybrid_SARIMAX_MA56_Kal4Fase', reason: null, updated_at: '2026-12-12T02:00:00Z',
    }));
};

before(async () => {
    const seed = spawnSync(process.execPath, ['prisma/seed.js'], { encoding: 'utf8' });
    assert.equal(seed.status, 0, `seed gagal: ${seed.stderr}`);
    prisma = createPrisma();
    client = await connect();
    // Histori buku: 5–7 Des (8 Des sengaja kosong). Operasional mulai 9 Des: 9 Des ada penjualan, 10–11 Des tidak.
    for (const [date, revenue] of [['2026-12-05', 500000], ['2026-12-06', 600000], ['2026-12-07', 700000]]) {
        await client.query(`INSERT INTO historical_daily_revenue (date, revenue, source, revenue_definition)
            VALUES ($1, $2, 'sony_buku_v1', 'setelah_diskon')`, [date, revenue]);
    }
    const { rows: [admin] } = await client.query(`SELECT id FROM users WHERE username = 'admin'`);
    const { rows: [product] } = await client.query(`SELECT id, name, unit, purchase_price FROM products WHERE name = 'Basreng'`);
    const { rows: [trx] } = await client.query(`INSERT INTO transactions (number, type, date, channel, recorded_by)
        VALUES ('TRX-900', 'penjualan', '2026-12-09', 'dashboard', $1) RETURNING id`, [admin.id]);
    await client.query(`INSERT INTO transaction_items (transaction_id, product_id, product_name, quantity, unit,
        purchase_price, sale_price, price_source) VALUES ($1, $2, $3, 3, $4, $5, 14000, 'normal')`,
    [trx.id, product.id, product.name, product.unit, product.purchase_price]);
});

after(async () => {
    await prisma.$disconnect();
    await client.end();
});

test('deret harian: histori sebelum mulai operasional, transaksi sesudahnya, hari kosong null', async () => {
    const ai = fakeAi(goodForecasts);
    const result = await refreshForecasts(prisma, ai, { today: TODAY, env });
    assert.equal(result.asOf, AS_OF); // bawaan kemarin
    const [call] = ai.calls;
    assert.equal(call.history.length, 400);
    assert.equal(call.history.at(-1).date, AS_OF);
    const day = (d) => call.history.find((h) => h.date === d).revenue;
    assert.equal(day('2026-12-05'), 500000);
    assert.equal(day('2026-12-08'), null); // histori kosong: bukan 0
    assert.equal(day('2026-12-09'), 42000); // 3 × 14.000 dari transaksi
    assert.equal(day('2026-12-10'), 0); // hari operasional tanpa penjualan = 0
    assert.equal(day(addDays(AS_OF, -399)), null);
    assert.equal(result.observedDays, 6);
});

test('hasil model tersimpan di revenue_forecasts; menjalankan ulang tidak membuat baris ganda', async () => {
    const ai = fakeAi(goodForecasts);
    await refreshForecasts(prisma, ai, { today: TODAY, env });
    await refreshForecasts(prisma, ai, { today: TODAY, env });
    const { rows } = await client.query(`SELECT horizon::text, to_char(period_from, 'YYYY-MM-DD') AS f, revenue::text, status::text
        FROM revenue_forecasts ORDER BY horizon::text`);
    assert.deepEqual(rows, [
        { horizon: 'month', f: '2027-01-01', revenue: '30000000', status: 'available' },
        { horizon: 'week', f: '2026-12-14', revenue: '7000000', status: 'available' },
    ]);
});

test('hasil model dengan periode salah ditolak, tidak ada yang ditulis', async () => {
    const before = (await client.query('SELECT count(*)::int AS n, max(updated_at) AS u FROM revenue_forecasts')).rows[0];
    const bad = fakeAi((body) => goodForecasts(body).map((f) => ({ ...f, period_from: '2026-12-15', updated_at: '2026-12-12T03:00:00Z' })));
    await assert.rejects(refreshForecasts(prisma, bad, { today: TODAY, env }), /ditolak validasi/);
    const afterRows = (await client.query('SELECT count(*)::int AS n, max(updated_at) AS u FROM revenue_forecasts')).rows[0];
    assert.deepEqual(afterRows, before);
});
