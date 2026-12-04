"""Dynamic Stage 2 Hybrid SARIMAX + 4-Phase MA56 inference CLI for Sony Snack.

Accepts daily observed revenue CSV/JSON in either Prisma
(``historical_daily_revenue``: ``date``, ``revenue``) or processed DS
(``harian_v1.csv``: ``tanggal``, ``omzet``) format, enforces the >=14/28-day
operational coverage gate, and returns Prisma ``revenue_forecasts`` records
alongside optional 80% uncertainty intervals and plain-Indonesian shopping guide.
"""

from __future__ import annotations

import argparse
import json
import sys
import warnings
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from statsmodels.tsa.statespace.sarimax import SARIMAX

ROOT_DIR = Path(__file__).resolve().parents[1]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from scripts.calendar_utils import (  # noqa: E402
    build_4phase_series,
    build_public_calendar_flags,
    build_stage2_exog,
    calendar_coverage_end,
    predict_ma_kalender_4phase,
)


SCALE = 1e6
DEFAULT_METHOD = "Stage2_Hybrid_SARIMAX_MA56_Kal4Fase"
SARIMAX_METHOD = "Stage2_Exp1_SARIMAX011_Exog"
BASELINE_METHOD = "baseline_rata_rata_bergerak"
CHAMPION_PARAMS_PATH = ROOT_DIR / "hasil" / "models" / "champion_params.json"


def _fit_stage2_sarimax(y_train: pd.Series, exog: pd.DataFrame) -> Any:
    """Fit scaled Stage 2 SARIMAX(0,1,1)(0,1,1,7) with exogenous Hijri indicators."""
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        mod = SARIMAX(
            y_train / SCALE,
            exog=exog,
            order=(0, 1, 1),
            seasonal_order=(0, 1, 1, 7),
            enforce_stationarity=False,
            enforce_invertibility=False,
        )
        return mod.fit(disp=False, maxiter=250)


def validate_forecast_records(records: list[dict[str, Any]]) -> None:
    """Enforce Prisma ``revenue_forecasts`` PostgreSQL CHECK constraints."""
    for rec in records:
        if rec["horizon"] not in {"week", "month"}:
            raise AssertionError(f"Invalid horizon: {rec['horizon']}")
        if pd.Timestamp(rec["period_to"]) < pd.Timestamp(rec["period_from"]):
            raise AssertionError("PostgreSQL CHECK violation: period_to < period_from")
        status = rec["status"]
        if status not in {"available", "insufficient_data", "not_configured"}:
            raise AssertionError(f"Invalid status: {status}")
        if status == "available":
            if rec["revenue"] is None or not isinstance(rec["revenue"], (int, np.integer)) or int(rec["revenue"]) < 0:
                raise AssertionError("available status requires non-null integer revenue >= 0")
        else:
            if rec["revenue"] is not None or not rec["reason"]:
                raise AssertionError("non-available status requires revenue=None and non-empty reason")
        if rec["method"] is not None and len(rec["method"]) > 100:
            raise AssertionError("method exceeds VarChar(100)")
        if rec["reason"] is not None and len(rec["reason"]) > 255:
            raise AssertionError("reason exceeds VarChar(255)")


def _normalize_revenue_df(daily_df: pd.DataFrame) -> pd.DataFrame:
    """Standardize input columns to ``date`` (Timestamp) and ``revenue`` (float64)."""
    cols = set(daily_df.columns)
    if {"date", "revenue"}.issubset(cols):
        date_col, rev_col = "date", "revenue"
    elif {"tanggal", "omzet"}.issubset(cols):
        date_col, rev_col = "tanggal", "omzet"
    else:
        raise ValueError(
            "Input dataset must contain either ('date', 'revenue') or ('tanggal', 'omzet') columns."
        )

    out = pd.DataFrame(
        {
            "date": pd.to_datetime(daily_df[date_col]).dt.normalize(),
            "revenue": pd.to_numeric(daily_df[rev_col], errors="coerce").astype("float64"),
        }
    )
    out = out.dropna(subset=["date"]).sort_values("date").reset_index(drop=True)
    if out["date"].duplicated().any():
        dups = out.loc[out["date"].duplicated(), "date"].dt.strftime("%Y-%m-%d").unique().tolist()
        raise ValueError(
            f"Duplicate dates detected ({dups[:5]}). Aggregate or deduplicate by date before forecasting."
        )
    if (out["revenue"].dropna() < 0).any():
        raise ValueError("Negative daily revenue values are invalid.")
    return out


