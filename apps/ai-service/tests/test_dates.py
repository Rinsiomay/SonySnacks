from datetime import date

import pytest

from app.dates import find_mentioned_date

BD = date(2026, 12, 10)  # Kamis


@pytest.mark.parametrize("text, expected", [
    # tanpa tanggal
    ("ambil 5 bal basreng toko B", None),
    ("kirim 1-2 bal kerupuk", None),            # rentang jumlah, bukan tanggal
    ("stok kacang atom", None),
    ("jual 3 pak eceran", None),
    # relatif
    ("hari ini ambil 5 bal basreng", BD),
    ("kemarin ambil 5 bal basreng", date(2026, 12, 9)),
    ("kmrn toko B ambil kerupuk", date(2026, 12, 9)),
    ("Kemaren ambil basreng", date(2026, 12, 9)),
    ("kemarin lusa ambil basreng", date(2026, 12, 8)),
    ("besok kirim kerupuk", date(2026, 12, 11)),
    ("lusa kirim kerupuk", date(2026, 12, 12)),
    ("3 hari lalu ambil basreng", date(2026, 12, 7)),
    ("2 hari yang lalu ambil basreng", date(2026, 12, 8)),
    # pasti
    ("2026-12-08 ambil basreng", date(2026, 12, 8)),
    ("tgl 8/12 ambil basreng", date(2026, 12, 8)),
    ("8/12/2026 ambil basreng", date(2026, 12, 8)),
    ("8-12-26 ambil basreng", date(2026, 12, 8)),
    ("tanggal 8 ambil basreng", date(2026, 12, 8)),
    ("tgl. 3 kirim kerupuk", date(2026, 12, 3)),
    ("8 desember ambil basreng", date(2026, 12, 8)),
    ("5 Des 2025 ambil basreng", date(2025, 12, 5)),
    ("tanggal 8 november ambil basreng", date(2026, 11, 8)),  # bukan 8 Desember
    # tidak pasti atau tidak ada di kalender: tidak ditebak
    ("31/2 ambil basreng", None),
    ("tanggal 32 ambil basreng", None),
    # lebih dari satu: yang pertama disebut
    ("kemarin, eh 8/12 ambil basreng", date(2026, 12, 9)),
])
def test_find_mentioned_date(text, expected):
    assert find_mentioned_date(text, BD) == expected


def test_lintas_tahun():
    assert find_mentioned_date("kemarin ambil basreng", date(2027, 1, 1)) == date(2026, 12, 31)
