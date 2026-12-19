"""Ekspor dan muat model peramalan terpilih sebagai satu file ``.joblib`` yang ramping.

Model terpilih ``Stage2_Hybrid_SARIMAX_MA56_Kal4Fase`` = 50% SARIMAX(0,1,1)(0,1,1,7) dengan
eksogen kalender (``is_ramadhan``, ``is_lebaran_window``) + 50% MA-56 kalender 4 fase dengan faktor hari.

Skrip ini melatih model pada seluruh Blok 1 (``2023-07-31`` s.d. ``2025-10-12``, sama dengan
``training_window`` di ``hasil/models/champion_params.json``) lalu hanya menyimpan angka yang dibutuhkan
untuk meramal, sebagai array numpy dan angka biasa (tanpa objek statsmodels):

- SARIMAX dalam bentuk ruang keadaan: matriks ``design`` (1x17) dan ``transition`` (17x17), koefisien
  eksogen, dan vektor keadaan terakhir (17 angka). Vektor keadaan ARIMA dengan pembedaan 1 dan pembedaan
  musiman 7 memuat omzet hari terakhir dan selisih beberapa hari sebelumnya; tanpa itu model tidak bisa
  meramal.
- MA-56: satu level dasar (rata-rata 56 hari terakhir setelah dibersihkan dari faktor), lima faktor fase
  Ramadan/Lebaran, dan tujuh faktor hari.

Seri omzet harian pelatihan, data di dalam model statsmodels, dan riwayat filter Kalman tidak disimpan.
File keluaran (``hasil/models/sony_snack_forecast_hybrid.joblib``) tidak di-commit; unggahannya ada di
Google Drive (tautan di README root). Pemakaian:

    python scripts/export_model_joblib.py                       # latih dan simpan
    python scripts/export_model_joblib.py --load <file.joblib>  # muat lalu cetak perkiraan 7 dan 30 hari
"""

from __future__ import annotations

import argparse
import platform
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
import statsmodels

ROOT_DIR = Path(__file__).resolve().parents[1]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from scripts.calendar_utils import (  # noqa: E402
    build_4phase_series,
    build_stage2_exog,
    fit_4phase_factors,
)
from scripts.predict_forecast import DEFAULT_METHOD, SCALE, _fit_stage2_sarimax  # noqa: E402

DATASET_PATH = ROOT_DIR / "dataset" / "harian_v1.csv"
DEFAULT_OUTPUT = ROOT_DIR / "hasil" / "models" / "sony_snack_forecast_hybrid.joblib"
TRAIN_START = pd.Timestamp("2023-07-31")
TRAIN_END = pd.Timestamp("2025-10-12")
EXOG_COLUMNS = ["is_ramadhan", "is_lebaran_window"]
MA_WINDOW = 56
BUNDLE_FORMAT = 2


def load_training_series(path: Path = DATASET_PATH) -> pd.Series:
    """Omzet harian Blok 1 sebagai seri berfrekuensi harian (hari kosong tetap NaN)."""
    df = pd.read_csv(path, parse_dates=["tanggal"])
    y = df.set_index("tanggal")["omzet"].astype("float64")
    full_idx = pd.date_range(TRAIN_START, TRAIN_END, freq="D")
    return y.reindex(full_idx)


def _sarimax_state_space(y_train: pd.Series) -> dict[str, Any]:
    """Latih SARIMAX lalu ambil matriks ruang keadaan dan keadaan terakhir saja."""
    res = _fit_stage2_sarimax(y_train, build_stage2_exog(y_train.index))
    ssm = res.model.ssm
    if np.ndim(ssm["design"]) != 2 or np.ndim(ssm["transition"]) != 2 or np.any(ssm["state_intercept"]):
        raise RuntimeError("Bentuk ruang keadaan SARIMAX tidak sesuai anggapan ekspor (matriks harus tetap).")
    return {
        "design": np.array(ssm["design"], dtype=float),
        "transition": np.array(ssm["transition"], dtype=float),
        "exog_columns": list(EXOG_COLUMNS),
        "exog_coef": np.array([float(res.params[c]) for c in EXOG_COLUMNS]),
        "next_state": np.array(res.predicted_state[:, -1], dtype=float),
        "params": {k: float(v) for k, v in zip(res.param_names, res.params)},
        "scale": SCALE,
    }