def load_daily_revenue_df(path: Path) -> pd.DataFrame:
    """Load daily observed revenue from CSV or JSON into normalized columns."""
    suffix = path.suffix.lower()
    if suffix == ".csv":
        raw_df = pd.read_csv(path)
    elif suffix == ".json":
        with open(path, "r", encoding="utf-8") as f:
            payload = json.load(f)
        if isinstance(payload, dict):
            if isinstance(payload.get("data"), list):
                payload = payload["data"]
            elif isinstance(payload.get("records"), list):
                payload = payload["records"]
        if not isinstance(payload, list):
            raise ValueError("JSON input must be an array of daily records or contain a 'data'/'records' list.")
        raw_df = pd.DataFrame(payload)
    else:
        raise ValueError(f"Unsupported input format '{path.suffix}'; use .csv or .json.")

    return _normalize_revenue_df(raw_df)


def generate_forecasts_for_date(
    daily_df: pd.DataFrame,
    as_of_date: str | pd.Timestamp | None = None,
    min_obs_last_28d: int = 14,
    min_total_obs: int = 60,
    model_choice: str = "hybrid",
    model_method_name: str | None = None,
    allow_baseline_fallback: bool = False,
) -> list[dict[str, Any]]:
    """Generate Prisma-compliant weekly and monthly forecasts as of ``as_of_date``.

    ``model_choice`` supports ``"hybrid"`` (default: 50% Stage2 SARIMAX011_Exog
    + 50% 4-phase multiplicative MA-56 + DOW) or ``"sarimax"``. If
    ``allow_baseline_fallback=True`` and recent 28-day coverage meets
    ``min_obs_last_28d`` while total history is below ``min_total_obs``, returns
    FR-15 ``baseline_rata_rata_bergerak`` ("Perkiraan Awal") using 28-day mean.
    """
    if model_choice not in {"hybrid", "sarimax"}:
        raise ValueError(f"Invalid model_choice '{model_choice}'; expected 'hybrid' or 'sarimax'.")

    method_label = model_method_name or (DEFAULT_METHOD if model_choice == "hybrid" else SARIMAX_METHOD)

    norm_df = _normalize_revenue_df(daily_df)
    if norm_df.empty:
        raise ValueError("Input dataset contains no valid dated rows.")

    obs_non_null = norm_df[norm_df["revenue"].notna()]
    if obs_non_null.empty:
        raise ValueError("Input dataset contains no non-null revenue observations.")

    as_of = (
        pd.Timestamp(as_of_date).normalize()
        if as_of_date is not None
        else pd.Timestamp(obs_non_null["date"].max()).normalize()
    )

    next_week_start = as_of + pd.Timedelta(days=7 - as_of.weekday())
    next_week_end = next_week_start + pd.Timedelta(days=6)
    next_month_start = (as_of.replace(day=1) + pd.DateOffset(months=1)).normalize()
    next_month_end = (next_month_start + pd.offsets.MonthEnd(0)).normalize()

    hist_df = norm_df[norm_df["date"] <= as_of].copy()
    now_utc = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    if hist_df.empty or hist_df["revenue"].notna().sum() == 0:
        obs_last_28d = 0
        total_obs = 0
        y_series = pd.Series(dtype="float64")
        win28_start = as_of - pd.Timedelta(days=27)
    else:
        min_dt = pd.Timestamp(hist_df["date"].min()).normalize()
        full_idx = pd.date_range(min_dt, as_of, freq="D")
        y_series = hist_df.set_index("date")["revenue"].reindex(full_idx)
        win28_start = as_of - pd.Timedelta(days=27)
        obs_last_28d = int(y_series.loc[win28_start:as_of].notna().sum())
        total_obs = int(y_series.notna().sum())

    if obs_last_28d >= min_obs_last_28d and total_obs < min_total_obs and allow_baseline_fallback:
        mean_28 = float(y_series.loc[win28_start:as_of].dropna().mean())
        days_in_month = int((next_month_end - next_month_start).days + 1)
        records = [
            {
                "horizon": "week",
                "period_from": next_week_start.strftime("%Y-%m-%d"),
                "period_to": next_week_end.strftime("%Y-%m-%d"),
                "revenue": int(round(max(0.0, mean_28 * 7.0))),
                "status": "available",
                "method": BASELINE_METHOD,
                "reason": None,
                "updated_at": now_utc,
            },
            {
                "horizon": "month",
                "period_from": next_month_start.strftime("%Y-%m-%d"),
                "period_to": next_month_end.strftime("%Y-%m-%d"),
                "revenue": int(round(max(0.0, mean_28 * days_in_month))),
                "status": "available",
                "method": BASELINE_METHOD,
                "reason": None,
                "updated_at": now_utc,
            },
        ]
        validate_forecast_records(records)
        return records

    if obs_last_28d < min_obs_last_28d or total_obs < min_total_obs:
        if obs_last_28d < min_obs_last_28d and total_obs < min_total_obs:
            reason = (
                f"Cakupan 28 hari terakhir hanya {obs_last_28d}/28 hari (minimum >={min_obs_last_28d}) "
                f"dan total historis hanya {total_obs} hari (minimum >={min_total_obs} hari)."
            )
        elif obs_last_28d < min_obs_last_28d:
            reason = (
                f"Cakupan data operasional 28 hari terakhir hanya {obs_last_28d}/28 hari "
                f"(minimum >={min_obs_last_28d} hari; total historis {total_obs} hari)."
            )
        else:
            reason = (
                f"Total data historis teramati hanya {total_obs} hari (minimum >={min_total_obs} hari "
                f"untuk model penuh; cakupan 28 hari terakhir {obs_last_28d}/28 hari)."
            )
        records = [
            {
                "horizon": "week",
                "period_from": next_week_start.strftime("%Y-%m-%d"),
                "period_to": next_week_end.strftime("%Y-%m-%d"),
                "revenue": None,
                "status": "insufficient_data",
                "method": None,
                "reason": reason,
                "updated_at": now_utc,
            },
            {
                "horizon": "month",
                "period_from": next_month_start.strftime("%Y-%m-%d"),
                "period_to": next_month_end.strftime("%Y-%m-%d"),
                "revenue": None,
                "status": "insufficient_data",
                "method": None,
                "reason": reason,
                "updated_at": now_utc,
            },
        ]
        validate_forecast_records(records)
        return records

    steps = max(int((next_week_end - as_of).days), int((next_month_end - as_of).days))
    fut_idx = pd.date_range(as_of + pd.Timedelta(days=1), periods=steps, freq="D")

    exog_hist = build_stage2_exog(y_series.index)
    model_res = _fit_stage2_sarimax(y_series, exog_hist)
    exog_fut = build_stage2_exog(fut_idx)
    fc_sx = np.clip(np.asarray(model_res.forecast(steps=steps, exog=exog_fut), dtype=float) * SCALE, 0.0, None)

    if model_choice == "hybrid":
        fc_ma = predict_ma_kalender_4phase(y_series, fut_idx, window=56, pakai_hari=True)
        fc_vals = 0.5 * fc_sx + 0.5 * fc_ma
    else:
        fc_vals = fc_sx

    fc_series = pd.Series(fc_vals, index=fut_idx)
    week_rev = int(round(float(fc_series.loc[next_week_start:next_week_end].sum())))
    month_rev = int(round(float(fc_series.loc[next_month_start:next_month_end].sum())))

    records = [
        {
            "horizon": "week",
            "period_from": next_week_start.strftime("%Y-%m-%d"),
            "period_to": next_week_end.strftime("%Y-%m-%d"),
            "revenue": week_rev,
            "status": "available",
            "method": method_label,
            "reason": None,
            "updated_at": now_utc,
        },
        {
            "horizon": "month",
            "period_from": next_month_start.strftime("%Y-%m-%d"),
            "period_to": next_month_end.strftime("%Y-%m-%d"),
            "revenue": month_rev,
            "status": "available",
            "method": method_label,
            "reason": None,
            "updated_at": now_utc,
        },
    ]
    validate_forecast_records(records)
    return records


