"""Prepare privacy-safe, missing-aware v1 datasets for Sony Snack (Tim A26-CS134).

Reads the read-only raw v0 CSV files in ``Konteks/dataset/``, audits integrity
and anomalies (including ``transaksi.csv`` cross-checks without exporting any
per-store identifiers), applies explicit v0 -> v1 cleaning rules (separating
``0`` for official holidays from ``NaN`` for missing records), and writes
clean CSV deliverables plus an audit summary JSON into ``dataset/``.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd


ROOT_DIR = Path(__file__).resolve().parents[1]
RAW_DIR = ROOT_DIR / "Konteks" / "dataset"
OUT_DIR = ROOT_DIR / "dataset"

BLOK_1_START = pd.Timestamp("2023-07-31")
BLOK_1_END = pd.Timestamp("2025-10-12")
BLOK_2_START = pd.Timestamp("2025-10-13")
BLOK_2_END = pd.Timestamp("2026-05-24")
BLOK_3_START = pd.Timestamp("2026-05-25")
BLOK_3_END = pd.Timestamp("2026-10-25")

HOLIDAY_STATUSES = {"nol_tercatat", "libur_tanpa_angka"}
MISSING_NON_HOLIDAY_STATUSES = {
    "kosong_di_buku",
    "tidak_lengkap",
    "foto_tidak_tersedia",
    "tanpa_catatan",
}
FORBIDDEN_COLUMNS = {
    "nama_toko",
    "toko_id",
    "daftar_toko",
    "nama_foto",
    "jumlah_toko",
}


def assign_blok(dates: pd.Series) -> pd.Series:
    """Assign each calendar date to ``blok_1``, ``blok_2``, or ``blok_3``."""
    conditions = [
        (dates >= BLOK_1_START) & (dates <= BLOK_1_END),
        (dates >= BLOK_2_START) & (dates <= BLOK_2_END),
        (dates >= BLOK_3_START) & (dates <= BLOK_3_END),
    ]
    choices = ["blok_1", "blok_2", "blok_3"]
    blok = pd.Series(np.select(conditions, choices, default="out_of_range"), index=dates.index)
    if (blok == "out_of_range").any():
        raise ValueError("Found dates outside expected 3-block range (2023-07-31..2026-10-25).")
    return blok


def load_raw_v0(raw_dir: Path = RAW_DIR) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Load raw v0 ``harian.csv`` and ``transaksi.csv`` in read-only mode."""
    harian_path = raw_dir / "harian.csv"
    transaksi_path = raw_dir / "transaksi.csv"
    if not harian_path.exists() or not transaksi_path.exists():
        raise FileNotFoundError(
            f"Data mentah privat (harian.csv / transaksi.csv) tidak ditemukan di '{raw_dir}'. "
            "File mentah sengaja disimpan lokal (tidak di-commit ke GitHub sesuai data-science/AGENTS.md "
            "& Use Case Bagian L); dataset bersih v1 siap pakai sudah tersedia di folder dataset/. "
            "Jika ingin menjalankan ulang pembersihan dari sumber mentah lokal, kirimkan --raw-dir <path>."
        )
    harian_raw = pd.read_csv(harian_path, parse_dates=["tanggal"])
    transaksi_raw = pd.read_csv(transaksi_path, parse_dates=["tanggal"])
    return harian_raw, transaksi_raw


