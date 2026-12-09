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

// Semua kolom dibaca sebagai teks lewat SQL, supaya tanggal, rupiah, dan updated_at tidak bergantung
// pada zona sesi PostgreSQL (DB lokal bisa Asia/Bangkok, Supabase UTC). createPrisma() tidak diubah.
function readHistory(prisma, source, from, to) {
    return prisma.$queryRaw`
        SELECT to_char("date", 'YYYY-MM-DD') AS date, revenue::text AS revenue, is_dummy,
               revenue_definition::text AS revenue_definition
        FROM historical_daily_revenue
        WHERE source = ${source} AND "date" BETWEEN ${from}::date AND ${to}::date`;
}

// Penjualan bersih sesudah diskon item dan transaksi, sebelum modal (rumus itemNet di dashboard.js).
// Koreksi memperbarui baris item di tempat, jadi yang terbaca selalu revisi yang berlaku.
function readOperational(prisma, from, to) {
    return prisma.$queryRaw`
        SELECT to_char(t."date", 'YYYY-MM-DD') AS date,
               SUM(ti.quantity::bigint * COALESCE(ti.sale_price, 0)
                   - ti.discount_amount - ti.allocated_transaction_discount)::text AS revenue
        FROM transactions t
        JOIN transaction_items ti ON ti.transaction_id = t.id
        WHERE t.type = 'penjualan' AND t."date" BETWEEN ${from}::date AND ${to}::date
        GROUP BY t."date"`;
}

function readForecasts(prisma, periods) {
    return prisma.$queryRaw`
        SELECT horizon::text AS horizon, revenue::text AS revenue, status::text AS status, method, reason,
               to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS updated_at
        FROM revenue_forecasts
        WHERE (horizon = 'week' AND period_from = ${periods.week.from}::date AND period_to = ${periods.week.to}::date)
           OR (horizon = 'month' AND period_from = ${periods.month.from}::date AND period_to = ${periods.month.to}::date)
        ORDER BY revenue_forecasts.updated_at DESC`;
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

                const [historyRows, operationalRows, forecastRows] = await Promise.all([
                    readHistory(prisma, config.historySource, from, to),
                    readsOperational ? readOperational(prisma, operationalFrom, operationalTo) : [],
                    readForecasts(prisma, periods),
                ]);

                const { revenue, series } = buildTrend({
                    groups, asOf, dataMode: config.dataMode, operationalStart: config.operationalStart,
                    historyRows, operationalRows,
                });

                const forecasts = HORIZONS.map((horizon) => {
                    const period = periods[horizon];
                    const row = forecastRows.find((r) => r.horizon === horizon);
                    if (!row) {
                        return {
                            horizon, from: period.from, to: period.to, revenue: null, status: 'not_configured',
                            method: null, updated_at: null, reason: NOT_CONFIGURED_REASON,
                        };
                    }
                    return {
                        horizon, from: period.from, to: period.to, revenue: row.revenue, status: row.status,
                        method: row.method, updated_at: row.updated_at, reason: row.reason,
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
