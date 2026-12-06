"""Official Indonesian holiday calendar & 4-phase multiplicative utilities.

Driven strictly by ``dataset/referensi/kalender_libur.csv`` (SKB 3 Menteri,
Keppres, and official Ramadan/Idul Fitri dates through June 2027) so no future
sales values are ever touched (zero data leakage).
"""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

import numpy as np
import pandas as pd


ROOT_DIR = Path(__file__).resolve().parents[1]
CALENDAR_CSV = ROOT_DIR / "dataset" / "referensi" / "kalender_libur.csv"
FOUR_PHASES = ("ramadan", "jelang_lebaran", "minggu_lebaran", "pasca_lebaran")
MAX_CALENDAR_DATE = pd.Timestamp("2027-06-30")


@lru_cache(maxsize=1)
def load_reference_calendar() -> pd.DataFrame:
    """Load official reference holidays from ``dataset/referensi/kalender_libur.csv``."""
    return pd.read_csv(CALENDAR_CSV, parse_dates=["tanggal"])


def _dates_by_kind(kind: str) -> pd.DatetimeIndex:
    cal = load_reference_calendar()
    return pd.DatetimeIndex(cal.loc[cal["jenis"] == kind, "tanggal"]).sort_values()


def calendar_coverage_end() -> pd.Timestamp:
    """Return latest covered reference calendar date (2027-06-30)."""
    return MAX_CALENDAR_DATE


def build_public_calendar_flags(dates: pd.DatetimeIndex) -> pd.DataFrame:
    """Build deterministic public holiday, Ramadan, and days-to-Lebaran flags."""
    idx = pd.DatetimeIndex(dates)
    if len(idx) and idx.max() > MAX_CALENDAR_DATE:
        raise ValueError(
            f"Referensi kalender libur hanya sampai {MAX_CALENDAR_DATE.date()}; "
            f"perbarui {CALENDAR_CSV.name} untuk tanggal {idx.max().date()}."
        )

    awal_ram = _dates_by_kind("awal_ramadan")
    idul_fitri = _dates_by_kind("idul_fitri")
    if len(awal_ram) != len(idul_fitri):
        raise ValueError("Jumlah entri 'awal_ramadan' dan 'idul_fitri' harus sama.")

    ramadan = np.zeros(len(idx), dtype=bool)
    for a, b in zip(awal_ram, idul_fitri):
        ramadan |= (idx >= a) & (idx < b)

    diffs = np.stack([(idx - b).days.to_numpy() for b in idul_fitri], axis=1)
    nearest_leb = diffs[np.arange(len(idx)), np.abs(diffs).argmin(axis=1)] if len(idx) else np.array([], dtype=int)

    return pd.DataFrame(
        {
            "libur_nasional": idx.isin(_dates_by_kind("libur_nasional")),
            "cuti_bersama": idx.isin(_dates_by_kind("cuti_bersama")),
            "ramadan": ramadan,
            "hari_ke_lebaran": nearest_leb,
        },
        index=idx,
    )


def build_4phase_series(dates: pd.DatetimeIndex) -> pd.Series:
    """Assign Bang Rizu's 4 Ramadan/Lebaran calendar phases (else 'biasa')."""
    flags = build_public_calendar_flags(dates)
    k = flags["hari_ke_lebaran"]
    phases = pd.Series("biasa", index=flags.index, name="fase")
    phases[flags["ramadan"]] = "ramadan"
    phases[flags["ramadan"] & (k >= -7)] = "jelang_lebaran"
    phases[(k >= 0) & (k <= 6)] = "minggu_lebaran"
    phases[(k >= 7) & (k <= 20)] = "pasca_lebaran"
    return phases


def build_stage2_exog(dates: pd.DatetimeIndex) -> pd.DataFrame:
    """Build deterministic ``is_ramadhan`` and ``is_lebaran_window`` indicators."""
    flags = build_public_calendar_flags(dates)
    k = flags["hari_ke_lebaran"]
    return pd.DataFrame(
        {
            "is_ramadhan": flags["ramadan"].astype(float),
            "is_lebaran_window": ((k >= -3) & (k <= 4)).astype(float),
        },
        index=flags.index,
    )


