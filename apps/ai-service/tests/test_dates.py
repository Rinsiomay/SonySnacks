from datetime import date

import pytest

from app.dates import find_mentioned_date, find_period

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


SAT = date(2026, 12, 12)  # Sabtu


@pytest.mark.parametrize("text, expected", [
    ("toko B ambil basreng berapa", (date(2026, 12, 1), SAT)),           # bawaan = dashboard
    ("omzet hari ini", (SAT, SAT)),
    ("laba kemarin", (date(2026, 12, 11), date(2026, 12, 11))),
    ("rekap minggu ini", (date(2026, 12, 7), SAT)),                      # mulai Senin
    ("penjualan minggu lalu", (date(2026, 11, 30), date(2026, 12, 6))),
    ("laba bulan ini", (date(2026, 12, 1), SAT)),
    ("omzet bulan lalu", (date(2026, 11, 1), date(2026, 11, 30))),
    ("penjualan november", (date(2026, 11, 1), date(2026, 11, 30))),
    ("omzet nov", (date(2026, 11, 1), date(2026, 11, 30))),
    ("penjualan januari", (date(2026, 1, 1), date(2026, 1, 31))),        # bulan lewat, tahun berjalan
    ("laba 7 hari terakhir", (date(2026, 12, 6), SAT)),
    ("omzet tgl 1-10", (date(2026, 12, 1), date(2026, 12, 10))),
    ("laba 1 sampai 5 desember", (date(2026, 12, 1), date(2026, 12, 5))),
    ("omzet 8 desember", (date(2026, 12, 8), date(2026, 12, 8))),
    ("omzet tahun ini", (date(2026, 1, 1), SAT)),
    ("omzet tgl 10-20", (date(2026, 12, 10), SAT)),                      # ujung dipotong di hari ini
    ("omzet 31/2", None),
    ("omzet besok", None),
    ("laku berapa 10-5", None),
])
def test_find_period(text, expected):
    assert find_period(text, SAT) == expected


def test_minggu_lalu_di_hari_senin():
    senin = date(2026, 12, 7)
    assert find_period("omzet minggu lalu", senin) == (date(2026, 11, 30), date(2026, 12, 6))
    assert find_period("omzet minggu ini", senin) == (senin, senin)


def test_bulan_lalu_di_januari():
    assert find_period("laba bulan lalu", date(2027, 1, 5)) == (date(2026, 12, 1), date(2026, 12, 31))
