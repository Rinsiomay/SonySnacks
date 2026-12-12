// Tanggal dan periode dari teks pesan, dibaca dengan aturan (bukan LLM). Semua tanggal YYYY-MM-DD.
// - mentionedDate: tanggal pertama yang disebut pesan ("kemarin", "8/12", "tgl 8"), atau null.
// - findPeriod: rentang untuk ringkasan penjualan. Tanpa periode = awal bulan s.d. hari ini,
//   sama dengan bawaan GET /dashboard/overview. Ujung tidak pernah melewati hari ini.
// Ungkapan yang tidak menunjuk tanggal pasti ("31/2", "besok" untuk ringkasan) menghasilkan null.

export const MONTHS = {
    jan: 1, januari: 1, feb: 2, februari: 2, mar: 3, maret: 3, apr: 4, april: 4, mei: 5,
    jun: 6, juni: 6, jul: 7, juli: 7, agu: 8, agt: 8, agustus: 8, sep: 9, sept: 9, september: 9,
    okt: 10, oktober: 10, nov: 11, november: 11, des: 12, desember: 12,
};
const MONTH_ALT = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|');

const pad = (n) => String(n).padStart(2, '0');
const toYmd = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const fromYmd = (s) => new Date(`${s}T00:00:00Z`);
export function addDays(ymd, n) {
    const d = fromYmd(ymd);
    d.setUTCDate(d.getUTCDate() + n);
    return toYmd(d);
}
function makeDate(y, m, d) {
    if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
    const s = `${y}-${pad(m)}-${pad(d)}`;
    return toYmd(fromYmd(s)) === s ? s : null; // menolak 31/2
}
const yearOf = (raw, fallback) => (raw === undefined ? fallback : raw.length === 2 ? 2000 + Number(raw) : Number(raw));
const parts = (ymd) => ymd.split('-').map(Number);
const weekdayMon0 = (ymd) => (fromYmd(ymd).getUTCDay() + 6) % 7; // Senin = 0
const monthEnd = (y, m) => toYmd(new Date(Date.UTC(y, m, 0)));

// Urutan penting: "kemarin lusa" sebelum "kemarin" dan "lusa".
const RELATIVE = [
    [/\b(?:kemarin|kemaren)\s+lusa\b/, -2],
    [/\b(?:kemarin|kemaren|kmrn|kmarin)\b/, -1],
    [/\b(?:hari|hr)\s+ini\b/, 0],
    [/\b(?:besok|besuk)\b/, 1],
    [/\blusa\b/, 2],
];
const DAYS_AGO_RE = /\b(\d{1,3})\s+(?:hari|hr)\s+(?:yang\s+|yg\s+)?lalu\b/g;
const ISO_RE = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g;
// "-" hanya bila ada tahun, supaya "1-2 bal" tidak dibaca 1 Februari.
const DMY_SLASH_RE = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?\b/g;
const DMY_DASH_RE = /\b(\d{1,2})-(\d{1,2})-(\d{4}|\d{2})\b/g;
const DAY_MONTH_RE = new RegExp(`\\b(\\d{1,2})\\s+(${MONTH_ALT})\\b(?:\\s+(\\d{4}))?`, 'g');
const TGL_RE = /\b(?:tgl|tanggal)\.?\s*(\d{1,2})\b/g;

export function mentionedDate(text, businessDate) {
    let t = String(text ?? '').toLowerCase();
    const [by, bm] = parts(businessDate);
    const found = [];
    const scan = (re, toDate) => {
        const g = new RegExp(re.source, 'g');
        for (const m of [...t.matchAll(g)]) {
            found.push([m.index, toDate(m)]);
            t = t.slice(0, m.index) + ' '.repeat(m[0].length) + t.slice(m.index + m[0].length);
        }
    };
    for (const [re, offset] of RELATIVE) scan(re, () => addDays(businessDate, offset));
    scan(DAYS_AGO_RE, (m) => addDays(businessDate, -Number(m[1])));
    scan(ISO_RE, (m) => makeDate(Number(m[1]), Number(m[2]), Number(m[3])));
    scan(DMY_DASH_RE, (m) => makeDate(yearOf(m[3], by), Number(m[2]), Number(m[1])));
    scan(DMY_SLASH_RE, (m) => makeDate(yearOf(m[3], by), Number(m[2]), Number(m[1])));
    scan(DAY_MONTH_RE, (m) => makeDate(yearOf(m[3], by), MONTHS[m[2]], Number(m[1])));
    scan(TGL_RE, (m) => makeDate(by, bm, Number(m[1])));
    if (found.length === 0) return null;
    found.sort((a, b) => a[0] - b[0]);
    return found[0][1];
}