def fit_4phase_factors(y_hist: pd.Series) -> dict[str, float]:
    """Compute multiplicative phase ratios strictly inside historical ``y_hist``."""
    y = y_hist.astype(float).asfreq("D")
    phases = build_4phase_series(y.index)
    biasa_vals = y[phases == "biasa"].dropna()
    biasa_mean = float(biasa_vals.mean()) if len(biasa_vals) > 0 and biasa_vals.mean() > 0 else float(y.dropna().mean())
    factors: dict[str, float] = {"biasa": 1.0}
    for name in FOUR_PHASES:
        vals = y[phases == name].dropna()
        factors[name] = float(vals.mean() / biasa_mean) if len(vals) >= 3 and biasa_mean > 0 else 1.0
    return factors


def predict_ma_kalender_4phase(
    y_hist: pd.Series,
    target_dates: pd.DatetimeIndex,
    window: int = 56,
    pakai_hari: bool = True,
) -> np.ndarray:
    """Forecast ``target_dates`` using deseasonalized MA-56 + 4-phase Hijri & weekday factors.

    Strictly causal: only reads observations present in ``y_hist``.
    """
    y = y_hist.astype(float).asfreq("D")
    fk = fit_4phase_factors(y)
    hist_phases = build_4phase_series(y.index)
    fut_phases = build_4phase_series(target_dates)

    faktor_hist = hist_phases.map(fk).astype(float).to_numpy()
    faktor_fut = fut_phases.map(fk).astype(float).to_numpy()

    if pakai_hari:
        biasa = y[hist_phases == "biasa"].dropna()
        biasa_mean = float(biasa.mean()) if len(biasa) > 0 and biasa.mean() > 0 else 1.0
        dow_ratios = (biasa.groupby(biasa.index.day_of_week).mean() / biasa_mean).reindex(range(7), fill_value=1.0)
        faktor_hist = faktor_hist * dow_ratios.reindex(y.index.day_of_week).to_numpy()
        faktor_fut = faktor_fut * dow_ratios.reindex(target_dates.day_of_week).to_numpy()

    bersih = (y / np.clip(faktor_hist, 0.05, None)).dropna()
    cutoff_dt = y.index[-1] - pd.Timedelta(days=window - 1)
    recent = bersih.loc[cutoff_dt:]
    if len(recent) < max(4, window // 4):
        recent = bersih.iloc[-window:]

    base_level = float(recent.mean()) if len(recent) > 0 else 0.0
    return np.clip(base_level * faktor_fut, 0.0, None)


def block_bootstrap_mae_diff(
    abs_err_model: np.ndarray,
    abs_err_baseline: np.ndarray,
    block_size: int = 4,
    n_boot: int = 5000,
    seed: int = 42,
) -> tuple[float, float, float]:
    """Compute mean paired MAE difference ``(model - baseline)`` and 95% block-bootstrap CI."""
    d = np.asarray(abs_err_model, dtype=float) - np.asarray(abs_err_baseline, dtype=float)
    d = d[np.isfinite(d)]
    n = len(d)
    if n == 0:
        return (float("nan"), float("nan"), float("nan"))
    mean_diff = float(np.mean(d))
    if n < 2:
        return (mean_diff, mean_diff, mean_diff)
    blk = max(1, min(int(block_size), n))
    rng = np.random.default_rng(seed)
    n_blocks = int(np.ceil(n / blk))
    starts = rng.integers(0, n - blk + 1, size=(n_boot, n_blocks))
    idx = (starts[:, :, None] + np.arange(blk)).reshape(n_boot, -1)[:, :n]
    boot_means = d[idx].mean(axis=1)
    ci_low, ci_high = np.percentile(boot_means, [2.5, 97.5])
    return (mean_diff, float(ci_low), float(ci_high))