def _format_rp(val: int | float) -> str:
    if abs(val) >= 1_000_000:
        return f"Rp {val / 1_000_000:.1f} juta".replace(".", ",")
    return f"Rp {int(round(val)):,}".replace(",", ".")


def build_interval_and_guidance(
    records: list[dict[str, Any]],
    daily_df: pd.DataFrame,
    as_of_date: str | pd.Timestamp | None = None,
    params_path: Path = CHAMPION_PARAMS_PATH,
) -> tuple[list[dict[str, Any]], str]:
    """Build 80% range interval metadata and a plain-Indonesian shopping guide."""
    norm_df = _normalize_revenue_df(daily_df)
    obs_non_null = norm_df[norm_df["revenue"].notna()]
    as_of = (
        pd.Timestamp(as_of_date).normalize()
        if as_of_date is not None
        else pd.Timestamp(obs_non_null["date"].max()).normalize()
    )
    hist_df = norm_df[norm_df["date"] <= as_of]
    min_dt = pd.Timestamp(hist_df["date"].min()).normalize() if not hist_df.empty else as_of
    full_idx = pd.date_range(min_dt, as_of, freq="D")
    y_series = hist_df.set_index("date")["revenue"].reindex(full_idx) if not hist_df.empty else pd.Series(dtype="float64")

    win28 = y_series.loc[as_of - pd.Timedelta(days=27) : as_of]
    obs_28d = int(win28.notna().sum())

    ratios_by_model: dict[str, dict[str, tuple[float, float]]] = {
        "hybrid": {"week": (0.85, 1.15), "month": (0.90, 1.06)},
        "sarimax": {"week": (0.85, 1.15), "month": (0.90, 1.06)},
    }
    margin_mean = 0.093042
    if params_path.exists():
        cfg = json.loads(params_path.read_text(encoding="utf-8"))
        margin_mean = float(cfg.get("hist_margin_mean", margin_mean))
        iv = cfg.get("interval_80_ratios", {})
        for h_key, p_key_h, p_key_s in [
            ("week", "weekly_hybrid", "weekly_sarimax"),
            ("month", "monthly_hybrid", "monthly_sarimax"),
        ]:
            if p_key_h in iv:
                ratios_by_model["hybrid"][h_key] = (
                    float(iv[p_key_h]["rasio_bawah_q10"]),
                    float(iv[p_key_h]["rasio_atas_q90"]),
                )
            if p_key_s in iv:
                ratios_by_model["sarimax"][h_key] = (
                    float(iv[p_key_s]["rasio_bawah_q10"]),
                    float(iv[p_key_s]["rasio_atas_q90"]),
                )

    summary_rows: list[dict[str, Any]] = []
    guide_lines = [
        f"Panduan Belanja Stok UMKM Mas Sony (berdasarkan data s.d. {as_of.strftime('%d-%m-%Y')})",
        f"- Kelengkapan data operasional 28 hari terakhir: {obs_28d}/28 hari.",
    ]

    for rec in records:
        horizon = rec["horizon"]
        has_ramadan = False
        if rec["status"] == "available" and rec["revenue"] is not None:
            p_dates = pd.date_range(rec["period_from"], rec["period_to"], freq="D")
            p_dates = p_dates[p_dates <= calendar_coverage_end()]
            if len(p_dates) > 0:
                has_ramadan = bool((build_4phase_series(p_dates) != "biasa").any())

        if rec.get("method") == BASELINE_METHOD:
            tingkat = "rendah"
            alasan = f"Perkiraan Awal ({rec['method']}); omzet teramati {obs_28d} dari 28 hari terakhir"
        else:
            if obs_28d >= 25:
                tingkat = "tinggi"
            elif obs_28d >= 20:
                tingkat = "sedang"
            else:
                tingkat = "rendah"
            alasan = f"omzet teramati {obs_28d} dari 28 hari terakhir"
            if has_ramadan:
                alasan += "; periode memuat fase Ramadan/Lebaran"
                if tingkat == "tinggi":
                    tingkat = "sedang"

        if rec["status"] == "available" and rec["revenue"] is not None:
            tengah = int(rec["revenue"])
            model_key = "sarimax" if rec.get("method") == SARIMAX_METHOD else "hybrid"
            q10, q90 = ratios_by_model[model_key][horizon]
            rendah = int(round(tengah * q10, -3))
            tinggi = int(round(tengah * q90, -3))
            laba_est = int(round(tengah * margin_mean, -3))
            summary_rows.append(
                {
                    "horizon": horizon,
                    "period_from": rec["period_from"],
                    "period_to": rec["period_to"],
                    "status": rec["status"],
                    "omzet_rendah": rendah,
                    "omzet_tengah": tengah,
                    "omzet_tinggi": tinggi,
                    "laba_perkiraan": laba_est,
                    "margin_asumsi_pct": round(margin_mean * 100.0, 2),
                    "keyakinan": tingkat,
                    "alasan_keyakinan": alasan,
                    "method": rec["method"],
                }
            )
            label_h = "Minggu Depan" if horizon == "week" else "Bulan Depan"
            guide_lines.append(
                f"- {label_h} ({rec['period_from']} s.d. {rec['period_to']}): "
                f"perkiraan omzet sekitar {_format_rp(tengah)} "
                f"(rentang 80%: {_format_rp(rendah)} s.d. {_format_rp(tinggi)}), "
                f"estimasi laba bersih sekitar {_format_rp(laba_est)}. "
                f"Keyakinan {tingkat} ({alasan})."
            )
        else:
            summary_rows.append(
                {
                    "horizon": horizon,
                    "period_from": rec["period_from"],
                    "period_to": rec["period_to"],
                    "status": rec["status"],
                    "omzet_rendah": None,
                    "omzet_tengah": None,
                    "omzet_tinggi": None,
                    "laba_perkiraan": None,
                    "margin_asumsi_pct": round(margin_mean * 100.0, 2),
                    "keyakinan": "rendah",
                    "alasan_keyakinan": rec["reason"],
                    "method": rec["method"],
                }
            )
            label_h = "Minggu Depan" if horizon == "week" else "Bulan Depan"
            guide_lines.append(
                f"- {label_h} ({rec['period_from']} s.d. {rec['period_to']}): status belum tersedia "
                f"({rec['reason']}). Lanjutkan pencatatan harian terlebih dahulu."
            )

    last28_obs = win28.dropna()
    if len(last28_obs) > 0:
        guide_lines.append(
            f"- Rata-rata omzet harian teramati 28 hari terakhir: {_format_rp(float(last28_obs.mean()))}."
        )

    fut_end = min(as_of + pd.Timedelta(days=75), calendar_coverage_end())
    if fut_end > as_of:
        check_idx = pd.date_range(as_of + pd.Timedelta(days=1), fut_end, freq="D")
        ram_flags = build_public_calendar_flags(check_idx)["ramadan"]
        if ram_flags.any():
            first_ram = check_idx[ram_flags.to_numpy()][0]
            guide_lines.append(
                f"- PERINGATAN RAMADAN: Awal Ramadan diperkirakan sekitar {first_ram.strftime('%d-%m-%Y')}. "
                "Berdasarkan pola historis 2024-2025, omzet harian turun ke kisaran 55%-63% selama Ramadan "
                "dan 30%-47% di sekitar Lebaran sebelum pulih di minggu ke-2 pasca-Lebaran. "
                "Sesuaikan stok pabrik secara bertahap."
            )

    guide_lines.append(
        "- Saran pemakaian: siapkan stok mengikuti angka tengah; tambah mendekati batas atas hanya untuk "
        "produk tahan lama; catat seluruh transaksi harian termasuk keterangan libur bila toko tutup."
    )
    return summary_rows, "\n".join(guide_lines) + "\n"


