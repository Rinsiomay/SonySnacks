// Aturan seri tren pendapatan (FS-11, kontrak-api §9): konfigurasi sumber, pengelompokan tanggal,
// dan satu sumber per hari. Fungsi murni tanpa akses database.
import { parseYmd, toYmd } from './business-date.js';

export const DEFAULT_HISTORY_SOURCE = 'sony_buku_v1';
// Batas kelompok per permintaan, sama dengan MAX_ANALYTICS_GROUPS di apps/web/src/lib/analytics.ts.
export const MAX_ANALYTICS_GROUPS = 366;

const DAY_MS = 86_400_000;
const DATA_MODES = new Set(['actual', 'dummy']);

// Dibaca per permintaan. Nilai yang salah adalah salah konfigurasi server: dilempar supaya respons
// menjadi 500, bukan angka yang diam-diam salah.
export function readAnalyticsConfig(env = process.env) {
    const historySource = env.HISTORICAL_ACTIVE_SOURCE?.trim() || DEFAULT_HISTORY_SOURCE;
    const operationalStart = env.OPERATIONAL_START_DATE?.trim() || null;
    if (operationalStart && !parseYmd(operationalStart)) {
        throw new Error('OPERATIONAL_START_DATE harus tanggal YYYY-MM-DD');
    }
    const dataMode = env.ANALYTICS_DATA_MODE?.trim().toLowerCase() || 'actual';
    if (!DATA_MODES.has(dataMode)) throw new Error('ANALYTICS_DATA_MODE harus actual atau dummy');
    return { historySource, operationalStart, dataMode };
}

const addDays = (date, days) => new Date(date.getTime() + days * DAY_MS);

function nextGroupStart(date, groupBy) {
    if (groupBy === 'day') return addDays(date, 1);
    if (groupBy === 'week') return addDays(date, 7 - ((date.getUTCDay() + 6) % 7)); // Senin berikutnya
    const next = new Date(date);
    next.setUTCMonth(next.getUTCMonth() + 1, 1);
    return next;
}

// Kelompok [{from, to}] dari `from` s.d. `to` (inklusif). Minggu mulai Senin, bulan mulai tanggal 1,
// kelompok pertama dan terakhir dipotong ke rentang. null bila jumlahnya melebihi `max`.
export function groupRanges(from, to, groupBy, max = MAX_ANALYTICS_GROUPS) {
    const end = parseYmd(to);
    const groups = [];
    for (let start = parseYmd(from); start <= end; start = nextGroupStart(start, groupBy)) {
        if (groups.length === max) return null;
        const last = addDays(nextGroupStart(start, groupBy), -1);
        groups.push({ from: toYmd(start), to: toYmd(last < end ? last : end) });
    }
    return groups;
}

// Seri per kelompok dengan satu sumber per hari:
// - hari sesudah asOf belum terjadi, jadi tanpa cakupan;
// - mode dummy hanya memakai baris histori is_dummy;
// - mulai operationalStart memakai transaksi penjualan (hari tanpa penjualan = 0);
// - sebelumnya memakai histori aktual berdefinisi setelah_diskon.
// Satu hari tanpa cakupan membuat kelompoknya null/missing dan total rentang null.
export function buildTrend({ groups, asOf, dataMode, operationalStart, historyRows, operationalRows }) {
    const dummy = dataMode === 'dummy';
    const history = new Map();
    for (const row of historyRows) {
        const usable = dummy ? row.is_dummy : !row.is_dummy && row.revenue_definition === 'setelah_diskon';
        if (usable) history.set(row.date, BigInt(row.revenue));
    }
    const operational = new Map(operationalRows.map((row) => [row.date, BigInt(row.revenue)]));

    function dayValue(ymd) {
        if (ymd > asOf) return null;
        if (!dummy && operationalStart && ymd >= operationalStart) {
            return { revenue: operational.get(ymd) ?? 0n, kind: 'operational' };
        }
        const revenue = history.get(ymd);
        return revenue === undefined ? null : { revenue, kind: dummy ? 'dummy' : 'historical' };
    }

    let total = 0n;
    let complete = true;
    const series = groups.map(({ from, to }) => {
        let sum = 0n;
        const kinds = new Set();
        const end = parseYmd(to);
        for (let date = parseYmd(from); date <= end; date = addDays(date, 1)) {
            const day = dayValue(toYmd(date));
            if (!day) {
                complete = false;
                return { from, to, revenue: null, source: 'missing' };
            }
            sum += day.revenue;
            kinds.add(day.kind);
        }
        total += sum;
        return { from, to, revenue: String(sum), source: kinds.size > 1 ? 'combined' : [...kinds][0] };
    });
    return { revenue: complete ? String(total) : null, series };
}
