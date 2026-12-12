"""mentioned_date: tanggal yang disebut pesan, dibaca dengan aturan biasa (bukan LLM).

Polanya mengikuti apps/api/src/bot/date-mention.js supaya api dan ai-service sepakat soal
"pesan ini menyebut tanggal". Kata relatif ("kemarin", "3 hari lalu") dihitung dari business_date.
Ungkapan yang tidak menunjuk satu hari pasti ("minggu lalu") dan tanggal yang tidak ada di
kalender ("31/2") menghasilkan None: tanggal tidak pernah ditebak.
"""

import re
from datetime import date, timedelta
from typing import List, Optional, Tuple

MONTHS = {
    "jan": 1, "januari": 1, "feb": 2, "februari": 2, "mar": 3, "maret": 3, "apr": 4, "april": 4,
    "mei": 5, "jun": 6, "juni": 6, "jul": 7, "juli": 7, "agu": 8, "agt": 8, "agustus": 8,
    "sep": 9, "sept": 9, "september": 9, "okt": 10, "oktober": 10, "nov": 11, "november": 11,
    "des": 12, "desember": 12,
}

# Urutan penting: "kemarin lusa" harus dicek sebelum "kemarin" dan "lusa".
RELATIVE = [
    (re.compile(r"\bkemarin\s+lusa\b|\bkemaren\s+lusa\b"), -2),
    (re.compile(r"\b(?:kemarin|kemaren|kmrn|kmarin)\b"), -1),
    (re.compile(r"\b(?:hari\s+ini|hr\s+ini)\b"), 0),
    (re.compile(r"\b(?:besok|besuk)\b"), 1),
    (re.compile(r"\blusa\b"), 2),
]
DAYS_AGO_RE = re.compile(r"\b(\d{1,3})\s+(?:hari|hr)\s+(?:yang\s+|yg\s+)?lalu\b")
ISO_RE = re.compile(r"\b(\d{4})-(\d{1,2})-(\d{1,2})\b")
# d/m, d/m/yy, d/m/yyyy; tanda "-" hanya bila ada tahun, supaya "1-2 bal" tidak dibaca 1 Februari.
DMY_SLASH_RE = re.compile(r"\b(\d{1,2})/(\d{1,2})(?:/(\d{4}|\d{2}))?\b")
DMY_DASH_RE = re.compile(r"\b(\d{1,2})-(\d{1,2})-(\d{4}|\d{2})\b")
DAY_MONTH_RE = re.compile(r"\b(\d{1,2})\s+(" + "|".join(sorted(MONTHS, key=len, reverse=True)) + r")\b(?:\s+(\d{4}))?")
TGL_RE = re.compile(r"\b(?:tgl|tanggal)\.?\s*(\d{1,2})\b")


def _make(y: int, m: int, d: int) -> Optional[date]:
    try:
        return date(y, m, d)
    except ValueError:
        return None


def _year(raw: Optional[str], default: int) -> int:
    if raw is None:
        return default
    return 2000 + int(raw) if len(raw) == 2 else int(raw)


def find_mentioned_date(text: str, business_date: date) -> Optional[date]:
    """Tanggal pertama (menurut posisi di pesan) yang disebut, atau None.

    Pola dicek dari yang paling spesifik. Bagian teks yang sudah terbaca dikosongkan, supaya
    "tanggal 8 november" tidak terbaca lagi sebagai "tanggal 8" bulan berjalan.
    """
    t = text.lower()
    found: List[Tuple[int, Optional[date]]] = []
    by = business_date.year

    def scan(regex, to_date):
        nonlocal t
        for m in list(regex.finditer(t)):
            found.append((m.start(), to_date(m)))
            t = t[: m.start()] + " " * (m.end() - m.start()) + t[m.end():]

    for pattern, offset in RELATIVE:
        scan(pattern, lambda m, o=offset: business_date + timedelta(days=o))
    scan(DAYS_AGO_RE, lambda m: business_date - timedelta(days=int(m.group(1))))
    scan(ISO_RE, lambda m: _make(int(m.group(1)), int(m.group(2)), int(m.group(3))))
    scan(DMY_DASH_RE, lambda m: _make(_year(m.group(3), by), int(m.group(2)), int(m.group(1))))
    scan(DMY_SLASH_RE, lambda m: _make(_year(m.group(3), by), int(m.group(2)), int(m.group(1))))
    scan(DAY_MONTH_RE, lambda m: _make(_year(m.group(3), by), MONTHS[m.group(2)], int(m.group(1))))
    scan(TGL_RE, lambda m: _make(by, business_date.month, int(m.group(1))))

    if not found:
        return None
    found.sort(key=lambda pair: pair[0])
    return found[0][1]


