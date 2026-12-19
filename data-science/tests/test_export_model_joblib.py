"""File .joblib hasil ekspor harus memberi perkiraan yang sama dengan jalur produksi predict_forecast."""

from __future__ import annotations

import joblib
import pandas as pd

from scripts.export_model_joblib import build_bundle, forecast_from_bundle, load_training_series
from scripts.predict_forecast import generate_forecasts_for_date


def test_joblib_bundle_roundtrip_matches_predict_forecast(tmp_path):
    y_train = load_training_series()
    bundle = build_bundle(y_train)
    path = tmp_path / "model.joblib"
    joblib.dump(bundle, path)
    loaded = joblib.load(path)

    fc = forecast_from_bundle(loaded, steps=7)
    assert fc.index[0] == pd.Timestamp("2025-10-13")

    daily = pd.DataFrame({"date": y_train.index, "revenue": y_train.to_numpy()})
    records = generate_forecasts_for_date(daily, as_of_date="2025-10-12")
    week = next(r for r in records if r["horizon"] == "week")
    assert week["period_from"] == "2025-10-13"
    assert int(round(float(fc.sum()))) == week["revenue"]
