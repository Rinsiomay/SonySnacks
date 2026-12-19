"""File .joblib hasil ekspor harus ramping dan memberi perkiraan yang sama dengan jalur produksi."""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from scripts.export_model_joblib import build_bundle, forecast_from_bundle, load_training_series
from scripts.predict_forecast import generate_forecasts_for_date

ROOT_DIR = Path(__file__).resolve().parents[1]


def _walk(obj):
    yield obj
    if isinstance(obj, dict):
        for v in obj.values():
            yield from _walk(v)
    elif isinstance(obj, (list, tuple)):
        for v in obj:
            yield from _walk(v)


def test_joblib_bundle_is_slim_and_matches_predict_forecast(tmp_path):
    y_train = load_training_series()
    bundle = build_bundle(y_train)
    path = tmp_path / "model.joblib"
    joblib.dump(bundle, path)

    # Hanya tipe dasar dan array numpy kecil: tidak ada seri omzet, objek statsmodels, atau riwayat filter.
    for item in _walk(bundle):
        assert isinstance(item, (dict, list, tuple, str, int, float, np.ndarray)), type(item)
        if isinstance(item, np.ndarray):
            assert item.shape[-1] <= 17, item.shape
        if isinstance(item, list):
            assert len(item) <= 7
    assert path.stat().st_size < 20_000

    # Muat di proses Python baru, tanpa objek dari proses ini.
    code = (
        "import json, sys, joblib; sys.path.insert(0, sys.argv[2]);"
        "from scripts.export_model_joblib import forecast_from_bundle;"
        "fc = forecast_from_bundle(joblib.load(sys.argv[1]), steps=49);"
        "print(json.dumps([float(v) for v in fc]))"
    )
    out = subprocess.run(
        [sys.executable, "-c", code, str(path), str(ROOT_DIR)], capture_output=True, text=True, check=True
    )
    fc = pd.Series(json.loads(out.stdout), index=pd.date_range("2025-10-13", periods=49, freq="D"))
    np.testing.assert_allclose(fc.to_numpy(), forecast_from_bundle(bundle, steps=49).to_numpy(), rtol=0, atol=1e-6)

    daily = pd.DataFrame({"date": y_train.index, "revenue": y_train.to_numpy()})
    records = {r["horizon"]: r for r in generate_forecasts_for_date(daily, as_of_date="2025-10-12")}
    for horizon in ("week", "month"):
        rec = records[horizon]
        total = fc.loc[rec["period_from"]:rec["period_to"]].sum()
        assert abs(int(round(float(total))) - rec["revenue"]) <= 1, (horizon, total, rec["revenue"])
