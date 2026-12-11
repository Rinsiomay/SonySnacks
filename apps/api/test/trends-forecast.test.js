// Membuktikan GET /analytics/trends-forecast FS-11 (kontrak §9): seri histori dari impor DS asli
// (857 baris), jeda = null, minggu mulai Senin dan kelompok tepi dipotong, satu sumber per hari mulai
// OPERATIONAL_START_DATE (penjualan bersih sesudah diskon, revisi berlaku) kecuali OPERATIONAL_UNVERIFIED_DATES,
// perkiraan dipilih dari revenue_forecasts menurut aturan §9 (periode belum berakhir, paling awal) dengan
// not_configured bila belum ada baris, dan updated_at UTC.
// PERHATIAN: tes ini menjalankan seed dan impor histori, yang mengganti isi database .env.
import 'dotenv/config';
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createApp } from '../src/app.js';
import { createPrisma } from '../src/db.js';
import { groupRanges, readAnalyticsConfig } from '../src/utils/analytics.js';
import { businessDateToday, nextPeriods, parseYmd, toYmd } from '../src/utils/business-date.js';
import { connect } from './helpers/db.js';

const ENV_KEYS = ['OPERATIONAL_START_DATE', 'ANALYTICS_DATA_MODE', 'HISTORICAL_ACTIVE_SOURCE',
    'OPERATIONAL_UNVERIFIED_DATES'];
const savedEnv = {};
let server, base, prisma, client, cookie, adminId, basreng, kerupuk;

before(async () => {
    const seed = spawnSync(process.execPath, ['prisma/seed.js'], { encoding: 'utf8' });
    assert.equal(seed.status, 0, `seed gagal: ${seed.stderr}`);
    const history = spawnSync(process.execPath, ['prisma/import-history.js'],
        { env: { ...process.env, HISTORICAL_ACTIVE_SOURCE: '' }, encoding: 'utf8' });
    assert.equal(history.status, 0, `impor histori gagal: ${history.stderr}`);
    assert.match(history.stdout, /857 baris, total pendapatan 6774060500/);
    for (const key of ENV_KEYS) {
        savedEnv[key] = process.env[key];
        delete process.env[key];
    }
    prisma = createPrisma();
    server = createApp({ prisma }).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}/api/v1`;
    client = await connect();
    const res = await fetch(`${base}/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: 'admin', password: process.env.SEED_ADMIN_PASSWORD }),
    });
    assert.equal(res.status, 200);
    cookie = (res.headers.get('set-cookie') || '').split(';')[0];
    adminId = (await client.query(`SELECT id FROM users WHERE username = 'admin'`)).rows[0].id;
    const { rows } = await client.query(`SELECT id, name FROM products WHERE name IN ('Basreng', 'Kerupuk')`);
    basreng = rows.find((r) => r.name === 'Basreng').id;
    kerupuk = rows.find((r) => r.name === 'Kerupuk').id;
});

after(async () => {
    await client.query('DELETE FROM revenue_forecasts');
    await client.query(`DELETE FROM historical_daily_revenue WHERE source = 'demo_tes'`);
    for (const key of ENV_KEYS) {
        if (savedEnv[key] === undefined) delete process.env[key];
        else process.env[key] = savedEnv[key];
    }
    await new Promise((resolve) => server.close(resolve));
    await prisma.$disconnect();
    await client.end();
});

function get(query, { withCookie = true } = {}) {
    return fetch(`${base}/analytics/trends-forecast?${new URLSearchParams(query)}`, {
        headers: withCookie ? { cookie } : {},
    });
}

async function getOk(query) {
    const res = await get(query);
    assert.equal(res.status, 200, await res.clone().text());
    return res.json();
}

async function expectProblem(res, status, code) {
    assert.equal(res.status, status);
    assert.match(res.headers.get('content-type') || '', /application\/problem\+json/);
    const body = await res.json();
    assert.equal(body.code, code);
    return body;
}

// Konfigurasi dibaca per permintaan, jadi env cukup diubah selama satu tes.
async function withEnv(vars, fn) {
    Object.assign(process.env, vars);
    try {
        return await fn();
    } finally {
        for (const key of Object.keys(vars)) delete process.env[key];
    }
}