def parse_args() -> argparse.Namespace:
    """Parse CLI arguments for dynamic forecast generation."""
    parser = argparse.ArgumentParser(
        description="Generate Prisma-compliant weekly/monthly revenue forecasts from daily CSV/JSON data."
    )
    parser.add_argument("--input", required=True, type=Path, help="Path to daily revenue CSV or JSON.")
    parser.add_argument("--as-of", default=None, help="Origin date YYYY-MM-DD (defaults to latest observed date).")
    parser.add_argument("--model", choices=["hybrid", "sarimax"], default="hybrid", help="Forecast model variant.")
    parser.add_argument("--min-obs-28d", type=int, default=14, help="Minimum observed days required in last 28 days.")
    parser.add_argument("--min-total-obs", type=int, default=60, help="Minimum total historical observed days.")
    parser.add_argument(
        "--allow-baseline-fallback",
        action="store_true",
        help="Fallback to 28-day moving average when 28d coverage >= min_obs_28d but total history < min_total_obs.",
    )
    parser.add_argument("--output", type=Path, default=None, help="Optional JSON output path.")
    return parser.parse_args()


def main() -> None:
    """Run dynamic forecast CLI and print Prisma-compliant JSON payload."""
    args = parse_args()
    df = load_daily_revenue_df(args.input)
    records = generate_forecasts_for_date(
        daily_df=df,
        as_of_date=args.as_of,
        min_obs_last_28d=args.min_obs_28d,
        min_total_obs=args.min_total_obs,
        model_choice=args.model,
        allow_baseline_fallback=args.allow_baseline_fallback,
    )
    payload = {
        "as_of_date": args.as_of or pd.Timestamp(df[df["revenue"].notna()]["date"].max()).strftime("%Y-%m-%d"),
        "forecasts": records,
    }
    text = json.dumps(payload, indent=2, ensure_ascii=False, allow_nan=False)
    if args.output is not None:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(text, encoding="utf-8")
    print(text)


if __name__ == "__main__":
    main()
