"""Automated anti-leakage, data-integrity, and Prisma contract tests for Sony Snack DS."""

from __future__ import annotations

import json
import re
from pathlib import Path

import numpy as np
import pandas as pd

from scripts.calendar_utils import (
    build_4phase_series,
    build_public_calendar_flags,
    load_reference_calendar,
)
from scripts.generate_handoff_exports import FORBIDDEN_KEYS, validate_historical_export
from scripts.predict_forecast import (
    BASELINE_METHOD,
    build_interval_and_guidance,
    generate_forecasts_for_date,
    validate_forecast_records,
)
from scripts.run_experiments import compute_daily_ma56_cal4_series


ROOT_DIR = Path(__file__).resolve().parents[1]


def _load_harian_v1() -> pd.DataFrame:
    return pd.read_csv("dataset/harian_v1.csv", parse_dates=["tanggal"])


def test_no_future_data_leakage_hybrid() -> None:
    """Mutating future values on/after cutoff + 1 day must not change forecast as of cutoff."""
    df_orig = _load_harian_v1()
    df_mut = df_orig.copy()
    future_mask = df_mut["tanggal"] >= pd.Timestamp("2025-03-03")
    df_mut.loc[future_mask, "omzet"] = 987_654_321.0

    fc_orig = generate_forecasts_for_date(df_orig, as_of_date="2025-03-02", model_choice="hybrid")
    fc_mut = generate_forecasts_for_date(df_mut, as_of_date="2025-03-02", model_choice="hybrid")

    for r1, r2 in zip(fc_orig, fc_mut):
        assert r1["status"] == r2["status"] == "available"
        assert r1["horizon"] == r2["horizon"]
        assert r1["period_from"] == r2["period_from"]
        assert r1["period_to"] == r2["period_to"]
        assert isinstance(r1["revenue"], int) and r1["revenue"] >= 0
        np.testing.assert_allclose(r1["revenue"], r2["revenue"], rtol=1e-6)


def test_no_future_data_leakage_ma_kalender() -> None:
    """Mutating future values on/after 2025-03-03 in unsliced series must not leak into earlier predictions."""
    df_orig = _load_harian_v1().set_index("tanggal")
    df_mut = df_orig.copy()
    df_mut.loc[df_mut.index >= pd.Timestamp("2025-03-03"), "omzet"] = 987_654_321.0

    target_idx = pd.date_range("2025-02-25", "2025-03-03", freq="D")
    pred_a = compute_daily_ma56_cal4_series(df_orig["omzet"], target_idx)
    pred_b = compute_daily_ma56_cal4_series(df_mut["omzet"], target_idx)
    assert np.isfinite(pred_a.to_numpy()).all() and (pred_a.to_numpy() >= 0).all()
    np.testing.assert_allclose(pred_a.to_numpy(), pred_b.to_numpy(), rtol=1e-9)


def test_dataset_v1_privacy_and_integrity() -> None:
    """Verify 1183 continuous rows, zero privacy/leakage cols, 25 holidays=0, 28 Blok3 NaN."""
    df = _load_harian_v1()
    assert len(df) == 1183
    assert df["tanggal"].is_monotonic_increasing and not df["tanggal"].duplicated().any()
    assert not FORBIDDEN_KEYS.intersection(set(df.columns))

    holidays = df[df["is_libur"] == 1]
    assert len(holidays) == 25
    assert (holidays["omzet"] == 0.0).all()

    blok3_missing_photos = df[(df["blok"] == "blok_3") & (df["status_omzet"] == "foto_tidak_tersedia")]
    assert len(blok3_missing_photos) == 28
    assert blok3_missing_photos["omzet"].isna().all()


def test_prisma_handoff_and_insufficient_data_gate() -> None:
    """Verify Prisma export constraints and >=14/28-day insufficient_data fallback."""
    hist_csv = pd.read_csv("hasil/handoff/historical_daily_revenue.csv")
    validate_historical_export(hist_csv)
    assert len(hist_csv) == 857
    assert (hist_csv["revenue_definition"] == "setelah_diskon").all()

    df_v1 = _load_harian_v1()
    fc_active = generate_forecasts_for_date(df_v1, as_of_date="2025-10-12", model_choice="hybrid")
    validate_forecast_records(fc_active)
    assert all(r["status"] == "available" and isinstance(r["revenue"], int) for r in fc_active)

    for dt_low in ("2026-10-25", "2026-12-04"):
        fc_low = generate_forecasts_for_date(df_v1, as_of_date=dt_low, model_choice="hybrid")
        validate_forecast_records(fc_low)
        assert all(r["status"] == "insufficient_data" and r["revenue"] is None for r in fc_low)