const pick = (series) => series.map(({ from, to, revenue, source }) => [from, to, revenue, source]);
const addDays = (ymd, days) => toYmd(new Date(parseYmd(ymd).getTime() + days * 86_400_000));

describe('aturan murni', () => {
    test('konfigurasi default dan nilai salah', () => {
        assert.deepEqual(readAnalyticsConfig({}),
            { historySource: 'sony_buku_v1', operationalStart: null, dataMode: 'actual', unverifiedDates: new Set() });
        assert.deepEqual(readAnalyticsConfig({
            HISTORICAL_ACTIVE_SOURCE: ' sony_buku_v2 ', OPERATIONAL_START_DATE: '2026-12-15', ANALYTICS_DATA_MODE: 'Dummy',
            OPERATIONAL_UNVERIFIED_DATES: ' 2026-12-20, 2026-12-15 ,2026-12-20, ',
        }), {
            historySource: 'sony_buku_v2', operationalStart: '2026-12-15', dataMode: 'dummy',
            unverifiedDates: new Set(['2026-12-20', '2026-12-15']),
        });
        assert.throws(() => readAnalyticsConfig({ OPERATIONAL_START_DATE: '2026-13-01' }), /OPERATIONAL_START_DATE/);
        assert.throws(() => readAnalyticsConfig({ ANALYTICS_DATA_MODE: 'demo' }), /ANALYTICS_DATA_MODE/);
    });

    test('OPERATIONAL_UNVERIFIED_DATES tidak sah atau sebelum go-live ditolak', () => {
        const start = { OPERATIONAL_START_DATE: '2026-12-15' };
        for (const value of ['2026-12-32', '20261220', '2026-12-20;2026-12-21', '2026-12-20 2026-12-21']) {
            assert.throws(() => readAnalyticsConfig({ ...start, OPERATIONAL_UNVERIFIED_DATES: value }),
                /OPERATIONAL_UNVERIFIED_DATES harus tanggal/, value);
        }
        assert.throws(() => readAnalyticsConfig({ ...start, OPERATIONAL_UNVERIFIED_DATES: '2026-12-20,2026-12-14' }),
            /mulai OPERATIONAL_START_DATE/);
        assert.throws(() => readAnalyticsConfig({ OPERATIONAL_UNVERIFIED_DATES: '2026-12-20' }),
            /mulai OPERATIONAL_START_DATE/);
        assert.deepEqual(readAnalyticsConfig({ OPERATIONAL_UNVERIFIED_DATES: ' , ' }).unverifiedDates, new Set());
    });

    test('batas 366 kelompok', () => {
        assert.equal(groupRanges('2024-01-01', '2024-12-31', 'day').length, 366);
        assert.equal(groupRanges('2024-01-01', '2025-01-01', 'day'), null);
        assert.equal(groupRanges('2023-01-01', '2026-12-31', 'month').length, 48);
        assert.equal(groupRanges('0001-01-01', '9999-12-31', 'day'), null);
        assert.deepEqual(groupRanges('0050-01-15', '0050-02-03', 'month'),
            [{ from: '0050-01-15', to: '0050-01-31' }, { from: '0050-02-01', to: '0050-02-03' }]);
    });
});

