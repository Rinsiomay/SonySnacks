"""Automated privacy, v0->v1 integrity, and reference calendar tests for DS-01."""

from __future__ import annotations

import json
from pathlib import Path

import pandas as pd


ROOT_DIR = Path(__file__).resolve().parents[1]
FORBIDDEN_COLS = {"nama_toko", "toko_id", "daftar_toko", "nama_foto", "jumlah_toko"}


def test_dataset_v1_privacy_and_integrity() -> None:
    """Verify 1183 continuous rows, zero privacy/leakage cols, 25 holidays=0, 28 Blok3 NaN."""
    df = pd.read_csv(ROOT_DIR / "dataset" / "harian_v1.csv", parse_dates=["tanggal"])
    assert len(df) == 1183
    assert df["tanggal"].is_monotonic_increasing and not df["tanggal"].duplicated().any()
    assert not FORBIDDEN_COLS.intersection(set(df.columns))

    holidays = df[df["is_libur"] == 1]
    assert len(holidays) == 25
    assert (holidays["omzet"] == 0.0).all()

    blok3_missing_photos = df[(df["blok"] == "blok_3") & (df["status_omzet"] == "foto_tidak_tersedia")]
    assert len(blok3_missing_photos) == 28
    assert blok3_missing_photos["omzet"].isna().all()


def test_audit_summary_strict_json() -> None:
    """Verify audit_summary_v1.json parses under strict RFC 8259 JSON without NaN/Inf."""
    def _reject_const(tok: str) -> None:
        raise ValueError(f"Illegal non-RFC-8259 constant: {tok}")

    raw = (ROOT_DIR / "dataset" / "audit_summary_v1.json").read_text(encoding="utf-8")
    obj = json.loads(raw, parse_constant=_reject_const)
    assert obj["v1_summary"]["harian_rows"] == 1183
    assert obj["revenue_definition"]["prisma_enum"] == "setelah_diskon"
    assert "biasanya" in obj["revenue_definition"]["statement"].lower()

    dd_txt = (ROOT_DIR / "dataset" / "DATA_DICTIONARY.md").read_text(encoding="utf-8")
    assert "biasanya setelah diskon" in dd_txt.lower()


def test_reference_calendar_csv() -> None:
    """Verify SKB 3 Menteri kalender_libur.csv contains matched awal_ramadan and idul_fitri dates."""
    cal = pd.read_csv(ROOT_DIR / "dataset" / "referensi" / "kalender_libur.csv", parse_dates=["tanggal"])
    assert len(cal) >= 100
    n_ram = int((cal["jenis"] == "awal_ramadan").sum())
    n_eid = int((cal["jenis"] == "idul_fitri").sum())
    assert n_ram >= 4 and n_ram == n_eid