def test_calendar_reference_and_4phase() -> None:
    """Verify reference calendar CSV loads and produces all 4 phases around Lebaran 2025."""
    cal = load_reference_calendar()
    assert len(cal) >= 100
    idx = pd.date_range("2025-02-25", "2025-04-25", freq="D")
    flags = build_public_calendar_flags(idx)
    assert flags["ramadan"].any()
    phases = set(build_4phase_series(idx).unique())
    assert {"biasa", "ramadan", "jelang_lebaran", "minggu_lebaran", "pasca_lebaran"}.issubset(phases)


def test_strict_json_and_forecast_edge_cases() -> None:
    """Verify strict RFC 8259 JSON, 2027 boundary handling, sarimax vs hybrid intervals, and baseline fallback."""
    def _reject_const(tok: str) -> None:
        raise ValueError(f"Illegal non-RFC-8259 JSON constant: {tok}")

    for sub in ("dataset", "hasil/models", "hasil/handoff"):
        for p in sorted((ROOT_DIR / sub).glob("*.json")):
            json.loads(p.read_text(encoding="utf-8"), parse_constant=_reject_const)

    df_v1 = _load_harian_v1()
    # 1. as_of beyond May 2027 with insufficient recent data must not crash in guidance
    fc_2027 = generate_forecasts_for_date(df_v1, as_of_date="2027-06-15", model_choice="hybrid")
    assert all(r["status"] == "insufficient_data" for r in fc_2027)
    iv_2027, guide_2027 = build_interval_and_guidance(fc_2027, df_v1, as_of_date="2027-06-15")
    assert all(row["omzet_tengah"] is None for row in iv_2027)
    assert "status belum tersedia" in guide_2027

    # 2. --model sarimax vs --model hybrid must pick distinct calibrated 80% interval ratios
    fc_hyb = generate_forecasts_for_date(df_v1, as_of_date="2025-10-12", model_choice="hybrid")
    fc_sx = generate_forecasts_for_date(df_v1, as_of_date="2025-10-12", model_choice="sarimax")
    iv_hyb, _ = build_interval_and_guidance(fc_hyb, df_v1, as_of_date="2025-10-12")
    iv_sx, _ = build_interval_and_guidance(fc_sx, df_v1, as_of_date="2025-10-12")
    ratio_hyb_m = iv_hyb[1]["omzet_tinggi"] / iv_hyb[1]["omzet_tengah"]
    ratio_sx_m = iv_sx[1]["omzet_tinggi"] / iv_sx[1]["omzet_tengah"]
    assert abs(ratio_hyb_m - ratio_sx_m) > 0.04

    # 3. 40-day dataset (28/28 recent, <60 total): insufficient_data by default, baseline fallback when opted in
    short_dates = pd.date_range("2026-11-11", "2026-12-20", freq="D")
    df_short = pd.DataFrame({"date": short_dates.strftime("%Y-%m-%d"), "revenue": 7_000_000})
    fc_short = generate_forecasts_for_date(df_short, as_of_date="2026-12-20", allow_baseline_fallback=False)
    assert fc_short[0]["status"] == "insufficient_data"
    assert ">=60" in fc_short[0]["reason"]

    fc_fb = generate_forecasts_for_date(df_short, as_of_date="2026-12-20", allow_baseline_fallback=True)
    validate_forecast_records(fc_fb)
    assert all(r["status"] == "available" and r["method"] == BASELINE_METHOD for r in fc_fb)
    assert fc_fb[0]["revenue"] == 49_000_000


def test_no_per_store_codes_or_stale_paths_in_deliverables() -> None:
    """Enforce aggregate-only privacy (no T01..T99 or single-store figures) and repo-relative paths."""
    exts = {".md", ".ipynb", ".txt", ".py", ".csv", ".json"}
    skip_dirs = {".venv", "__pycache__", ".pytest_cache", ".git"}
    store_code_pat = re.compile(r"\bT\d{2}\b")
    stale_path_pat = re.compile(r"(?:outputs[\\/]|data[\\/]processed|data[\\/]reference)")
    forbidden_snippets = ("47,7 juta", "3,0 juta", "17% omzet")

    violations: list[str] = []
    for path in sorted(ROOT_DIR.rglob("*")):
        if not path.is_file() or path.suffix.lower() not in exts:
            continue
        if any(part in skip_dirs for part in path.parts):
            continue
        rel = path.relative_to(ROOT_DIR).as_posix()
        if rel in ("AGENTS.md", "tests/test_pipeline_and_leakage.py"):
            continue
        text = path.read_text(encoding="utf-8")
        if store_code_pat.search(text):
            violations.append(f"store code in {rel}: {store_code_pat.findall(text)[:5]}")
        lowered = text.lower()
        for snippet in forbidden_snippets:
            if snippet in lowered:
                violations.append(f"per-store snippet '{snippet}' in {rel}")
        if stale_path_pat.search(text):
            violations.append(f"stale workspace path in {rel}: {stale_path_pat.findall(text)[:5]}")

    assert not violations, "Privacy/path violations detected:\n" + "\n".join(violations)
