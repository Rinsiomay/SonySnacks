// Tanggal usaha hari ini di zona Asia/Jakarta: ymd untuk respons, date untuk kolom DATE.
export function businessDateToday() {
    const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
    return { ymd, date: new Date(`${ymd}T00:00:00Z`) };
}

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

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

// Minggu dan bulan kalender berikutnya dari as_of, sama dengan predict_forecast.py:
// minggu = Senin sesudah as_of (as_of Senin → Senin depan), bulan = bulan sesudah bulan as_of.
export function nextPeriods(asOfYmd) {
    const asOf = parseYmd(asOfYmd);
    const weekday = (asOf.getUTCDay() + 6) % 7; // Senin = 0
    const weekFrom = new Date(asOf.getTime() + (7 - weekday) * DAY_MS);
    const year = asOf.getUTCFullYear();
    const month = asOf.getUTCMonth();
    return {
        week: { from: toYmd(weekFrom), to: toYmd(new Date(weekFrom.getTime() + 6 * DAY_MS)) },
        month: { from: toYmd(new Date(Date.UTC(year, month + 1, 1))), to: toYmd(new Date(Date.UTC(year, month + 2, 0))) },
    };
}
