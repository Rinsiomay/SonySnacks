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