describe('akses dan validasi', () => {
    test('tanpa sesi: 401 AUTH_REQUIRED, juga sebelum validasi', async () => {
        await expectProblem(await get({ from: '2023-10-01', to: '2023-10-31', group_by: 'month' }, { withCookie: false }),
            401, 'AUTH_REQUIRED');
        await expectProblem(await get({}, { withCookie: false }), 401, 'AUTH_REQUIRED');
    });

    test('respons privat bertanda no-store', async () => {
        const res = await get({ from: '2023-10-01', to: '2023-10-31', group_by: 'month' });
        assert.equal(res.status, 200);
        assert.equal(res.headers.get('cache-control'), 'no-store');
    });

    test('parameter salah: 422 VALIDATION_ERROR dengan path yang tepat', async () => {
        const ok = { from: '2023-10-01', to: '2023-10-31', group_by: 'month' };
        const cases = [
            [{ to: ok.to, group_by: 'month' }, '/from'],
            [{ from: ok.from, group_by: 'month' }, '/to'],
            [{ from: ok.from, to: ok.to }, '/group_by'],
            [{ ...ok, group_by: 'year' }, '/group_by'],
            [{ ...ok, from: '2023-02-30' }, '/from'],
            [{ ...ok, from: '2023/08/01' }, '/from'],
            [{ ...ok, from: '2023-11-01' }, '/from'],
            [{ from: '2024-01-01', to: '2025-01-01', group_by: 'day' }, '/to'],
        ];
        for (const [query, path] of cases) {
            const body = await expectProblem(await get(query), 422, 'VALIDATION_ERROR');
            assert.ok(body.errors.some((e) => e.path === path), `${JSON.stringify(query)}: ${JSON.stringify(body.errors)}`);
        }
        const wide = await getOk({ from: '2023-01-01', to: '2026-12-31', group_by: 'month' });
        assert.equal(wide.series.length, 48);
    });
});

describe('seri histori dari impor DS', () => {
    test('bulanan Okt–Des 2023: jumlah sesuai CSV, sumber historical, rupiah string', async () => {
        const body = await getOk({ from: '2023-10-01', to: '2023-12-31', group_by: 'month' });
        assert.deepEqual(body.period, { from: '2023-10-01', to: '2023-12-31' });
        assert.equal(body.as_of, businessDateToday().ymd);
        assert.equal(body.group_by, 'month');
        assert.equal(body.data_mode, 'actual');
        assert.deepEqual(pick(body.series), [
            ['2023-10-01', '2023-10-31', '268217000', 'historical'],
            ['2023-11-01', '2023-11-30', '292915000', 'historical'],
            ['2023-12-01', '2023-12-31', '291258500', 'historical'],
        ]);
        assert.equal(body.revenue, '852390500');
        for (const value of [body.revenue, ...body.series.map((s) => s.revenue)]) {
            assert.equal(typeof value, 'string');
            assert.match(value, /^\d+$/);
        }
        assert.deepEqual(Object.keys(body),
            ['period', 'as_of', 'group_by', 'revenue', 'data_mode', 'series', 'forecasts']);
    });

    test('hari tanpa data membuat kelompoknya null/missing dan total null', async () => {
        const body = await getOk({ from: '2023-08-01', to: '2023-10-31', group_by: 'month' });
        assert.deepEqual(pick(body.series), [
            ['2023-08-01', '2023-08-31', '287346500', 'historical'],
            ['2023-09-01', '2023-09-30', null, 'missing'],
            ['2023-10-01', '2023-10-31', '268217000', 'historical'],
        ]);
        assert.equal(body.revenue, null);
        const gap = await getOk({ from: '2023-09-04', to: '2023-09-04', group_by: 'day' });
        assert.deepEqual(pick(gap.series), [['2023-09-04', '2023-09-04', null, 'missing']]);
        assert.equal(gap.revenue, null);
        const zero = await getOk({ from: '2023-12-23', to: '2023-12-23', group_by: 'day' });
        assert.deepEqual(pick(zero.series), [['2023-12-23', '2023-12-23', '0', 'historical']]);
        assert.equal(zero.revenue, '0');
    });

    test('minggu mulai Senin, kelompok pertama dan terakhir dipotong', async () => {
        const body = await getOk({ from: '2023-08-05', to: '2023-08-07', group_by: 'week' });
        assert.deepEqual(pick(body.series), [
            ['2023-08-05', '2023-08-06', '25693000', 'historical'],
            ['2023-08-07', '2023-08-07', '1726000', 'historical'],
        ]);
        assert.equal(body.revenue, '27419000');
    });

    test('hari sesudah as_of belum punya cakupan', async () => {
        const asOf = businessDateToday().ymd;
        const body = await withEnv({ OPERATIONAL_START_DATE: asOf },
            () => getOk({ from: asOf, to: addDays(asOf, 1), group_by: 'day' }));
        assert.deepEqual(pick(body.series), [
            [asOf, asOf, '0', 'operational'],
            [addDays(asOf, 1), addDays(asOf, 1), null, 'missing'],
        ]);
        assert.equal(body.revenue, null);
    });
});

