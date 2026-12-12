import { HttpException } from '../exceptions/http-exception.js';
import { MAX_ANALYTICS_GROUPS, buildTrend, groupRanges, readAnalyticsConfig } from '../utils/analytics.js';
import { businessDateToday, nextPeriods } from '../utils/business-date.js';

const HORIZONS = ['week', 'month'];
const NOT_CONFIGURED_REASON = 'Sumber untuk periode ini belum disiapkan.';

function validationError(detail, path, message) {
    return new HttpException({
        status: 422, title: 'Unprocessable Entity', code: 'VALIDATION_ERROR',
        detail, errors: [{ path, message }],
    });
}

// Semua kolom dibaca sebagai teks lewat SQL, supaya tanggal dan rupiah keluar persis dalam format kontrak
// dan updated_at selalu berformat RFC 3339 UTC.
export function readHistory(prisma, source, from, to) {
    return prisma.$queryRaw`
        SELECT to_char("date", 'YYYY-MM-DD') AS date, revenue::text AS revenue, is_dummy,
               revenue_definition::text AS revenue_definition
        FROM historical_daily_revenue
        WHERE source = ${source} AND "date" BETWEEN ${from}::date AND ${to}::date`;
}

// Penjualan bersih sesudah diskon item dan transaksi, sebelum modal (rumus itemNet di dashboard.js).
// Koreksi memperbarui baris item di tempat, jadi yang terbaca selalu revisi yang berlaku.
export function readOperational(prisma, from, to) {
    return prisma.$queryRaw`
        SELECT to_char(t."date", 'YYYY-MM-DD') AS date,
               SUM(ti.quantity::bigint * COALESCE(ti.sale_price, 0)
                   - ti.discount_amount - ti.allocated_transaction_discount)::text AS revenue
        FROM transactions t
        JOIN transaction_items ti ON ti.transaction_id = t.id
        WHERE t.type = 'penjualan' AND t."date" BETWEEN ${from}::date AND ${to}::date
        GROUP BY t."date"`;
}

// Kontrak §9: per horizon, baris yang periodenya belum berakhir (period_to >= as_of) dengan periode paling
// awal. Beberapa baris untuk periode yang sama dipecah oleh updated_at terbaru, lalu id.
function readCurrentForecasts(prisma, asOf) {
    return prisma.$queryRaw`
        SELECT DISTINCT ON (rf.horizon) rf.horizon::text AS horizon,
               to_char(rf.period_from, 'YYYY-MM-DD') AS period_from, to_char(rf.period_to, 'YYYY-MM-DD') AS period_to,
               rf.revenue::text AS revenue, rf.status::text AS status, rf.method, rf.reason,
               to_char(rf.updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS updated_at
        FROM revenue_forecasts rf
        WHERE rf.period_to >= ${asOf}::date
        ORDER BY rf.horizon, rf.period_from, rf.period_to, rf.updated_at DESC, rf.id DESC`;
}
// Bila tidak ada baris yang memenuhi, status mengikuti baris tersimpan terakhir per horizon (periode
// paling akhir, lalu updated_at terbaru): insufficient_data tetap insufficient_data, selainnya not_configured.
function readLastEndedForecasts(prisma, asOf) {
    return prisma.$queryRaw`
        SELECT DISTINCT ON (rf.horizon) rf.horizon::text AS horizon, rf.status::text AS status, rf.reason,
               to_char(rf.updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS updated_at
        FROM revenue_forecasts rf
        WHERE rf.period_to < ${asOf}::date
        ORDER BY rf.horizon, rf.period_to DESC, rf.period_from DESC, rf.updated_at DESC, rf.id DESC`;
}

export function createAnalyticsController({ prisma }) {
    return {
        async trendsForecast(req, res, next) {
            try {
                const { from, to, group_by: groupBy } = req.validatedQuery;
                if (from > to) {
                    throw validationError('Rentang tanggal tidak valid.', '/from', 'from tidak boleh setelah to.');
                }
                const groups = groupRanges(from, to, groupBy);
                if (!groups) {
                    throw validationError('Rentang terlalu panjang.', '/to',
                        `Maksimal ${MAX_ANALYTICS_GROUPS} kelompok; persempit rentang atau pakai group_by yang lebih besar.`);
                }

                const config = readAnalyticsConfig();
                const asOf = businessDateToday().ymd;
                const periods = nextPeriods(asOf);
                const operationalFrom = config.operationalStart && config.operationalStart > from
                    ? config.operationalStart : from;
                const operationalTo = asOf < to ? asOf : to;
                const readsOperational = config.dataMode === 'actual' && config.operationalStart
                    && operationalFrom <= operationalTo;

                const [historyRows, operationalRows, currentRows, endedRows] = await Promise.all([
                    readHistory(prisma, config.historySource, from, to),
                    readsOperational ? readOperational(prisma, operationalFrom, operationalTo) : [],
                    readCurrentForecasts(prisma, asOf),
                    readLastEndedForecasts(prisma, asOf),
                ]);

                const { revenue, series } = buildTrend({
                    groups, asOf, dataMode: config.dataMode, operationalStart: config.operationalStart,
                    unverifiedDates: config.unverifiedDates, historyRows, operationalRows,
                });

                const forecasts = HORIZONS.map((horizon) => {
                    const row = currentRows.find((r) => r.horizon === horizon);
                    if (row) {
                        return {
                            horizon, from: row.period_from, to: row.period_to, revenue: row.revenue, status: row.status,
                            method: row.method, updated_at: row.updated_at, reason: row.reason,
                        };
                    }
                    // Tanpa baris berjalan, periode yang ditampilkan adalah periode yang akan diisi impor berikutnya.
                    const period = periods[horizon];
                    const ended = endedRows.find((r) => r.horizon === horizon);
                    if (ended?.status === 'insufficient_data') {
                        return {
                            horizon, from: period.from, to: period.to, revenue: null, status: 'insufficient_data',
                            method: null, updated_at: ended.updated_at, reason: ended.reason,
                        };
                    }
                    return {
                        horizon, from: period.from, to: period.to, revenue: null, status: 'not_configured',
                        method: null, updated_at: null, reason: NOT_CONFIGURED_REASON,
                    };
                });

                return res.status(200).json({
                    period: { from, to },
                    as_of: asOf,
                    group_by: groupBy,
                    revenue,
                    data_mode: config.dataMode,
                    series,
                    forecasts,
                });
            } catch (err) {
                return next(err);
            }
        },
    };
}