def audit_raw_v0(harian_raw: pd.DataFrame, transaksi_raw: pd.DataFrame) -> dict[str, Any]:
    """Run integrity, privacy, and cross-table audits on raw v0 datasets."""
    expected_dates = pd.date_range(BLOK_1_START, BLOK_3_END, freq="D")
    if len(harian_raw) != len(expected_dates):
        raise AssertionError(f"Expected {len(expected_dates)} daily rows, got {len(harian_raw)}")
    if not harian_raw["tanggal"].is_monotonic_increasing or harian_raw["tanggal"].duplicated().any():
        raise AssertionError("harian.csv dates must be strictly increasing without duplicates.")
    if not (harian_raw["tanggal"].reset_index(drop=True) == pd.Series(expected_dates)).all():
        raise AssertionError("harian.csv dates have gaps compared to continuous calendar.")

    if (harian_raw["omzet"].dropna() < 0).any() or (harian_raw["laba"].dropna() < 0).any():
        raise AssertionError("Negative omzet or laba found in raw harian.csv.")

    # Cross-audit transaksi.csv without exporting any store IDs
    out_of_order_mask = transaksi_raw["tanggal"].diff().dt.days < 0
    out_of_order_rows = transaksi_raw.loc[out_of_order_mask, ["tanggal", "urutan", "omzet", "laba"]]
    out_of_order_info = [
        {
            "row_index": int(idx),
            "tanggal": row["tanggal"].strftime("%Y-%m-%d"),
            "urutan": int(row["urutan"]),
            "omzet": float(row["omzet"]),
            "laba_is_na": bool(pd.isna(row["laba"])),
        }
        for idx, row in out_of_order_rows.iterrows()
    ]

    tx_daily = (
        transaksi_raw.groupby("tanggal", as_index=False)
        .agg(tx_omzet=("omzet", "sum"), tx_laba=("laba", lambda s: s.sum(min_count=1)), n_tx=("urutan", "count"))
    )
    merged = harian_raw.merge(tx_daily, on="tanggal", how="left")
    tercatat_mask = merged["status_omzet"] == "tercatat"
    omzet_mismatches = int((merged.loc[tercatat_mask, "omzet"] != merged.loc[tercatat_mask, "tx_omzet"]).sum())

    # Special audit for 2023-10-31
    oct31 = merged.loc[merged["tanggal"] == pd.Timestamp("2023-10-31")].iloc[0]

    harian_tmp = harian_raw.copy()
    harian_tmp["blok"] = assign_blok(harian_tmp["tanggal"])
    blok_v0_counts = {}
    for blok_name, grp in harian_tmp.groupby("blok"):
        blok_v0_counts[blok_name] = {
            "total_hari": int(len(grp)),
            "omzet_known_v0": int(grp["omzet"].notna().sum()),
            "laba_known_v0": int(grp["laba"].notna().sum()),
            "status_omzet": {k: int(v) for k, v in grp["status_omzet"].value_counts().to_dict().items()},
            "status_laba": {k: int(v) for k, v in grp["status_laba"].value_counts().to_dict().items()},
        }

    jumlah_toko_stats = {
        "count": int(harian_raw["jumlah_toko"].notna().sum()),
        "min": float(harian_raw["jumlah_toko"].min()),
        "median": float(harian_raw["jumlah_toko"].median()),
        "mean": round(float(harian_raw["jumlah_toko"].mean()), 2),
        "max": float(harian_raw["jumlah_toko"].max()),
        "note": "Excluded from processed CSVs because it is a post-hoc leakage feature.",
    }

    return {
        "periode": {
            "start": BLOK_1_START.strftime("%Y-%m-%d"),
            "end": BLOK_3_END.strftime("%Y-%m-%d"),
            "total_hari": int(len(harian_raw)),
        },
        "v0_integrity": {
            "omzet_mismatches_vs_transaksi_tercatat": omzet_mismatches,
            "transaksi_total_rows": int(len(transaksi_raw)),
            "transaksi_unique_toko_count": int(transaksi_raw["toko_id"].nunique()),
            "transaksi_out_of_order_rows": out_of_order_info,
            "oct31_2023_cross_check": {
                "harian_omzet": float(oct31["omzet"]),
                "transaksi_sum_omzet": float(oct31["tx_omzet"]),
                "harian_laba": float(oct31["laba"]),
                "sumber_laba_harian": str(oct31["sumber_laba"]),
                "transaksi_sum_laba_partial": float(oct31["tx_laba"]),
                "note": "Row index 3248 (2023-10-31, urutan 7) has omzet=1251000 and laba=NaN; harian.laba follows photo total (1259500).",
            },
        },
        "v0_blok_breakdown": blok_v0_counts,
        "jumlah_toko_audit": jumlah_toko_stats,
    }


