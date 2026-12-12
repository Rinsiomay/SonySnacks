// Perbarui perkiraan omzet: susun deret omzet harian -> ai-service menjalankan model DS -> simpan ke
// revenue_forecasts. Dipanggil job terjadwal (scripts/forecast-job.mjs), bukan oleh permintaan pengguna:
// perkiraan minggu/bulan tidak berubah tiap detik dan fitting SARIMAX butuh beberapa detik.
//
// Deret harian memakai aturan yang sama dengan grafik tren GET /analytics/trends-forecast (buildTrend):
// histori buku sebelum OPERATIONAL_START_DATE, transaksi penjualan sesudahnya, hari tanpa data = null.
// Validasi dan penulisan memakai fungsi yang sama dengan impor berkas (prisma/import-forecast.js).
import { readHistory, readOperational } from '../controllers/analytics.js';
import { buildTrend, groupRanges, readAnalyticsConfig } from '../utils/analytics.js';
import { businessDateToday } from '../utils/business-date.js';
import { addDays } from '../bot/nlu/dates.js';
import { validateForecastPayload, writeForecasts } from '../../prisma/import-forecast.js';

export const HISTORY_DAYS = 400; // > 1 tahun: cukup untuk musiman mingguan dan MA-56

export async function buildDailyRevenue(prisma, asOf, { days = HISTORY_DAYS, env = process.env } = {}) {
    const config = readAnalyticsConfig(env);
    const from = addDays(asOf, -(days - 1));
    const operationalFrom = config.operationalStart && config.operationalStart > from ? config.operationalStart : from;
    const readsOperational = config.dataMode === 'actual' && config.operationalStart && operationalFrom <= asOf;
    const [historyRows, operationalRows] = await Promise.all([
        readHistory(prisma, config.historySource, from, asOf),
        readsOperational ? readOperational(prisma, operationalFrom, asOf) : [],
    ]);
    const { series } = buildTrend({
        groups: groupRanges(from, asOf, 'day', days), asOf, dataMode: config.dataMode,
        operationalStart: config.operationalStart, unverifiedDates: config.unverifiedDates, historyRows, operationalRows,
    });
    return series.map((d) => ({ date: d.from, revenue: d.revenue === null ? null : Number(d.revenue) }));
}

// asOf bawaan = kemarin: hari ini belum selesai, jadi omzetnya belum lengkap.
export async function refreshForecasts(prisma, aiClient, { asOf, model = 'hybrid', today, env } = {}) {
    const todayYmd = today ?? businessDateToday().ymd;
    const asOfYmd = asOf ?? addDays(todayYmd, -1);
    const history = await buildDailyRevenue(prisma, asOfYmd, { env });
    const observed = history.filter((d) => d.revenue !== null).length;
    const result = await aiClient.forecast({ as_of_date: asOfYmd, model, history });
    const { rows, errors } = validateForecastPayload({ as_of_date: result.as_of_date, forecasts: result.forecasts }, todayYmd);
    if (errors.length) throw new Error(`hasil model ditolak validasi revenue_forecasts: ${errors.join('; ')}`);
    const written = await writeForecasts(prisma, rows);
    return { asOf: asOfYmd, observedDays: observed, written, intervals: result.intervals, guidance: result.guidance };
}
