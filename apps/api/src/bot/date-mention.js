import { parseYmd } from '../utils/business-date.js';
// Deteksi pesan yang menyebut tanggal selain business_date (kontrak §12 butir 6). Cadangan saat
// mentioned_date dari ai-service null atau absen (kontrak §12): Express memeriksa teks asli pemilik.
// Sengaja ketat: ragu berarti tidak dibukukan dan pemilik diarahkan ke web (titik terbuka I).
const RELATIVE = [
    /\b(kemarin|kemaren|kmrn|kmarin|lusa|besok|besuk)\b/,
    /\b(minggu|bulan|tahun|senin|selasa|rabu|kamis|jumat|sabtu)\s+(lalu|kemarin|kemaren|depan)\b/,
    /\b\d+\s+hari\s+(yang\s+)?lalu\b/,
];
const MONTHS = {
    jan: 1, januari: 1, feb: 2, februari: 2, mar: 3, maret: 3, apr: 4, april: 4, mei: 5,
    jun: 6, juni: 6, jul: 7, juli: 7, agu: 8, agt: 8, agustus: 8, sep: 9, sept: 9, september: 9,
    okt: 10, oktober: 10, nov: 11, november: 11, des: 12, desember: 12,
};
const ISO_RE = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g;
const DMY_RE = /\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}|\d{2}))?\b/g;
const DAY_MONTH_RE = new RegExp(`\\b(\\d{1,2})\\s+(${Object.keys(MONTHS).join('|')})\\b(?:\\s+(\\d{4}))?`, 'g');
const TGL_RE = /\b(?:tgl|tanggal)\.?\s*(\d{1,2})\b/g;
const pad = (n) => String(n).padStart(2, '0');
export function mentionsOtherDate(text, businessDate) {
    let t = String(text ?? '').toLowerCase();
    if (RELATIVE.some((re) => re.test(t))) return true;
    const [by, bm] = businessDate.split('-').map(Number);
    // Tanggal yang tidak ada di kalender juga dianggap "tanggal lain".
    const differs = (y, m, d) => {
        const ymd = `${y}-${pad(m)}-${pad(d)}`;
        return !parseYmd(ymd) || ymd !== businessDate;
    };
    for (const [, y, m, d] of t.matchAll(ISO_RE)) {
        if (differs(Number(y), Number(m), Number(d))) return true;
    }
    t = t.replace(ISO_RE, ' ');
    for (const [, d, m, y] of t.matchAll(DMY_RE)) {
        const year = y === undefined ? by : y.length === 2 ? 2000 + Number(y) : Number(y);
        if (differs(year, Number(m), Number(d))) return true;
    }
    for (const [, d, name, y] of t.matchAll(DAY_MONTH_RE)) {
        if (differs(y === undefined ? by : Number(y), MONTHS[name], Number(d))) return true;
    }
    for (const [, d] of t.matchAll(TGL_RE)) {
        if (differs(by, bm, Number(d))) return true;
    }
    return false;
}