# ---------------------------------------------------------------------------------------------
# Periode untuk tanya_ringkasan: rentang tanggal pasti, juga dibaca dengan aturan (bukan LLM).
# Tanpa periode di pesan = awal bulan sampai business_date, sama dengan bawaan dashboard
# (GET /dashboard/overview), supaya angka bot dan dashboard cocok.
# Ujung rentang tidak pernah melewati business_date.
# ---------------------------------------------------------------------------------------------

_MONTH_ALT = "|".join(sorted(MONTHS, key=len, reverse=True))
_RANGE_RE = re.compile(
    r"\b(?:tgl\.?\s*|tanggal\s+)?(\d{1,2})\s*(?:-|s/?d|sampai|sampe|hingga)\s*(\d{1,2})"
    r"(?:\s+(" + _MONTH_ALT + r"))?\b(?:\s+(\d{4}))?")
_MONTH_ONLY_RE = re.compile(r"\b(?:bulan\s+|bln\s+)?(" + _MONTH_ALT + r")\b(?:\s+(\d{4}))?")
_LAST_N_RE = re.compile(r"\b(\d{1,3})\s+(?:hari|hr)\s+(?:terakhir|belakangan)\b")
_PERIOD_WORDS = [
    (re.compile(r"\bminggu\s+(?:lalu|kemarin|kemaren)\b|\bpekan\s+lalu\b"), "minggu_lalu"),
    (re.compile(r"\bminggu\s+ini\b|\bpekan\s+ini\b"), "minggu_ini"),
    (re.compile(r"\bbulan\s+(?:lalu|kemarin|kemaren)\b|\bbln\s+lalu\b"), "bulan_lalu"),
    (re.compile(r"\bbulan\s+ini\b|\bbln\s+ini\b"), "bulan_ini"),
    (re.compile(r"\btahun\s+ini\b|\bthn\s+ini\b"), "tahun_ini"),
]


def _month_end(y: int, m: int) -> date:
    return (date(y + (m == 12), m % 12 + 1, 1) - timedelta(days=1))


def _clamp(start: date, end: date, bd: date) -> Optional[Tuple[date, date]]:
    end = min(end, bd)
    return (start, end) if start <= end else None


def find_period(text: str, business_date: date) -> Optional[Tuple[date, date]]:
    """Rentang (from, to) yang disebut pesan, bawaan awal bulan..business_date.

    None bila pesan menyebut periode yang tidak bisa dipastikan atau seluruhnya di masa depan
    (misalnya "31/2" atau "besok"): periode tidak pernah ditebak.
    """
    t = text.lower()
    bd = business_date

    for pattern, kind in _PERIOD_WORDS:
        if pattern.search(t):
            if kind == "minggu_ini":
                return _clamp(bd - timedelta(days=bd.weekday()), bd, bd)
            if kind == "minggu_lalu":
                start = bd - timedelta(days=bd.weekday() + 7)
                return _clamp(start, start + timedelta(days=6), bd)
            if kind == "bulan_ini":
                return _clamp(bd.replace(day=1), bd, bd)
            if kind == "bulan_lalu":
                last = bd.replace(day=1) - timedelta(days=1)
                return _clamp(last.replace(day=1), last, bd)
            return _clamp(date(bd.year, 1, 1), bd, bd)  # tahun_ini

    m = _LAST_N_RE.search(t)
    if m:
        n = int(m.group(1))
        return _clamp(bd - timedelta(days=max(n, 1) - 1), bd, bd) if n >= 1 else None

    m = _RANGE_RE.search(t)
    if m:
        month = MONTHS[m.group(3)] if m.group(3) else bd.month
        year = int(m.group(4)) if m.group(4) else bd.year
        start, end = _make(year, month, int(m.group(1))), _make(year, month, int(m.group(2)))
        if start is None or end is None or start > end:
            return None
        return _clamp(start, end, bd)

    # Satu hari pasti (kemarin, 8 desember, tgl 8, 8/12, ...) memakai pembaca mentioned_date.
    day = find_mentioned_date(text, bd)
    if day is not None:
        return _clamp(day, day, bd)
    if _mentions_unparseable_date(t):
        return None

    m = _MONTH_ONLY_RE.search(t)
    if m:
        month = MONTHS[m.group(1)]
        year = int(m.group(2)) if m.group(2) else (bd.year if month <= bd.month else bd.year - 1)
        return _clamp(date(year, month, 1), _month_end(year, month), bd)

    return _clamp(bd.replace(day=1), bd, bd)


def _mentions_unparseable_date(t: str) -> bool:
    """Pesan menyebut tanggal yang gagal dibaca (misal "31/2", "tanggal 32") atau masa depan."""
    return bool(
        DMY_SLASH_RE.search(t) or DMY_DASH_RE.search(t) or ISO_RE.search(t) or TGL_RE.search(t)
        or DAY_MONTH_RE.search(t) or re.search(r"\b(?:besok|besuk|lusa)\b", t)
    )