const RANGE_RE = new RegExp(
    `\\b(?:tgl\\.?\\s*|tanggal\\s+)?(\\d{1,2})\\s*(?:-|s\\/?d|sampai|sampe|hingga)\\s*(\\d{1,2})`
    + `(?:\\s+(${MONTH_ALT}))?\\b(?:\\s+(\\d{4}))?`);
const MONTH_ONLY_RE = new RegExp(`\\b(?:bulan\\s+|bln\\s+)?(${MONTH_ALT})\\b(?:\\s+(\\d{4}))?`);
const LAST_N_RE = /\b(\d{1,3})\s+(?:hari|hr)\s+(?:terakhir|belakangan)\b/;
const PERIOD_WORDS = [
    [/\bminggu\s+(?:lalu|kemarin|kemaren)\b|\bpekan\s+lalu\b/, 'minggu_lalu'],
    [/\bminggu\s+ini\b|\bpekan\s+ini\b/, 'minggu_ini'],
    [/\bbulan\s+(?:lalu|kemarin|kemaren)\b|\bbln\s+lalu\b/, 'bulan_lalu'],
    [/\bbulan\s+ini\b|\bbln\s+ini\b/, 'bulan_ini'],
    [/\btahun\s+ini\b|\bthn\s+ini\b/, 'tahun_ini'],
];
const UNPARSEABLE = [DMY_SLASH_RE, DMY_DASH_RE, ISO_RE, TGL_RE, DAY_MONTH_RE, /\b(?:besok|besuk|lusa)\b/];

function clamp(from, to, bd) {
    const end = to > bd ? bd : to;
    return from <= end ? { from, to: end } : null;
}

export function findPeriod(text, businessDate) {
    const t = String(text ?? '').toLowerCase();
    const bd = businessDate;
    const [by, bm] = parts(bd);
    const monthStart = `${by}-${pad(bm)}-01`;

    for (const [re, kind] of PERIOD_WORDS) {
        if (!re.test(t)) continue;
        if (kind === 'minggu_ini') return clamp(addDays(bd, -weekdayMon0(bd)), bd, bd);
        if (kind === 'minggu_lalu') {
            const start = addDays(bd, -weekdayMon0(bd) - 7);
            return clamp(start, addDays(start, 6), bd);
        }
        if (kind === 'bulan_ini') return clamp(monthStart, bd, bd);
        if (kind === 'bulan_lalu') {
            const last = addDays(monthStart, -1);
            return clamp(`${last.slice(0, 7)}-01`, last, bd);
        }
        return clamp(`${by}-01-01`, bd, bd);
    }
    let m = t.match(LAST_N_RE);
    if (m) {
        const n = Number(m[1]);
        return n >= 1 ? clamp(addDays(bd, -(n - 1)), bd, bd) : null;
    }
    m = t.match(RANGE_RE);
    if (m) {
        const month = m[3] ? MONTHS[m[3]] : bm;
        const year = m[4] ? Number(m[4]) : by;
        const from = makeDate(year, month, Number(m[1]));
        const to = makeDate(year, month, Number(m[2]));
        if (!from || !to || from > to) return null;
        return clamp(from, to, bd);
    }
    const day = mentionedDate(text, bd);
    if (day) return clamp(day, day, bd);
    if (UNPARSEABLE.some((re) => new RegExp(re.source).test(t))) return null;
    m = t.match(MONTH_ONLY_RE);
    if (m) {
        const month = MONTHS[m[1]];
        const year = m[2] ? Number(m[2]) : (month <= bm ? by : by - 1);
        return clamp(`${year}-${pad(month)}-01`, monthEnd(year, month), bd);
    }
    return clamp(monthStart, bd, bd);
}