describe('cakupan operasional', () => {
    async function insertSale({ number, revision = 1, items, discount = null }) {
        const trx = await client.query(
            `INSERT INTO transactions (number, type, date, buyer_name, channel, discount_type, discount_value,
                                       discount_amount, revision, recorded_by)
             VALUES ($1, 'penjualan', '2023-08-07', 'Pembeli Tes', 'dashboard', $2, $3, $4, $5, $6) RETURNING id`,
            [number, discount?.type ?? null, discount?.value ?? null, discount?.amount ?? 0, revision, adminId]);
        const id = trx.rows[0].id;
        for (const item of items) {
            await client.query(
                `INSERT INTO transaction_items (transaction_id, product_id, product_name, quantity, unit, sale_price,
                     purchase_price, price_source, discount_type, discount_value, discount_amount,
                     allocated_transaction_discount)
                 VALUES ($1, $2, $3, $4, 'bal', $5, $6, 'normal', $7, $8, $9, $10)`,
                [id, item.productId, item.name, item.quantity, item.salePrice, item.purchasePrice,
                    item.discountType ?? null, item.discountValue ?? null, item.discountAmount ?? 0, item.allocated ?? 0]);
        }
        return id;
    }

    before(async () => {
        // Contoh kontrak §10: Basreng 5 × 14.000 potongan 5.000, Kerupuk 3 × 10.000, potongan transaksi 10%.
        await insertSale({
            number: 'TRX-901',
            discount: { type: 'persen', value: 10, amount: 9500 },
            items: [
                { productId: basreng, name: 'Basreng', quantity: 5, salePrice: 14000, purchasePrice: 11000,
                    discountType: 'rp', discountValue: 5000, discountAmount: 5000, allocated: 6500 },
                { productId: kerupuk, name: 'Kerupuk', quantity: 3, salePrice: 10000, purchasePrice: 7000, allocated: 3000 },
            ],
        });
        // Sudah dikoreksi 5 → 4: baris item memuat revisi berlaku, angka lama hanya di correction_logs.
        const corrected = await insertSale({
            number: 'TRX-902',
            revision: 2,
            items: [{ productId: basreng, name: 'Basreng', quantity: 4, salePrice: 14000, purchasePrice: 11000 }],
        });
        await client.query(
            `INSERT INTO correction_logs (transaction_id, revision_before, revision_after, data_before, data_after, created_by)
             VALUES ($1, 1, 2, $2, $3, $4)`,
            [corrected, JSON.stringify({ items: [{ product_id: basreng, quantity: 5 }] }),
                JSON.stringify({ items: [{ product_id: basreng, quantity: 4 }] }), adminId]);
        const stockIn = await client.query(
            `INSERT INTO transactions (number, type, date, stock_in_source, channel, recorded_by)
             VALUES ('BM-901', 'barang_masuk', '2023-08-07', 'pabrik', 'dashboard', $1) RETURNING id`, [adminId]);
        await client.query(
            `INSERT INTO transaction_items (transaction_id, product_id, product_name, quantity, unit, purchase_price)
             VALUES ($1, $2, 'Basreng', 20, 'bal', 11000)`, [stockIn.rows[0].id, basreng]);
    });

    after(async () => {
        const numbers = ['TRX-901', 'TRX-902', 'BM-901'];
        await client.query(
            'DELETE FROM correction_logs WHERE transaction_id IN (SELECT id FROM transactions WHERE number = ANY($1))', [numbers]);
        await client.query(
            'DELETE FROM transaction_items WHERE transaction_id IN (SELECT id FROM transactions WHERE number = ANY($1))', [numbers]);
        await client.query('DELETE FROM transactions WHERE number = ANY($1)', [numbers]);
    });

    test('mulai tanggal operasional: penjualan bersih revisi berlaku, histori tidak ikut dihitung', async () => {
        await withEnv({ OPERATIONAL_START_DATE: '2023-08-07' }, async () => {
            const days = await getOk({ from: '2023-08-05', to: '2023-08-08', group_by: 'day' });
            assert.deepEqual(pick(days.series), [
                ['2023-08-05', '2023-08-05', '14465000', 'historical'],
                ['2023-08-06', '2023-08-06', '11228000', 'historical'],
                ['2023-08-07', '2023-08-07', '141500', 'operational'],
                ['2023-08-08', '2023-08-08', '0', 'operational'],
            ]);
            assert.equal(days.revenue, '25834500');
            const weeks = await getOk({ from: '2023-08-05', to: '2023-08-08', group_by: 'week' });
            assert.deepEqual(pick(weeks.series), [
                ['2023-08-05', '2023-08-06', '25693000', 'historical'],
                ['2023-08-07', '2023-08-08', '141500', 'operational'],
            ]);
            const month = await getOk({ from: '2023-08-05', to: '2023-08-08', group_by: 'month' });
            assert.deepEqual(pick(month.series), [['2023-08-05', '2023-08-08', '25834500', 'combined']]);
            assert.equal(month.revenue, '25834500');
        });
    });

    test('tanggal di OPERATIONAL_UNVERIFIED_DATES tanpa cakupan, hari nol lain tetap 0', async () => {
        await withEnv({ OPERATIONAL_START_DATE: '2023-08-07', OPERATIONAL_UNVERIFIED_DATES: '2023-08-09' }, async () => {
            const days = await getOk({ from: '2023-08-07', to: '2023-08-10', group_by: 'day' });
            assert.deepEqual(pick(days.series), [
                ['2023-08-07', '2023-08-07', '141500', 'operational'],
                ['2023-08-08', '2023-08-08', '0', 'operational'],
                ['2023-08-09', '2023-08-09', null, 'missing'],
                ['2023-08-10', '2023-08-10', '0', 'operational'],
            ]);
            assert.equal(days.revenue, null);
            const week = await getOk({ from: '2023-08-07', to: '2023-08-13', group_by: 'week' });
            assert.deepEqual(pick(week.series), [['2023-08-07', '2023-08-13', null, 'missing']]);
            assert.equal(week.revenue, null);
            const others = await getOk({ from: '2023-08-07', to: '2023-08-08', group_by: 'day' });
            assert.equal(others.revenue, '141500');
        });
    });

    test('tanpa OPERATIONAL_START_DATE semua tanggal memakai histori', async () => {
        const days = await getOk({ from: '2023-08-05', to: '2023-08-08', group_by: 'day' });
        assert.deepEqual(days.series.map((s) => [s.revenue, s.source]), [
            ['14465000', 'historical'], ['11228000', 'historical'], ['1726000', 'historical'], ['9699000', 'historical'],
        ]);
    });
});