def build_harian_v1(harian_raw: pd.DataFrame) -> pd.DataFrame:
    """Transform raw v0 daily data into privacy-safe, missing-aware v1 daily table."""
    df = harian_raw.copy()
    df["blok"] = assign_blok(df["tanggal"])

    df["omzet_raw"] = df["omzet"].astype("float64")
    df["laba_raw"] = df["laba"].astype("float64")

    # v1 rule: 17 official holidays labeled 'libur_tanpa_angka' become 0.0 (closed/no operation)
    holiday_no_num = df["status_omzet"] == "libur_tanpa_angka"
    df["omzet"] = df["omzet_raw"].where(~holiday_no_num, 0.0)
    df["laba"] = df["laba_raw"].where(~holiday_no_num, 0.0)

    df["is_libur"] = df["status_omzet"].isin(HOLIDAY_STATUSES).astype("int64")
    df["is_missing_non_libur"] = df["status_omzet"].isin(MISSING_NON_HOLIDAY_STATUSES).astype("int64")

    cols = [
        "tanggal",
        "hari",
        "blok",
        "omzet",
        "laba",
        "omzet_raw",
        "laba_raw",
        "status_omzet",
        "status_laba",
        "is_libur",
        "is_missing_non_libur",
        "omzet_parsial",
        "laba_parsial",
        "sumber_omzet",
        "sumber_laba",
        "catatan",
    ]
    out = df[cols].copy()
    out["tanggal"] = out["tanggal"].dt.strftime("%Y-%m-%d")
    return out


def _period_blok_label(blok_series: pd.Series) -> str:
    """Summarize block membership for a weekly or monthly period."""
    unique_bloks = list(dict.fromkeys(blok_series.tolist()))
    if len(unique_bloks) == 1:
        return unique_bloks[0]
    return "/".join(unique_bloks)


def build_agregat_mingguan(harian_v1: pd.DataFrame) -> pd.DataFrame:
    """Build Monday-to-Sunday weekly aggregates from ``harian_v1``."""
    df = harian_v1.copy()
    df["tanggal_dt"] = pd.to_datetime(df["tanggal"])
    df["minggu_mulai_dt"] = df["tanggal_dt"] - pd.to_timedelta(df["tanggal_dt"].dt.day_of_week, unit="D")

    rows: list[dict[str, Any]] = []
    for week_start, grp in df.groupby("minggu_mulai_dt", sort=True):
        hari_kal = 7
        n_omzet = int(grp["omzet"].notna().sum())
        n_laba = int(grp["laba"].notna().sum())
        omzet_obs = float(grp["omzet"].sum()) if n_omzet > 0 else np.nan
        laba_obs = float(grp["laba"].sum()) if n_laba > 0 else np.nan
        rows.append(
            {
                "minggu_mulai": week_start.strftime("%Y-%m-%d"),
                "blok": _period_blok_label(grp["blok"]),
                "hari_kalender": hari_kal,
                "hari_omzet_diketahui": n_omzet,
                "hari_laba_diketahui": n_laba,
                "kelengkapan_omzet_pct": round(n_omzet / hari_kal * 100.0, 2),
                "omzet": omzet_obs if n_omzet == hari_kal else np.nan,
                "laba": laba_obs if n_laba == hari_kal else np.nan,
                "omzet_teramati": omzet_obs,
                "laba_teramati": laba_obs,
            }
        )
    return pd.DataFrame(rows)


def build_agregat_bulanan(harian_v1: pd.DataFrame) -> pd.DataFrame:
    """Build calendar-month aggregates from ``harian_v1``."""
    df = harian_v1.copy()
    df["tanggal_dt"] = pd.to_datetime(df["tanggal"])
    df["ym"] = df["tanggal_dt"].dt.to_period("M")

    rows: list[dict[str, Any]] = []
    for ym, grp in df.groupby("ym", sort=True):
        hari_kal = int(ym.days_in_month)
        n_omzet = int(grp["omzet"].notna().sum())
        n_laba = int(grp["laba"].notna().sum())
        omzet_obs = float(grp["omzet"].sum()) if n_omzet > 0 else np.nan
        laba_obs = float(grp["laba"].sum()) if n_laba > 0 else np.nan
        rows.append(
            {
                "bulan_mulai": ym.start_time.strftime("%Y-%m-%d"),
                "blok": _period_blok_label(grp["blok"]),
                "hari_kalender": hari_kal,
                "hari_omzet_diketahui": n_omzet,
                "hari_laba_diketahui": n_laba,
                "kelengkapan_omzet_pct": round(n_omzet / hari_kal * 100.0, 2),
                "omzet": omzet_obs if n_omzet == hari_kal else np.nan,
                "laba": laba_obs if n_laba == hari_kal else np.nan,
                "omzet_teramati": omzet_obs,
                "laba_teramati": laba_obs,
            }
        )
    return pd.DataFrame(rows)