def _ma56_components(y_train: pd.Series, window: int = MA_WINDOW) -> dict[str, Any]:
    """Komponen MA-56 kalender 4 fase + hari, sama dengan ``predict_ma_kalender_4phase``."""
    y = y_train.astype(float).asfreq("D")
    fk = fit_4phase_factors(y)
    hist_phases = build_4phase_series(y.index)
    biasa = y[hist_phases == "biasa"].dropna()
    biasa_mean = float(biasa.mean()) if len(biasa) > 0 and biasa.mean() > 0 else 1.0
    dow = (biasa.groupby(biasa.index.day_of_week).mean() / biasa_mean).reindex(range(7), fill_value=1.0)

    faktor_hist = hist_phases.map(fk).astype(float).to_numpy() * dow.reindex(y.index.day_of_week).to_numpy()
    bersih = (y / np.clip(faktor_hist, 0.05, None)).dropna()
    recent = bersih.loc[y.index[-1] - pd.Timedelta(days=window - 1):]
    if len(recent) < max(4, window // 4):
        recent = bersih.iloc[-window:]
    return {
        "window": window,
        "base_level": float(recent.mean()) if len(recent) > 0 else 0.0,
        "phase_factors": {k: float(v) for k, v in fk.items()},
        "dow_factors": [float(v) for v in dow.to_numpy()],
    }


def build_bundle(y_train: pd.Series) -> dict[str, Any]:
    """Latih model dan kemas hanya angka yang dibutuhkan untuk peramalan."""
    return {
        "bundle_format": BUNDLE_FORMAT,
        "model_name": DEFAULT_METHOD,
        "hybrid_weights": {"sarimax": 0.5, "ma56_kal4fase": 0.5},
        "training_window": {"start": TRAIN_START.strftime("%Y-%m-%d"), "end": TRAIN_END.strftime("%Y-%m-%d")},
        "forecast_start": (TRAIN_END + pd.Timedelta(days=1)).strftime("%Y-%m-%d"),
        "sarimax": _sarimax_state_space(y_train),
        "ma56": _ma56_components(y_train),
        "created_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "versions": {
            "python": platform.python_version(),
            "numpy": np.__version__,
            "pandas": pd.__version__,
            "statsmodels": statsmodels.__version__,
            "joblib": joblib.__version__,
        },
    }


def forecast_from_bundle(bundle: dict[str, Any], steps: int) -> pd.Series:
    """Perkiraan omzet harian ``steps`` hari mulai ``bundle['forecast_start']`` (13 Oktober 2025)."""
    fut_idx = pd.date_range(bundle["forecast_start"], periods=steps, freq="D")

    sx = bundle["sarimax"]
    exog = build_stage2_exog(fut_idx)[sx["exog_columns"]].to_numpy()
    state = np.asarray(sx["next_state"], dtype=float)
    fc_sx = np.empty(steps)
    for t in range(steps):
        fc_sx[t] = float((sx["design"] @ state)[0]) + float(exog[t] @ sx["exog_coef"])
        state = sx["transition"] @ state
    fc_sx = np.clip(fc_sx * sx["scale"], 0.0, None)

    ma = bundle["ma56"]
    phase = build_4phase_series(fut_idx).map(ma["phase_factors"]).astype(float).to_numpy()
    dow = np.asarray(ma["dow_factors"], dtype=float)[fut_idx.day_of_week]
    fc_ma = np.clip(ma["base_level"] * phase * dow, 0.0, None)

    w = bundle["hybrid_weights"]
    return pd.Series(w["sarimax"] * fc_sx + w["ma56_kal4fase"] * fc_ma, index=fut_idx, name="omzet_perkiraan")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT, help="Lokasi file .joblib keluaran.")
    parser.add_argument("--load", type=Path, help="Muat file .joblib yang sudah ada lalu cetak perkiraan.")
    args = parser.parse_args()

    if args.load:
        bundle = joblib.load(args.load)
    else:
        bundle = build_bundle(load_training_series())
        args.output.parent.mkdir(parents=True, exist_ok=True)
        joblib.dump(bundle, args.output)
        print(f"Model disimpan: {args.output} ({args.output.stat().st_size / 1000:.1f} KB)")
        print("Parameter SARIMAX:", {k: round(v, 6) for k, v in bundle["sarimax"]["params"].items()})

    fc = forecast_from_bundle(bundle, steps=30)
    print(f"Model: {bundle['model_name']} | data latih {bundle['training_window']}")
    print(f"Perkiraan 7 hari ke depan : Rp {fc.iloc[:7].sum():,.0f}")
    print(f"Perkiraan 30 hari ke depan: Rp {fc.sum():,.0f}")


if __name__ == "__main__":
    main()