describe('mode dummy dan sumber aktif', () => {
    before(async () => {
        await client.query(
            `INSERT INTO historical_daily_revenue ("date", revenue, source, revenue_definition, is_dummy)
             VALUES ('2023-08-05', 100, 'demo_tes', 'setelah_diskon', true),
                    ('2023-08-06', 200, 'demo_tes', 'setelah_diskon', true)`);
    });

    test('dummy hanya memakai baris is_dummy dari sumber aktif', async () => {
        const body = await withEnv({ HISTORICAL_ACTIVE_SOURCE: 'demo_tes', ANALYTICS_DATA_MODE: 'dummy' },
            () => getOk({ from: '2023-08-05', to: '2023-08-07', group_by: 'day' }));
        assert.equal(body.data_mode, 'dummy');
        assert.deepEqual(body.series.map((s) => [s.revenue, s.source]),
            [['100', 'dummy'], ['200', 'dummy'], [null, 'missing']]);
        assert.equal(body.revenue, null);
    });

    test('mode actual tidak memakai baris dummy, sumber lain diabaikan', async () => {
        const dummyOnly = await withEnv({ HISTORICAL_ACTIVE_SOURCE: 'demo_tes' },
            () => getOk({ from: '2023-08-05', to: '2023-08-06', group_by: 'day' }));
        assert.deepEqual(dummyOnly.series.map((s) => [s.revenue, s.source]), [[null, 'missing'], [null, 'missing']]);
        const actual = await getOk({ from: '2023-08-05', to: '2023-08-07', group_by: 'week' });
        assert.deepEqual(actual.series.map((s) => s.revenue), ['25693000', '1726000']);
    });

    test('konfigurasi salah: 500 INTERNAL_ERROR', async () => {
        const original = console.error;
        console.error = () => {};
        try {
            const bad = [
                { ANALYTICS_DATA_MODE: 'demo' },
                { OPERATIONAL_START_DATE: '2023-08-07', OPERATIONAL_UNVERIFIED_DATES: '2023-08-09;2023-08-10' },
                { OPERATIONAL_START_DATE: '2023-08-07', OPERATIONAL_UNVERIFIED_DATES: '2023-08-06' },
            ];
            for (const vars of bad) {
                await withEnv(vars, async () => {
                    await expectProblem(await get({ from: '2023-08-05', to: '2023-08-07', group_by: 'day' }),
                        500, 'INTERNAL_ERROR');
                });
            }
        } finally {
            console.error = original;
        }
    });
});