def validate_outputs(
    harian_v1: pd.DataFrame,
    omzet_uni: pd.DataFrame,
    laba_uni: pd.DataFrame,
    mingguan_v1: pd.DataFrame,
    bulanan_v1: pd.DataFrame,
) -> dict[str, Any]:
    """Enforce mandatory data integrity, 0 vs NaN, and privacy assertions."""
    for name, df in [
        ("harian_v1", harian_v1),
        ("omzet_harian_univariat_v1", omzet_uni),
        ("laba_harian_univariat_v1", laba_uni),
        ("mingguan_v1", mingguan_v1),
        ("bulanan_v1", bulanan_v1),
    ]:
        bad_cols = FORBIDDEN_COLUMNS.intersection(set(df.columns))
        if bad_cols:
            raise AssertionError(f"Privacy/leakage columns {bad_cols} found in {name}")

    dates = pd.to_datetime(harian_v1["tanggal"])
    if len(harian_v1) != 1183:
        raise AssertionError(f"Expected 1183 rows in harian_v1, got {len(harian_v1)}")
    if not dates.is_monotonic_increasing or dates.duplicated().any():
        raise AssertionError("Dates in harian_v1 are not strictly monotonic without duplicates.")
    if (dates.diff().dropna().dt.days != 1).any():
        raise AssertionError("Calendar gap detected in harian_v1.")

    if (harian_v1["omzet"].dropna() < 0).any() or (harian_v1["laba"].dropna() < 0).any():
        raise AssertionError("Negative value found in v1 omzet or laba.")

    n_zero_v1 = int((harian_v1["omzet"] == 0).sum())
    n_zero_raw = int((harian_v1["omzet_raw"] == 0).sum())
    if n_zero_v1 != 25:
        raise AssertionError(f"Expected 25 zeros in omzet v1 (8 + 17), got {n_zero_v1}")
    if n_zero_raw != 8:
        raise AssertionError(f"Expected 8 zeros in omzet_raw, got {n_zero_raw}")

    b1 = harian_v1[harian_v1["blok"] == "blok_1"]
    b2 = harian_v1[harian_v1["blok"] == "blok_2"]
    b3 = harian_v1[harian_v1["blok"] == "blok_3"]
    if len(b1) != 805 or int(b1["omzet"].notna().sum()) != 795 or int(b1["omzet"].isna().sum()) != 10:
        raise AssertionError("Blok 1 counts mismatch (expected 805 rows, 795 known, 10 NaN).")
    if len(b2) != 224 or int(b2["omzet"].notna().sum()) != 0 or int(b2["laba"].notna().sum()) != 0:
        raise AssertionError("Blok 2 must have 224 rows and 0 known values.")
    if len(b3) != 154 or int(b3["omzet"].notna().sum()) != 62 or int(b3["laba"].notna().sum()) != 34:
        raise AssertionError("Blok 3 counts mismatch (expected 154 rows, 62 omzet known, 34 laba known).")

    if not omzet_uni["tanggal"].equals(harian_v1["tanggal"]) or not omzet_uni["omzet"].equals(harian_v1["omzet"]):
        raise AssertionError("omzet_harian_univariat_v1 does not match harian_v1.")
    if not laba_uni["tanggal"].equals(harian_v1["tanggal"]) or not laba_uni["laba"].equals(harian_v1["laba"]):
        raise AssertionError("laba_harian_univariat_v1 does not match harian_v1.")

    if len(mingguan_v1) != 169:
        raise AssertionError(f"Expected 169 weekly rows, got {len(mingguan_v1)}")
    w_b1_full = int(mingguan_v1.loc[mingguan_v1["blok"] == "blok_1", "omzet"].notna().sum())
    w_tot_full = int(mingguan_v1["omzet"].notna().sum())
    if w_b1_full != 105 or w_tot_full != 107:
        raise AssertionError(f"Expected 105 Blok 1 full weeks and 107 total, got {w_b1_full} and {w_tot_full}")

    if len(bulanan_v1) != 40:
        raise AssertionError(f"Expected 40 monthly rows, got {len(bulanan_v1)}")
    m_b1_full = int(bulanan_v1.loc[bulanan_v1["blok"] == "blok_1", "omzet"].notna().sum())
    m_tot_full = int(bulanan_v1["omzet"].notna().sum())
    if m_b1_full != 18 or m_tot_full != 18:
        raise AssertionError(f"Expected 18 Blok 1 full months and 18 total, got {m_b1_full} and {m_tot_full}")

    return {
        "harian_rows": int(len(harian_v1)),
        "omzet_known_v1": int(harian_v1["omzet"].notna().sum()),
        "laba_known_v1": int(harian_v1["laba"].notna().sum()),
        "omzet_zeros_v1": n_zero_v1,
        "omzet_zeros_raw": n_zero_raw,
        "blok_1_omzet_known_v1": int(b1["omzet"].notna().sum()),
        "blok_1_missing_kosong_di_buku": int(b1["omzet"].isna().sum()),
        "blok_2_omzet_known_v1": int(b2["omzet"].notna().sum()),
        "blok_3_omzet_known_v1": int(b3["omzet"].notna().sum()),
        "blok_3_laba_known_v1": int(b3["laba"].notna().sum()),
        "mingguan_rows": int(len(mingguan_v1)),
        "mingguan_full_blok_1": w_b1_full,
        "mingguan_full_total": w_tot_full,
        "bulanan_rows": int(len(bulanan_v1)),
        "bulanan_full_blok_1": m_b1_full,
        "bulanan_full_total": m_tot_full,
    }


