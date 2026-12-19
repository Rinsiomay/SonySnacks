"""Ekspor dan muat model peramalan terpilih sebagai satu file ``.joblib``.

Model terpilih ``Stage2_Hybrid_SARIMAX_MA56_Kal4Fase`` = 50% SARIMAX(0,1,1)(0,1,1,7) dengan
eksogen kalender (``is_ramadhan``, ``is_lebaran_window``) + 50% MA-56 kalender 4 fase dengan faktor hari.

Skrip ini melatih model pada seluruh Blok 1 (``2023-07-31`` s.d. ``2025-10-12``, sama dengan
``training_window`` di ``hasil/models/champion_params.json``) lalu menyimpan:

- ``sarimax_result``: hasil fit statsmodels (SARIMAXResults) yang siap ``forecast``.
- ``y_train``: seri omzet harian pelatihan, dibutuhkan komponen MA-56.
- konfigurasi bobot hybrid, skala, dan metadata versi.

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

from scripts.calendar_utils import build_stage2_exog, predict_ma_kalender_4phase  # noqa: E402
from scripts.predict_forecast import DEFAULT_METHOD, SCALE, _fit_stage2_sarimax  # noqa: E402

DATASET_PATH = ROOT_DIR / "dataset" / "harian_v1.csv"
DEFAULT_OUTPUT = ROOT_DIR / "hasil" / "models" / "sony_snack_forecast_hybrid.joblib"
TRAIN_START = pd.Timestamp("2023-07-31")
TRAIN_END = pd.Timestamp("2025-10-12")
BUNDLE_FORMAT = 1


def load_training_series(path: Path = DATASET_PATH) -> pd.Series:
    """Omzet harian Blok 1 sebagai seri berfrekuensi harian (hari kosong tetap NaN)."""
    df = pd.read_csv(path, parse_dates=["tanggal"])
    y = df.set_index("tanggal")["omzet"].astype("float64")
    full_idx = pd.date_range(TRAIN_START, TRAIN_END, freq="D")
    return y.reindex(full_idx)


def build_bundle(y_train: pd.Series) -> dict[str, Any]:
    """Latih komponen SARIMAX dan kemas semua yang dibutuhkan untuk peramalan."""
    sarimax_result = _fit_stage2_sarimax(y_train, build_stage2_exog(y_train.index))
    return {
        "bundle_format": BUNDLE_FORMAT,
        "model_name": DEFAULT_METHOD,
        "scale": SCALE,
        "hybrid_weights": {"sarimax": 0.5, "ma56_kal4fase": 0.5},
        "ma_window": 56,
        "ma_pakai_hari": True,
        "training_window": {"start": TRAIN_START.strftime("%Y-%m-%d"), "end": TRAIN_END.strftime("%Y-%m-%d")},
        "y_train": y_train,
        "sarimax_result": sarimax_result,
        "sarimax_params": dict(zip(sarimax_result.param_names, map(float, sarimax_result.params))),
        "created_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "versions": {
            "python": platform.python_version(),
            "pandas": pd.__version__,
            "numpy": np.__version__,
            "statsmodels": statsmodels.__version__,
            "joblib": joblib.__version__,
        },
    }


def forecast_from_bundle(bundle: dict[str, Any], steps: int) -> pd.Series:
    """Perkiraan omzet harian ``steps`` hari setelah akhir data pelatihan."""
    y_train: pd.Series = bundle["y_train"]
    fut_idx = pd.date_range(y_train.index[-1] + pd.Timedelta(days=1), periods=steps, freq="D")
    fc_sx = bundle["sarimax_result"].forecast(steps=steps, exog=build_stage2_exog(fut_idx))
    fc_sx = np.clip(np.asarray(fc_sx, dtype=float) * bundle["scale"], 0.0, None)
    fc_ma = predict_ma_kalender_4phase(
        y_train, fut_idx, window=bundle["ma_window"], pakai_hari=bundle["ma_pakai_hari"]
    )
    w = bundle["hybrid_weights"]
    return pd.Series(w["sarimax"] * fc_sx + w["ma56_kal4fase"] * fc_ma, index=fut_idx, name="omzet_perkiraan")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT, help="Lokasi file .joblib keluaran.")
    parser.add_argument("--load", type=Path, help="Muat file .joblib yang sudah ada lalu cetak perkiraan.")
    parser.add_argument("--compress", type=int, default=0, help="Tingkat kompresi joblib 0-9 (bawaan 0).")
    args = parser.parse_args()

    if args.load:
        bundle = joblib.load(args.load)
    else:
        bundle = build_bundle(load_training_series())
        args.output.parent.mkdir(parents=True, exist_ok=True)
        joblib.dump(bundle, args.output, compress=args.compress)
        size_mb = args.output.stat().st_size / 1_000_000
        print(f"Model disimpan: {args.output} ({size_mb:.1f} MB)")
        print("Parameter SARIMAX:", {k: round(v, 6) for k, v in bundle["sarimax_params"].items()})

    fc = forecast_from_bundle(bundle, steps=30)
    print(f"Model: {bundle['model_name']} | data latih {bundle['training_window']}")
    print(f"Perkiraan 7 hari ke depan : Rp {fc.iloc[:7].sum():,.0f}")
    print(f"Perkiraan 30 hari ke depan: Rp {fc.sum():,.0f}")


if __name__ == "__main__":
    main()