describe('perkiraan dari revenue_forecasts', () => {
    const query = { from: '2023-10-01', to: '2023-10-31', group_by: 'month' };

    test('tabel kosong: kedua horizon not_configured', async () => {
        await client.query('DELETE FROM revenue_forecasts');
        const body = await getOk(query);
        const p = nextPeriods(body.as_of);
        assert.equal(body.forecasts.length, 2);
        for (const [i, horizon] of ['week', 'month'].entries()) {
            const f = body.forecasts[i];
            assert.deepEqual({ ...f, reason: undefined }, {
                horizon, from: p[horizon].from, to: p[horizon].to, revenue: null, status: 'not_configured',
                method: null, updated_at: null, reason: undefined,
            });
            assert.equal(typeof f.reason, 'string');
            assert.ok(f.reason.length > 0);
        }
        // Tren tetap tersedia saat perkiraan belum ada.
        assert.equal(body.revenue, '268217000');
    });

    const METHOD = 'Stage2_Hybrid_SARIMAX_MA56_Kal4Fase';
    const REASON = 'Cakupan data belum mencapai 14 dari 28 hari terakhir.';
    const UPDATED = '2026-12-13T16:30:00.000Z';

    // Minggu (Senin–Minggu) dan bulan kalender yang memuat tanggal ymd.
    function currentPeriods(ymd) {
        const date = parseYmd(ymd);
        const monday = addDays(ymd, -((date.getUTCDay() + 6) % 7));
        const year = date.getUTCFullYear();
        const month = date.getUTCMonth();
        return {
            week: { from: monday, to: addDays(monday, 6) },
            month: { from: toYmd(new Date(Date.UTC(year, month, 1))), to: toYmd(new Date(Date.UTC(year, month + 1, 0))) },
        };
    }

    async function insertForecast({ horizon, from, to, revenue = null, method = null, reason = null, updatedAt = UPDATED }) {
        const status = revenue === null ? 'insufficient_data' : 'available';
        await client.query(
            `INSERT INTO revenue_forecasts (horizon, period_from, period_to, revenue, status, method, reason, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8::timestamptz)`,
            [horizon, from, to, revenue, status, method, status === 'available' ? reason : (reason ?? REASON), updatedAt]);
    }

    const available = (horizon, period, revenue, method = METHOD, updatedAt = UPDATED) => ({
        horizon, from: period.from, to: period.to, revenue, status: 'available', method, updated_at: updatedAt, reason: null,
    });

    test('baris minggu dan bulan berikutnya dikembalikan apa adanya, updated_at UTC', async () => {
        await client.query('DELETE FROM revenue_forecasts');
        const p = nextPeriods(businessDateToday().ymd);
        await insertForecast({ horizon: 'week', ...p.week, revenue: 48000000, method: METHOD });
        await insertForecast({ horizon: 'month', ...p.month });
        const body = await getOk(query);
        assert.deepEqual(body.forecasts, [
            available('week', p.week, '48000000'),
            { horizon: 'month', from: p.month.from, to: p.month.to, revenue: null, status: 'insufficient_data',
                method: null, updated_at: UPDATED, reason: REASON },
        ]);
    });

    test('periode berjalan (sudah mulai, belum berakhir) tetap tampil available', async () => {
        await client.query('DELETE FROM revenue_forecasts');
        const today = businessDateToday().ymd;
        const c = currentPeriods(today);
        await insertForecast({ horizon: 'week', ...c.week, revenue: 41000000, method: METHOD });
        await insertForecast({ horizon: 'month', ...c.month, revenue: 180000000, method: 'baseline_rata_rata_bergerak' });
        let body = await getOk(query);
        assert.deepEqual(body.forecasts, [
            available('week', c.week, '41000000'),
            available('month', c.month, '180000000', 'baseline_rata_rata_bergerak'),
        ]);
        // Batas: periode yang mulai sebelum hari ini dan berakhir tepat hari ini masih terpilih.
        await client.query('DELETE FROM revenue_forecasts');
        const endsToday = { from: addDays(today, -6), to: today };
        await insertForecast({ horizon: 'week', ...endsToday, revenue: 7000000, method: METHOD });
        body = await getOk(query);
        assert.deepEqual(body.forecasts[0], available('week', endsToday, '7000000'));
    });

    test('dua baris memenuhi: periode paling awal, periode sama dipecah updated_at terbaru', async () => {
        await client.query('DELETE FROM revenue_forecasts');
        const today = businessDateToday().ymd;
        const c = currentPeriods(today);
        const n = nextPeriods(today);
        await insertForecast({ horizon: 'week', ...n.week, revenue: 2, method: 'minggu_depan', updatedAt: '2099-01-01T00:00:00Z' });
        await insertForecast({ horizon: 'week', ...c.week, revenue: 1, method: 'lama', updatedAt: '2026-12-06T16:30:00Z' });
        await insertForecast({ horizon: 'week', ...c.week, revenue: 3, method: 'terbaru', updatedAt: UPDATED });
        await insertForecast({ horizon: 'month', ...n.month, revenue: 5, method: 'bulan_depan' });
        await insertForecast({ horizon: 'month', ...c.month, revenue: 4, method: 'bulan_ini' });
        const body = await getOk(query);
        assert.deepEqual(body.forecasts, [
            available('week', c.week, '3', 'terbaru'),
            available('month', c.month, '4', 'bulan_ini'),
        ]);
    });

    test('periode yang sudah berakhir tidak tampil; status mengikuti baris tersimpan terakhir', async () => {
        await client.query('DELETE FROM revenue_forecasts');
        const today = businessDateToday().ymd;
        const c = currentPeriods(today);
        const p = nextPeriods(today);
        const lastWeek = { from: addDays(c.week.from, -7), to: addDays(c.week.from, -1) };
        const lastMonthEnd = addDays(c.month.from, -1);
        const lastMonth = { from: `${lastMonthEnd.slice(0, 8)}01`, to: lastMonthEnd };
        await insertForecast({ horizon: 'week', ...lastWeek, revenue: 9, method: METHOD });
        await insertForecast({ horizon: 'month', ...lastMonth, reason: 'Data lama belum cukup.' });
        const body = await getOk(query);
        assert.equal(body.forecasts[0].status, 'not_configured');
        assert.deepEqual({ ...body.forecasts[0], reason: undefined }, {
            horizon: 'week', from: p.week.from, to: p.week.to, revenue: null, status: 'not_configured',
            method: null, updated_at: null, reason: undefined,
        });
        assert.deepEqual(body.forecasts[1], {
            horizon: 'month', from: p.month.from, to: p.month.to, revenue: null, status: 'insufficient_data',
            method: null, updated_at: UPDATED, reason: 'Data lama belum cukup.',
        });
    });
});