def parse_args() -> argparse.Namespace:
    """Parse optional raw input and clean output directory paths."""
    parser = argparse.ArgumentParser(description="Build privacy-safe, missing-aware v1 datasets.")
    parser.add_argument("--raw-dir", type=Path, default=RAW_DIR, help="Path to local private raw v0 CSV directory.")
    parser.add_argument("--out-dir", type=Path, default=OUT_DIR, help="Output directory for clean v1 datasets.")
    return parser.parse_args()


def main() -> None:
    """Execute end-to-end v0 -> v1 dataset preparation and verification."""
    args = parse_args()
    out_dir: Path = args.out_dir
    out_dir.mkdir(parents=True, exist_ok=True)
    harian_raw, transaksi_raw = load_raw_v0(args.raw_dir)
    audit_info = audit_raw_v0(harian_raw, transaksi_raw)

    harian_v1 = build_harian_v1(harian_raw)
    omzet_uni = harian_v1[["tanggal", "omzet"]].copy()
    laba_uni = harian_v1[["tanggal", "laba"]].copy()
    mingguan_v1 = build_agregat_mingguan(harian_v1)
    bulanan_v1 = build_agregat_bulanan(harian_v1)

    v1_summary = validate_outputs(harian_v1, omzet_uni, laba_uni, mingguan_v1, bulanan_v1)
    audit_info["v1_summary"] = v1_summary
    audit_info["revenue_definition"] = {
        "source": "sony_buku_v1",
        "prisma_enum": "setelah_diskon",
        "confirmed_date": "2026-12-04",
        "statement": (
            "Nilai omzet dan laba adalah nilai sebagaimana dicatat Sony di buku/foto catatan, "
            "biasanya setelah diskon (konfirmasi langsung Sony pada 4 Desember 2026). "
            "Kata 'biasanya' dipertahankan apa adanya sesuai penyampaian Sony untuk kehati-hatian "
            "saat membandingkan seri historis dengan pendapatan operasional bersih di dashboard."
        ),
    }

    harian_v1.to_csv(out_dir / "harian_v1.csv", index=False)
    omzet_uni.to_csv(out_dir / "omzet_harian_univariat_v1.csv", index=False)
    laba_uni.to_csv(out_dir / "laba_harian_univariat_v1.csv", index=False)
    mingguan_v1.to_csv(out_dir / "mingguan_v1.csv", index=False)
    bulanan_v1.to_csv(out_dir / "bulanan_v1.csv", index=False)

    with open(out_dir / "audit_summary_v1.json", "w", encoding="utf-8") as f:
        json.dump(audit_info, f, indent=2, ensure_ascii=False, allow_nan=False)

    print("Dataset v1 berhasil dibuat dan seluruh assertion validasi lolos:")
    for k, v in v1_summary.items():
        print(f"  - {k}: {v}")


if __name__ == "__main__":
    main()
