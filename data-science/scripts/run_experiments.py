"""Run EDA statistical tests, Stage 1 (Missing-Aware vs Pattern Imputation),
Stage 2 (Calendar Exogenous Features, L1/MAE Models, Ensemble, Transform
Ablation), weekly/monthly MVP evaluations, sensitivity/profit checks,
and generate publication-quality figures & lightweight JSON model artifacts.
"""

from __future__ import annotations

import json
import sys
import warnings
from pathlib import Path
from typing import Any

import matplotlib.dates as mdates
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import seaborn as sns
from sklearn.ensemble import HistGradientBoostingRegressor, RandomForestRegressor
from sklearn.linear_model import Ridge
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from statsmodels.graphics.tsaplots import plot_acf, plot_pacf
from statsmodels.stats.diagnostic import acorr_ljungbox
from statsmodels.tsa.seasonal import STL
from statsmodels.tsa.statespace.sarimax import SARIMAX
from statsmodels.tsa.statespace.structural import UnobservedComponents
from statsmodels.tsa.stattools import adfuller, kpss


ROOT_DIR = Path(__file__).resolve().parents[1]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from scripts.calendar_utils import (  # noqa: E402
    block_bootstrap_mae_diff,
    build_stage2_exog as build_calendar_exog,
    fit_4phase_factors,
    load_reference_calendar,
    predict_ma_kalender_4phase,
)

PROC_DIR = ROOT_DIR / "dataset"
OUT_TABLES = ROOT_DIR / "hasil" / "tables"
OUT_FIGS = ROOT_DIR / "hasil" / "figures"
OUT_MODELS = ROOT_DIR / "hasil" / "models"

SCALE = 1e6  # Scale IDR to millions for state-space optimizer conditioning
SEED = 42

TRAIN_START = pd.Timestamp("2023-07-31")
TRAIN_END = pd.Timestamp("2025-04-27")
VAL_START = pd.Timestamp("2025-04-28")
VAL_END = pd.Timestamp("2025-07-20")
TEST_START = pd.Timestamp("2025-07-21")
TEST_END = pd.Timestamp("2025-10-12")
BLOK3_START = pd.Timestamp("2026-05-25")
BLOK3_END = pd.Timestamp("2026-10-25")

MONTHLY_EVAL_TARGETS = [
    pd.Timestamp("2025-01-01"),
    pd.Timestamp("2025-02-01"),
    pd.Timestamp("2025-03-01"),
    pd.Timestamp("2025-04-01"),
    pd.Timestamp("2025-05-01"),
    pd.Timestamp("2025-06-01"),
    pd.Timestamp("2025-08-01"),
]

DOW_LABELS = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"]
FEATURE_COLS = [f"dow_{i}" for i in range(7)] + [
    "month_sin",
    "month_cos",
    "day_of_month",
    "lag_1",
    "lag_7",
    "lag_14",
    "rolling_mean_7",
    "rolling_std_7",
    "rolling_mean_28",
]
RICH_FEATURE_COLS = FEATURE_COLS + [
    "lag_21",
    "lag_28",
    "rolling_median_28",
    "is_ramadhan",
    "is_lebaran_window",
]


def _sanitize_for_strict_json(obj: Any) -> Any:
    """Recursively convert NaN/Inf and numpy scalars for strict RFC 8259 JSON."""
    if isinstance(obj, dict):
        return {str(k): _sanitize_for_strict_json(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [_sanitize_for_strict_json(v) for v in obj]
    if isinstance(obj, np.bool_):
        return bool(obj)
    if isinstance(obj, np.integer):
        return int(obj)
    if isinstance(obj, (float, np.floating)):
        val = float(obj)
        return val if np.isfinite(val) else None
    return obj


def setup_plot_style() -> None:
    """Apply clean visual defaults for all generated charts."""
    sns.set_theme(style="whitegrid", context="notebook")
    plt.rcParams.update(
        {
            "figure.dpi": 150,
            "savefig.dpi": 300,
            "axes.titlesize": 13,
            "axes.titleweight": "bold",
            "axes.labelsize": 10.5,
            "xtick.labelsize": 9.5,
            "ytick.labelsize": 9.5,
            "legend.fontsize": 9,
        }
    )


def compute_metrics(y_true: pd.Series | np.ndarray, y_pred: pd.Series | np.ndarray) -> dict[str, float]:
    """Compute MAE, RMSE, WAPE (%), operational MAPE (%), and Median APE (MdAPE %)."""
    yt = np.asarray(y_true, dtype=float)
    yp = np.asarray(y_pred, dtype=float)
    mask = np.isfinite(yt) & np.isfinite(yp)
    yt = yt[mask]
    yp = np.clip(yp[mask], 0.0, None)
    n_eval = int(len(yt))
    if n_eval == 0:
        return {
            "n_eval": 0,
            "n_nonzero": 0,
            "mae": np.nan,
            "rmse": np.nan,
            "wape_pct": np.nan,
            "mape_operasional_pct": np.nan,
            "mdape_operasional_pct": np.nan,
        }
    err = yt - yp
    abs_err = np.abs(err)
    mae = float(np.mean(abs_err))
    rmse = float(np.sqrt(np.mean(err**2)))
    sum_yt = float(np.sum(yt))
    wape = float(np.sum(abs_err) / sum_yt * 100.0) if sum_yt > 0 else np.nan
    pos = yt > 0
    n_pos = int(np.sum(pos))
    if n_pos > 0:
        ape_pos = abs_err[pos] / yt[pos] * 100.0
        mape_op = float(np.mean(ape_pos))
        mdape_op = float(np.median(ape_pos))
    else:
        mape_op = np.nan
        mdape_op = np.nan
    return {
        "n_eval": n_eval,
        "n_nonzero": n_pos,
        "mae": round(mae, 2),
        "rmse": round(rmse, 2),
        "wape_pct": round(wape, 2),
        "mape_operasional_pct": round(mape_op, 2),
        "mdape_operasional_pct": round(mdape_op, 2),
    }


def coverage_aware_ma(series: pd.Series, window: int = 7) -> pd.Series:
    """Causal rolling mean using only available non-NaN points in prior ``[t-window, t-1]``."""
    vals = series.to_numpy(dtype=float)
    n = len(vals)
    preds = np.full(n, np.nan, dtype=float)
    for t in range(n):
        if t == 0:
            continue
        chosen = np.nan
        for w in (window, window * 2, window * 4):
            start = max(0, t - w)
            slice_vals = vals[start:t]
            valid = slice_vals[np.isfinite(slice_vals)]
            if len(valid) > 0:
                chosen = float(np.mean(valid))
                break
        if np.isnan(chosen):
            hist = vals[:t]
            valid = hist[np.isfinite(hist)]
            if len(valid) > 0:
                chosen = float(np.mean(valid))
        preds[t] = chosen
    return pd.Series(preds, index=series.index)


def seasonal_naive_7(series: pd.Series, fallback_ma: pd.Series) -> pd.Series:
    """Causal seasonal naive y[t-7], falling back to y[t-14] then coverage MA-7."""
    vals = series.to_numpy(dtype=float)
    fb = fallback_ma.to_numpy(dtype=float)
    preds = np.full(len(vals), np.nan, dtype=float)
    for t in range(len(vals)):
        if t >= 7 and np.isfinite(vals[t - 7]):
            preds[t] = vals[t - 7]
        elif t >= 14 and np.isfinite(vals[t - 14]):
            preds[t] = vals[t - 14]
        else:
            preds[t] = fb[t]
    return pd.Series(preds, index=series.index)


def compute_daily_ma56_cal4_series(y_full: pd.Series, target_idx: pd.DatetimeIndex) -> pd.Series:
    """Compute strictly causal 1-step-ahead ``MA56 + 4-phase + DOW`` predictions."""
    vals = np.zeros(len(target_idx), dtype=float)
    for i, dt in enumerate(target_idx):
        y_hist = y_full.loc[: dt - pd.Timedelta(days=1)]
        vals[i] = float(predict_ma_kalender_4phase(y_hist, pd.DatetimeIndex([dt]), window=56, pakai_hari=True)[0])
    return pd.Series(vals, index=target_idx)


def run_eda_statistical_tests(harian: pd.DataFrame) -> pd.DataFrame:
    """Run ADF/KPSS stationarity tests and structural checks on Blok 1."""
    b1 = harian[harian["blok"] == "blok_1"].set_index("tanggal")
    y_b1 = b1["omzet"]
    y_b1_obs = y_b1.dropna()
    y_b1_cont = y_b1.interpolate(method="time")

    rows: list[dict[str, Any]] = []
    series_map = {
        "Blok1_Omzet_ObservedOnly": y_b1_obs,
        "Blok1_Omzet_Continuous": y_b1_cont,
        "Blok1_Diff1": y_b1_cont.diff().dropna(),
        "Blok1_SeasonalDiff7": y_b1_cont.diff(7).dropna(),
    }
    for name, s in series_map.items():
        adf_stat, adf_p, adf_lags, _, _, _ = adfuller(s, autolag="AIC", result_object=False)
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            kpss_stat, kpss_p, kpss_lags, _ = kpss(s, regression="c", nlags="auto")
        rows.append(
            {
                "series": name,
                "n_obs": int(len(s)),
                "adf_stat": round(float(adf_stat), 4),
                "adf_pvalue": round(float(adf_p), 6),
                "adf_lags": int(adf_lags),
                "adf_stationary_5pct": bool(adf_p < 0.05),
                "kpss_stat": round(float(kpss_stat), 4),
                "kpss_pvalue": round(float(kpss_p), 4),
                "kpss_lags": int(kpss_lags),
                "kpss_stationary_5pct": bool(kpss_p >= 0.05),
            }
        )
    return pd.DataFrame(rows)


def impute_train_series(
    y_train: pd.Series,
    missing_mask_train: pd.Series,
    method: str,
) -> pd.Series:
    """Impute strictly non-holiday missing entries inside the training window."""
    y_out = y_train.copy()
    if missing_mask_train.sum() == 0:
        return y_out

    if method == "linear":
        interp = y_train.interpolate(method="time").clip(lower=0.0)
        y_out.loc[missing_mask_train] = interp.loc[missing_mask_train]
        return y_out

    if method == "stl":
        tmp_full = y_train.interpolate(method="time").bfill().ffill()
        stl_res = STL(tmp_full, period=7, robust=True).fit()
        deseason = y_train - stl_res.seasonal
        deseason_imp = deseason.interpolate(method="time").bfill().ffill()
        reconstructed = (deseason_imp + stl_res.seasonal).clip(lower=0.0)
        y_out.loc[missing_mask_train] = reconstructed.loc[missing_mask_train]
        return y_out

    if method == "kalman":
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            mod = UnobservedComponents(
                y_train / SCALE,
                level="local linear trend",
                seasonal=7,
            )
            res = mod.fit(disp=False, maxiter=300)
            smoothed = (res.get_prediction(information_set="smoothed").predicted_mean * SCALE).clip(lower=0.0)
        y_out.loc[missing_mask_train] = smoothed.loc[missing_mask_train]
        return y_out

    raise ValueError(f"Unknown imputation method: {method}")


def fit_sarimax(
    y_train: pd.Series,
    order: tuple[int, int, int],
    seasonal_order: tuple[int, int, int, int],
    exog: pd.DataFrame | None = None,
) -> Any:
    """Fit scaled SARIMAX model on daily series with optional exogenous features."""
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        mod = SARIMAX(
            y_train / SCALE,
            exog=exog,
            order=order,
            seasonal_order=seasonal_order,
            enforce_stationarity=False,
            enforce_invertibility=False,
        )
        return mod.fit(disp=False, maxiter=250)


def fit_uc(y_train: pd.Series, level: str, exog: pd.DataFrame | None = None) -> Any:
    """Fit scaled UnobservedComponents state-space model with 7-day seasonality."""
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        mod = UnobservedComponents(y_train / SCALE, exog=exog, level=level, seasonal=7)
        return mod.fit(disp=False, maxiter=300)


def build_causal_history_buffer(
    y_raw_full: pd.Series,
    y_train_imputed: pd.Series,
    cutoff_train: pd.Timestamp,
) -> pd.Series:
    """Create causal history series for lag extraction without peeking into future."""
    buf = y_raw_full.copy()
    buf.loc[:cutoff_train] = y_train_imputed.loc[:cutoff_train]
    ma_fb = coverage_aware_ma(y_raw_full, window=7)
    after_train = buf.index > cutoff_train
    na_after = after_train & buf.isna()
    buf.loc[na_after] = ma_fb.loc[na_after]
    return buf


def make_features_row(
    dt: pd.Timestamp,
    y_buf: pd.Series,
    include_rich: bool = False,
) -> dict[str, float]:
    """Compute calendar + strictly causal lag features for ``dt`` using history < ``dt``."""
    prev_dt = dt - pd.Timedelta(days=1)
    hist = y_buf.loc[:prev_dt].dropna()
    last_val = float(hist.iloc[-1]) if len(hist) > 0 else 0.0

    def _lag(k: int) -> float:
        target_dt = dt - pd.Timedelta(days=k)
        if target_dt in y_buf.index and np.isfinite(y_buf.loc[target_dt]):
            return float(y_buf.loc[target_dt])
        return float(hist.tail(7).mean()) if len(hist) > 0 else last_val

    w7 = y_buf.loc[dt - pd.Timedelta(days=7) : prev_dt].dropna()
    w28 = y_buf.loc[dt - pd.Timedelta(days=28) : prev_dt].dropna()

    row: dict[str, float] = {f"dow_{i}": 1.0 if dt.day_of_week == i else 0.0 for i in range(7)}
    angle = 2.0 * np.pi * (dt.month - 1) / 12.0
    row["month_sin"] = float(np.sin(angle))
    row["month_cos"] = float(np.cos(angle))
    row["day_of_month"] = float(dt.day)
    row["lag_1"] = _lag(1)
    row["lag_7"] = _lag(7)
    row["lag_14"] = _lag(14)
    row["rolling_mean_7"] = float(w7.mean()) if len(w7) > 0 else last_val
    row["rolling_std_7"] = float(w7.std(ddof=0)) if len(w7) > 1 else 0.0
    row["rolling_mean_28"] = float(w28.mean()) if len(w28) > 0 else row["rolling_mean_7"]

    if include_rich:
        row["lag_21"] = _lag(21)
        row["lag_28"] = _lag(28)
        row["rolling_median_28"] = float(w28.median()) if len(w28) > 0 else row["rolling_mean_28"]
        ex = build_calendar_exog(pd.DatetimeIndex([dt])).iloc[0]
        row["is_ramadhan"] = float(ex["is_ramadhan"])
        row["is_lebaran_window"] = float(ex["is_lebaran_window"])
    return row


def build_ml_design_matrix(
    dates: pd.DatetimeIndex,
    y_buf: pd.Series,
    include_rich: bool = False,
) -> pd.DataFrame:
    """Build causal feature matrix for a set of target dates."""
    cols = RICH_FEATURE_COLS if include_rich else FEATURE_COLS
    rows = [make_features_row(dt, y_buf, include_rich=include_rich) for dt in dates]
    return pd.DataFrame(rows, index=dates)[cols]


def recursive_ml_forecast(
    model: Any,
    start_dt: pd.Timestamp,
    horizon: int,
    y_hist_before_start: pd.Series,
    include_rich: bool = False,
) -> np.ndarray:
    """Generate multi-step recursive forecast from ``start_dt`` for ``horizon`` days."""
    cols = RICH_FEATURE_COLS if include_rich else FEATURE_COLS
    buf = y_hist_before_start.copy()
    preds = np.zeros(horizon, dtype=float)
    for h in range(horizon):
        dt = start_dt + pd.Timedelta(days=h)
        x_row = pd.DataFrame([make_features_row(dt, buf, include_rich=include_rich)])[cols]
        y_hat = float(max(0.0, model.predict(x_row)[0]))
        preds[h] = y_hat
        buf.loc[dt] = y_hat
    return preds


def forecast_statespace_horizon(
    fitted_res: Any,
    y_hist_before_start: pd.Series,
    horizon: int,
    exog_hist: pd.DataFrame | None = None,
    exog_future: pd.DataFrame | None = None,
) -> np.ndarray:
    """Apply fixed state-space parameters up to ``t0-1`` and forecast ``horizon`` days."""
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        if exog_hist is not None:
            applied = fitted_res.apply(y_hist_before_start / SCALE, exog=exog_hist)
            fc = np.asarray(applied.forecast(steps=horizon, exog=exog_future), dtype=float) * SCALE
        else:
            applied = fitted_res.apply(y_hist_before_start / SCALE)
            fc = np.asarray(applied.forecast(steps=horizon), dtype=float) * SCALE
    return np.clip(fc, 0.0, None)


def run_transform_ablation(
    y_blok1: pd.Series,
    exog_b1: pd.DataFrame,
    y_val_true: pd.Series,
) -> pd.DataFrame:
    """Evaluate target scaling / variance-stabilizing transforms on Validation (n=84)."""
    y_tr = y_blok1.loc[TRAIN_START:TRAIN_END]
    ex_tr = exog_b1.loc[TRAIN_START:TRAIN_END]
    order, sorder = (1, 0, 1), (1, 1, 1, 7)
    rows: list[dict[str, Any]] = []

    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        # 1. Raw scaled (IDR / 1e6)
        m_raw = fit_sarimax(y_tr, order, sorder, exog=ex_tr)
        p_raw = (m_raw.apply(y_blok1 / SCALE, exog=exog_b1).fittedvalues.loc[VAL_START:VAL_END] * SCALE).clip(lower=0.0)
        rows.append({"transform": "Raw_Scaled_IDR", **compute_metrics(y_val_true, p_raw)})

        # 2. Log1p transform (median vs Duan smearing mean correction)
        y_log = np.log1p(y_blok1 / SCALE)
        m_log = SARIMAX(
            y_log.loc[TRAIN_START:TRAIN_END],
            exog=ex_tr,
            order=order,
            seasonal_order=sorder,
            enforce_stationarity=False,
            enforce_invertibility=False,
        ).fit(disp=False, maxiter=250)
        resid_log = m_log.resid.iloc[14:].dropna()
        smear = float(np.mean(np.exp(resid_log)))
        pl_raw = m_log.apply(y_log, exog=exog_b1).fittedvalues.loc[VAL_START:VAL_END]
        p_log_med = (np.expm1(pl_raw) * SCALE).clip(lower=0.0)
        p_log_sm = ((np.exp(pl_raw) * smear - 1.0) * SCALE).clip(lower=0.0)
        rows.append({"transform": "Log1p_Median", **compute_metrics(y_val_true, p_log_med)})
        rows.append({"transform": "Log1p_SmearingMean", **compute_metrics(y_val_true, p_log_sm)})

        # 3. Sqrt transform (raw^2 vs bias-corrected raw^2 + var)
        y_sq = np.sqrt(y_blok1 / SCALE)
        m_sq = SARIMAX(
            y_sq.loc[TRAIN_START:TRAIN_END],
            exog=ex_tr,
            order=order,
            seasonal_order=sorder,
            enforce_stationarity=False,
            enforce_invertibility=False,
        ).fit(disp=False, maxiter=250)
        var_sq = float(m_sq.resid.iloc[14:].dropna().var())
        psq_raw = m_sq.apply(y_sq, exog=exog_b1).fittedvalues.loc[VAL_START:VAL_END].clip(lower=0.0)
        rows.append({"transform": "Sqrt_Raw", **compute_metrics(y_val_true, (psq_raw**2) * SCALE)})
        rows.append({"transform": "Sqrt_BiasCorrected", **compute_metrics(y_val_true, (psq_raw**2 + var_sq) * SCALE)})

    return pd.DataFrame(rows).sort_values("mae").reset_index(drop=True)


def evaluate_weekly_horizons(
    y_blok1: pd.Series,
    y_train_stl: pd.Series,
    y_tv_stl: pd.Series,
    exog_b1: pd.DataFrame,
    mingguan_v1: pd.DataFrame,
    models_tr: dict[str, Any],
    models_tv: dict[str, Any],
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Evaluate 7-day-ahead Monday-to-Sunday weekly forecasts on Val (12w) and Test (9 full w)."""
    w_df = mingguan_v1.copy()
    w_df["minggu_dt"] = pd.to_datetime(w_df["minggu_mulai"])
    w_b1 = w_df[w_df["blok"] == "blok_1"].set_index("minggu_dt")

    val_weeks = w_b1.loc[VAL_START:VAL_END]
    val_weeks = val_weeks[val_weeks["omzet"].notna()].index
    test_weeks = w_b1.loc[TEST_START:TEST_END]
    test_weeks = test_weeks[test_weeks["omzet"].notna()].index

    ma7_full = coverage_aware_ma(y_blok1, window=7)
    y_buf_train = build_causal_history_buffer(y_blok1, y_train_stl, TRAIN_END)
    y_buf_tv = build_causal_history_buffer(y_blok1, y_tv_stl, VAL_END)

    w_series_scaled = w_b1["omzet"] / SCALE
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        dw_sarimax_tr_pred = models_tr["dw_sx"].apply(w_series_scaled).fittedvalues * SCALE
        dw_sarimax_tv_pred = models_tv["dw_sx"].apply(w_series_scaled).fittedvalues * SCALE
        dw_uc_tr_pred = models_tr["dw_uc"].apply(w_series_scaled).fittedvalues * SCALE
        dw_uc_tv_pred = models_tv["dw_uc"].apply(w_series_scaled).fittedvalues * SCALE

    records: list[dict[str, Any]] = []
    for split_name, weeks_idx in [("Validation", val_weeks), ("Test", test_weeks)]:
        for w_start in weeks_idx:
            prev_sun = w_start - pd.Timedelta(days=1)
            w_end = w_start + pd.Timedelta(days=6)
            actual = float(w_b1.loc[w_start, "omzet"])
            hist_w_complete = w_b1.loc[:prev_sun, "omzet"].dropna()
            baseline_ma4 = float(hist_w_complete.tail(4).mean())
            baseline_cov7 = float(ma7_full.loc[w_start] * 7.0)

            y_hist_raw = y_blok1.loc[:prev_sun]
            ex_hist = exog_b1.loc[:prev_sun]
            ex_fut = build_calendar_exog(pd.date_range(w_start, w_end, freq="D"))

            y_hist_imp = y_hist_raw.copy()
            if split_name == "Validation":
                imp_cut = min(prev_sun, TRAIN_END)
                y_hist_imp.loc[:imp_cut] = y_train_stl.loc[:imp_cut]
                mset = models_tr
                y_buf_curr = y_buf_train.loc[:prev_sun]
                dw_sx, dw_uc = float(dw_sarimax_tr_pred.loc[w_start]), float(dw_uc_tr_pred.loc[w_start])
                eval_tag = "Train_Params"
            else:
                imp_cut = min(prev_sun, VAL_END)
                y_hist_imp.loc[:imp_cut] = y_tv_stl.loc[:imp_cut]
                mset = models_tv
                y_buf_curr = y_buf_tv.loc[:prev_sun]
                dw_sx, dw_uc = float(dw_sarimax_tv_pred.loc[w_start]), float(dw_uc_tv_pred.loc[w_start])
                eval_tag = "Retrain_TrainVal"

            w_dates = pd.date_range(w_start, w_end, freq="D")
            s2_sx011 = forecast_statespace_horizon(mset["s2_sx011"], y_hist_raw, 7, ex_hist, ex_fut)
            s2_ucllt = forecast_statespace_horizon(mset["s2_ucllt"], y_hist_raw, 7, ex_hist, ex_fut)
            s2_ens = 0.5 * s2_sx011 + 0.5 * s2_ucllt
            s2_ma56_dow = predict_ma_kalender_4phase(y_hist_raw, w_dates, window=56, pakai_hari=True)
            s2_hybrid = 0.5 * s2_sx011 + 0.5 * s2_ma56_dow

            preds_map = {
                "Baseline_Weekly_MA4": baseline_ma4,
                "Baseline_Coverage_MA7_x7": baseline_cov7,
                "Exp1_SARIMAX_MissingAware_7dSum": float(forecast_statespace_horizon(mset["s1_sx"], y_hist_raw, 7).sum()),
                "Exp1_StateSpace_UC_MissingAware_7dSum": float(forecast_statespace_horizon(mset["s1_uc"], y_hist_raw, 7).sum()),
                "Exp2_SARIMAX_STLImp_7dSum": float(forecast_statespace_horizon(mset["s1_sx_stl"], y_hist_imp, 7).sum()),
                "Exp2_StateSpace_UC_STLImp_7dSum": float(forecast_statespace_horizon(mset["s1_uc_stl"], y_hist_imp, 7).sum()),
                "Exp2_ML_Ridge_STLImp_7dRec": float(recursive_ml_forecast(mset["s1_ridge"], w_start, 7, y_buf_curr, False).sum()),
                "Exp2_ML_RandomForest_STLImp_7dRec": float(recursive_ml_forecast(mset["s1_rf"], w_start, 7, y_buf_curr, False).sum()),
                "Direct_Weekly_SARIMAX": max(0.0, dw_sx),
                "Direct_Weekly_UC": max(0.0, dw_uc),
                "Stage2_Exp1_SARIMAX011_Exog_7dSum": float(s2_sx011.sum()),
                "Stage2_Rizu_MA56_Kal4Fase_DOW_7dSum": float(s2_ma56_dow.sum()),
                "Stage2_Hybrid_SARIMAX_MA56_Kal4Fase_7dSum": float(s2_hybrid.sum()),
                "Stage2_Exp1_UC_LLT_Exog_7dSum": float(s2_ucllt.sum()),
                "Stage2_Exp1_Ensemble_SX011_UCLLT_Exog_7dSum": float(s2_ens.sum()),
                "Stage2_Exp2_SARIMAX011_Exog_STLImp_7dSum": float(
                    forecast_statespace_horizon(mset["s2_sx011_stl"], y_hist_imp, 7, ex_hist, ex_fut).sum()
                ),
                "Stage2_Exp2_HGBR_MAE_Exog_7dRec": float(
                    recursive_ml_forecast(mset["s2_hgbr"], w_start, 7, y_buf_curr, True).sum()
                ),
            }
            for model_name, pred_val in preds_map.items():
                records.append(
                    {
                        "split": split_name,
                        "eval_mode": eval_tag,
                        "minggu_mulai": w_start,
                        "model": model_name,
                        "actual": actual,
                        "pred": pred_val,
                    }
                )

    pred_df = pd.DataFrame(records)
    summary_rows: list[dict[str, Any]] = []
    for (split_name, eval_tag, model_name), grp in pred_df.groupby(["split", "eval_mode", "model"], sort=False):
        m = compute_metrics(grp["actual"], grp["pred"])
        summary_rows.append({"split": split_name, "eval_mode": eval_tag, "model": model_name, **m})
    summary_df = pd.DataFrame(summary_rows).sort_values(["split", "mae"]).reset_index(drop=True)
    return summary_df, pred_df


def evaluate_monthly_backtest(
    y_blok1: pd.Series,
    exog_b1: pd.DataFrame,
    bulanan_v1: pd.DataFrame,
    best_sarimax_order: tuple[tuple[int, int, int], tuple[int, int, int, int]],
    best_uc_level: str,
    best_ridge_alpha: float,
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Run expanding-window 1-month-ahead backtest comparing Stage 1 vs Stage 2 on 2025."""
    m_df = bulanan_v1.copy()
    m_df["bulan_dt"] = pd.to_datetime(m_df["bulan_mulai"])
    m_series_df = m_df[(m_df["blok"] == "blok_1") & (m_df["bulan_dt"] >= pd.Timestamp("2023-08-01"))].set_index("bulan_dt")

    order, seasonal_order = best_sarimax_order
    records: list[dict[str, Any]] = []

    for m_start in MONTHLY_EVAL_TARGETS:
        prev_day = m_start - pd.Timedelta(days=1)
        prev_month = (m_start - pd.DateOffset(months=1)).normalize()
        days_in_month = int(m_start.days_in_month)
        m_end = m_start + pd.Timedelta(days=days_in_month - 1)
        actual_m = float(m_series_df.loc[m_start, "omzet"])

        hist_m_complete = m_series_df.loc[:prev_month, "omzet"].dropna()
        b_ma3 = float(hist_m_complete.tail(3).mean())
        b_exp_mean = float(hist_m_complete.mean())

        y_hist_raw = y_blok1.loc[:prev_day]
        ex_hist = exog_b1.loc[:prev_day]
        ex_fut = build_calendar_exog(pd.date_range(m_start, m_end, freq="D"))

        w28 = y_hist_raw.tail(28).dropna()
        b_d28 = float(w28.mean() * days_in_month)

        # Stage 1 models (no exog)
        sx_res = fit_sarimax(y_hist_raw, order, seasonal_order)
        uc_res = fit_uc(y_hist_raw, best_uc_level)
        fc_sx_exp1 = float(np.clip(np.asarray(sx_res.forecast(steps=days_in_month), dtype=float) * SCALE, 0.0, None).sum())
        fc_uc_exp1 = float(np.clip(np.asarray(uc_res.forecast(steps=days_in_month), dtype=float) * SCALE, 0.0, None).sum())

        miss_mask_hist = y_hist_raw.isna()
        y_hist_stl = impute_train_series(y_hist_raw, miss_mask_hist, "stl")
        sx_imp_res = fit_sarimax(y_hist_stl, order, seasonal_order)
        fc_sx_exp2 = float(np.clip(np.asarray(sx_imp_res.forecast(steps=days_in_month), dtype=float) * SCALE, 0.0, None).sum())

        x_hist = build_ml_design_matrix(y_hist_stl.index[28:], y_hist_stl, include_rich=False)
        y_target_hist = y_hist_stl.iloc[28:]
        ridge_pipe = Pipeline([("scaler", StandardScaler()), ("model", Ridge(alpha=best_ridge_alpha, random_state=SEED))])
        ridge_pipe.fit(x_hist, y_target_hist)
        fc_ridge = float(recursive_ml_forecast(ridge_pipe, m_start, days_in_month, y_hist_stl, include_rich=False).sum())

        m_hist_series = m_series_df.loc[:prev_month, "omzet"] / SCALE
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            m_uc_mod = UnobservedComponents(m_hist_series, level="local level")
            m_uc_res = m_uc_mod.fit(disp=False, maxiter=200)
            fc_direct_m = float(max(0.0, float(m_uc_res.forecast(steps=1).iloc[0]) * SCALE))

        # Stage 2 models (+ deterministic Hijri calendar exog)
        s2_sx011 = fit_sarimax(y_hist_raw, (0, 1, 1), (0, 1, 1, 7), exog=ex_hist)
        s2_sx101 = fit_sarimax(y_hist_raw, (1, 0, 1), (0, 1, 1, 7), exog=ex_hist)
        s2_ucllt = fit_uc(y_hist_raw, "local linear trend", exog=ex_hist)
        s2_sx011_stl = fit_sarimax(y_hist_stl, (0, 1, 1), (0, 1, 1, 7), exog=ex_hist)

        m_dates = pd.date_range(m_start, m_end, freq="D")
        fc_s2_sx011 = np.clip(np.asarray(s2_sx011.forecast(steps=days_in_month, exog=ex_fut), dtype=float) * SCALE, 0.0, None)
        fc_s2_sx101 = np.clip(np.asarray(s2_sx101.forecast(steps=days_in_month, exog=ex_fut), dtype=float) * SCALE, 0.0, None)
        fc_s2_ucllt = np.clip(np.asarray(s2_ucllt.forecast(steps=days_in_month, exog=ex_fut), dtype=float) * SCALE, 0.0, None)
        fc_s2_sx011_stl = np.clip(np.asarray(s2_sx011_stl.forecast(steps=days_in_month, exog=ex_fut), dtype=float) * SCALE, 0.0, None)
        fc_s2_ens = 0.5 * fc_s2_sx011 + 0.5 * fc_s2_ucllt
        fc_s2_ma56_dow = predict_ma_kalender_4phase(y_hist_raw, m_dates, window=56, pakai_hari=True)
        fc_s2_hybrid = 0.5 * fc_s2_sx011 + 0.5 * fc_s2_ma56_dow

        x_hist_rich = build_ml_design_matrix(y_hist_stl.index[28:], y_hist_stl, include_rich=True)
        hgbr_pipe = HistGradientBoostingRegressor(
            loss="absolute_error",
            max_depth=3,
            learning_rate=0.05,
            max_iter=120,
            min_samples_leaf=15,
            random_state=SEED,
        )
        hgbr_pipe.fit(x_hist_rich, y_target_hist)
        fc_s2_hgbr = float(recursive_ml_forecast(hgbr_pipe, m_start, days_in_month, y_hist_stl, include_rich=True).sum())

        preds_map = {
            "Baseline_Monthly_ExpandingMean": b_exp_mean,
            "Baseline_Monthly_MA3": b_ma3,
            "Baseline_Daily_MA28_xDays": b_d28,
            "Exp1_SARIMAX_MissingAware_MonthlySum": fc_sx_exp1,
            "Exp1_StateSpace_UC_MissingAware_MonthlySum": fc_uc_exp1,
            "Exp2_SARIMAX_STLImp_MonthlySum": fc_sx_exp2,
            "Exp2_ML_Ridge_STLImp_MonthlyRec": fc_ridge,
            "Direct_Monthly_UC": fc_direct_m,
            "Stage2_Exp1_SARIMAX011_Exog_MonthlySum": float(fc_s2_sx011.sum()),
            "Stage2_Rizu_MA56_Kal4Fase_DOW_MonthlySum": float(fc_s2_ma56_dow.sum()),
            "Stage2_Hybrid_SARIMAX_MA56_Kal4Fase_MonthlySum": float(fc_s2_hybrid.sum()),
            "Stage2_Exp1_SARIMAX101_011_Exog_MonthlySum": float(fc_s2_sx101.sum()),
            "Stage2_Exp1_UC_LLT_Exog_MonthlySum": float(fc_s2_ucllt.sum()),
            "Stage2_Exp1_Ensemble_SX011_UCLLT_Exog_MonthlySum": float(fc_s2_ens.sum()),
            "Stage2_Exp2_SARIMAX011_Exog_STLImp_MonthlySum": float(fc_s2_sx011_stl.sum()),
            "Stage2_Exp2_HGBR_MAE_Exog_MonthlyRec": fc_s2_hgbr,
        }
        for model_name, pred_val in preds_map.items():
            records.append(
                {
                    "bulan_mulai": m_start,
                    "days_in_month": days_in_month,
                    "model": model_name,
                    "actual": actual_m,
                    "pred": pred_val,
                    "abs_err": abs(actual_m - pred_val),
                    "pct_err": abs(actual_m - pred_val) / actual_m * 100.0,
                }
            )

    detail_df = pd.DataFrame(records)
    summary_rows = []
    for model_name, grp in detail_df.groupby("model", sort=False):
        m = compute_metrics(grp["actual"], grp["pred"])
        summary_rows.append({"model": model_name, **m})
    summary_df = pd.DataFrame(summary_rows).sort_values("mae").reset_index(drop=True)
    return summary_df, detail_df


def evaluate_holiday_sensitivity(
    harian: pd.DataFrame,
    best_sarimax_order: tuple[tuple[int, int, int], tuple[int, int, int, int]],
    best_uc_level: str,
) -> pd.DataFrame:
    """Compare Exp 1 performance when libur_tanpa_angka is 0.0 (v1) vs NaN (v0)."""
    b1 = harian[harian["blok"] == "blok_1"].set_index("tanggal")
    order, seasonal_order = best_sarimax_order
    rows: list[dict[str, Any]] = []

    for treatment, col in [("v1_libur_as_0", "omzet"), ("v0_libur_as_NaN", "omzet_raw")]:
        y_full = b1[col]
        y_train = y_full.loc[TRAIN_START:TRAIN_END]
        y_tv = y_full.loc[TRAIN_START:VAL_END]
        y_val_true = y_full.loc[VAL_START:VAL_END]
        y_test_true = y_full.loc[TEST_START:TEST_END]

        ma7 = coverage_aware_ma(y_full, window=7)
        sx_tr = fit_sarimax(y_train, order, seasonal_order)
        sx_tv = fit_sarimax(y_tv, order, seasonal_order)
        uc_tr = fit_uc(y_train, best_uc_level)
        uc_tv = fit_uc(y_tv, best_uc_level)

        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            sx_val_p = sx_tr.apply(y_full / SCALE).fittedvalues.loc[VAL_START:VAL_END] * SCALE
            sx_test_p = sx_tv.apply(y_full / SCALE).fittedvalues.loc[TEST_START:TEST_END] * SCALE
            uc_val_p = uc_tr.apply(y_full / SCALE).fittedvalues.loc[VAL_START:VAL_END] * SCALE
            uc_test_p = uc_tv.apply(y_full / SCALE).fittedvalues.loc[TEST_START:TEST_END] * SCALE

        for split_name, yt, preds in [
            ("Validation", y_val_true, {"Coverage_MA7": ma7.loc[VAL_START:VAL_END], "SARIMAX": sx_val_p, "StateSpace_UC": uc_val_p}),
            ("Test", y_test_true, {"Coverage_MA7": ma7.loc[TEST_START:TEST_END], "SARIMAX": sx_test_p, "StateSpace_UC": uc_test_p}),
        ]:
            for model_name, yp in preds.items():
                m = compute_metrics(yt, yp)
                rows.append({"treatment": treatment, "split": split_name, "model": model_name, **m})

    return pd.DataFrame(rows)


def evaluate_laba_comparison(
    harian: pd.DataFrame,
    mingguan_v1: pd.DataFrame,
    omzet_test_pred: pd.Series,
    best_sarimax_order: tuple[tuple[int, int, int], tuple[int, int, int, int]],
    best_uc_level: str,
    exog_b1: pd.DataFrame,
    s2_sx011_tv: Any,
) -> pd.DataFrame:
    """Compare direct profit forecasting vs margin-derived profit on Daily & true 7d Weekly Test."""
    b1 = harian[harian["blok"] == "blok_1"].set_index("tanggal")
    y_laba = b1["laba"]
    y_omzet = b1["omzet"]

    tv_mask = (b1.index <= VAL_END) & (y_omzet > 0) & y_laba.notna()
    margins_tv = y_laba.loc[tv_mask] / y_omzet.loc[tv_mask]
    median_margin = float(margins_tv.median())
    mean_margin = float(margins_tv.mean())

    order, seasonal_order = best_sarimax_order
    laba_tv = y_laba.loc[TRAIN_START:VAL_END]
    ex_tv = exog_b1.loc[TRAIN_START:VAL_END]
    sx_laba = fit_sarimax(laba_tv, order, seasonal_order)
    s2_sx011_laba = fit_sarimax(laba_tv, (0, 1, 1), (0, 1, 1, 7), exog=ex_tv)
    uc_laba = fit_uc(laba_tv, best_uc_level)
    ma7_laba = coverage_aware_ma(y_laba, window=7)

    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        sx_laba_test = (sx_laba.apply(y_laba / SCALE).fittedvalues.loc[TEST_START:TEST_END] * SCALE).clip(lower=0.0)
        uc_laba_test = (uc_laba.apply(y_laba / SCALE).fittedvalues.loc[TEST_START:TEST_END] * SCALE).clip(lower=0.0)

    y_laba_test_true = y_laba.loc[TEST_START:TEST_END]
    daily_candidates = {
        "Laba_Baseline_Coverage_MA7": ma7_laba.loc[TEST_START:TEST_END],
        "Laba_Direct_SARIMAX": sx_laba_test,
        "Laba_Direct_StateSpace_UC": uc_laba_test,
        f"Laba_Derived_OmzetPred_x_MedianMargin({median_margin*100:.2f}%)": omzet_test_pred * median_margin,
        f"Laba_Derived_OmzetPred_x_MeanMargin({mean_margin*100:.2f}%)": omzet_test_pred * mean_margin,
    }

    daily_rows: list[dict[str, Any]] = []
    for name, yp in daily_candidates.items():
        m = compute_metrics(y_laba_test_true, yp)
        daily_rows.append({"granularity": "Daily_Test", "approach": name, **m})

    w_df = mingguan_v1.copy()
    w_df["minggu_dt"] = pd.to_datetime(w_df["minggu_mulai"])
    w_b1_laba = w_df[w_df["blok"] == "blok_1"].set_index("minggu_dt")["laba"]
    w_test = w_df[(w_df["blok"] == "blok_1") & (w_df["minggu_dt"] >= TEST_START) & (w_df["minggu_dt"] <= TEST_END)]
    w_test = w_test[w_test["laba"].notna()].set_index("minggu_dt")

    weekly_preds: dict[str, list[float]] = {
        "Laba_Weekly_Baseline_MA4": [],
        "Laba_Weekly_Baseline_Coverage_MA7_x7": [],
        "Laba_Direct_SARIMAX_7dSum": [],
        "Laba_Direct_StateSpace_UC_7dSum": [],
        "Laba_Direct_Stage2_SARIMAX011_Exog_7dSum": [],
        f"Laba_Derived_Stage2_Omzet7d_x_MeanMargin({mean_margin*100:.2f}%)": [],
        f"Laba_Derived_Stage2_Omzet7d_x_MedianMargin({median_margin*100:.2f}%)": [],
        f"Laba_Derived_Hybrid7d_x_MeanMargin({mean_margin*100:.2f}%)": [],
        f"Laba_Derived_Hybrid7d_x_MedianMargin({median_margin*100:.2f}%)": [],
    }
    w_trues: list[float] = []

    for ws in w_test.index:
        prev_sun = ws - pd.Timedelta(days=1)
        we = ws + pd.Timedelta(days=6)
        w_dates = pd.date_range(ws, we, freq="D")
        ex_hist = exog_b1.loc[:prev_sun]
        ex_fut = build_calendar_exog(w_dates)

        w_trues.append(float(w_test.loc[ws, "laba"]))
        weekly_preds["Laba_Weekly_Baseline_MA4"].append(float(w_b1_laba.loc[:prev_sun].dropna().tail(4).mean()))
        weekly_preds["Laba_Weekly_Baseline_Coverage_MA7_x7"].append(float(ma7_laba.loc[ws] * 7.0))
        weekly_preds["Laba_Direct_SARIMAX_7dSum"].append(
            float(forecast_statespace_horizon(sx_laba, y_laba.loc[:prev_sun], 7).sum())
        )
        weekly_preds["Laba_Direct_StateSpace_UC_7dSum"].append(
            float(forecast_statespace_horizon(uc_laba, y_laba.loc[:prev_sun], 7).sum())
        )
        weekly_preds["Laba_Direct_Stage2_SARIMAX011_Exog_7dSum"].append(
            float(forecast_statespace_horizon(s2_sx011_laba, y_laba.loc[:prev_sun], 7, ex_hist, ex_fut).sum())
        )
        fc_omz_sx_arr = forecast_statespace_horizon(s2_sx011_tv, y_omzet.loc[:prev_sun], 7, ex_hist, ex_fut)
        fc_omz_ma_arr = predict_ma_kalender_4phase(y_omzet.loc[:prev_sun], w_dates, window=56, pakai_hari=True)
        fc_omz_7d = float(fc_omz_sx_arr.sum())
        fc_omz_hybrid_7d = float((0.5 * fc_omz_sx_arr + 0.5 * fc_omz_ma_arr).sum())
        weekly_preds[f"Laba_Derived_Stage2_Omzet7d_x_MeanMargin({mean_margin*100:.2f}%)"].append(fc_omz_7d * mean_margin)
        weekly_preds[f"Laba_Derived_Stage2_Omzet7d_x_MedianMargin({median_margin*100:.2f}%)"].append(fc_omz_7d * median_margin)
        weekly_preds[f"Laba_Derived_Hybrid7d_x_MeanMargin({mean_margin*100:.2f}%)"].append(fc_omz_hybrid_7d * mean_margin)
        weekly_preds[f"Laba_Derived_Hybrid7d_x_MedianMargin({median_margin*100:.2f}%)"].append(fc_omz_hybrid_7d * median_margin)

    weekly_rows: list[dict[str, Any]] = []
    for name, w_preds in weekly_preds.items():
        m = compute_metrics(w_trues, w_preds)
        weekly_rows.append({"granularity": "Weekly_Test_9w", "approach": name, **m})

    daily_df = pd.DataFrame(daily_rows).sort_values("mae").reset_index(drop=True)
    weekly_df = pd.DataFrame(weekly_rows).sort_values("mae").reset_index(drop=True)
    return pd.concat([daily_df, weekly_df], ignore_index=True)


def evaluate_blok3_oot(
    harian: pd.DataFrame,
    y_blok1_stl: pd.Series,
    exog_all: pd.DataFrame,
    best_sarimax_order: tuple[tuple[int, int, int], tuple[int, int, int, int]],
    best_uc_level: str,
    best_ridge_alpha: float,
) -> pd.DataFrame:
    """Evaluate models trained on full Blok 1 causally on Blok 3 (with Blok 2 left NaN)."""
    df = harian.set_index("tanggal")
    y_all = df["omzet"]
    y_b1 = y_all.loc[TRAIN_START:TEST_END]
    ex_b1 = exog_all.loc[TRAIN_START:TEST_END]
    y_b3_true = y_all.loc[BLOK3_START:BLOK3_END]

    order, seasonal_order = best_sarimax_order
    sx_b1 = fit_sarimax(y_b1, order, seasonal_order)
    uc_b1 = fit_uc(y_b1, best_uc_level)
    sx_imp_b1 = fit_sarimax(y_blok1_stl, order, seasonal_order)
    s2_sx011_b1 = fit_sarimax(y_b1, (0, 1, 1), (0, 1, 1, 7), exog=ex_b1)

    x_b1 = build_ml_design_matrix(y_blok1_stl.index[28:], y_blok1_stl, include_rich=False)
    ridge_b1 = Pipeline([("scaler", StandardScaler()), ("model", Ridge(alpha=best_ridge_alpha, random_state=SEED))])
    ridge_b1.fit(x_b1, y_blok1_stl.iloc[28:])

    ma7_all = coverage_aware_ma(y_all, window=7)
    y_buf_all = build_causal_history_buffer(y_all, y_blok1_stl, TEST_END)
    x_b3 = build_ml_design_matrix(y_b3_true.index, y_buf_all, include_rich=False)
    ridge_b3_pred = pd.Series(np.clip(ridge_b1.predict(x_b3), 0.0, None), index=y_b3_true.index)

    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        sx_b3_pred = (sx_b1.apply(y_all / SCALE).fittedvalues.loc[BLOK3_START:BLOK3_END] * SCALE).clip(lower=0.0)
        uc_b3_pred = (uc_b1.apply(y_all / SCALE).fittedvalues.loc[BLOK3_START:BLOK3_END] * SCALE).clip(lower=0.0)
        s2_sx011_b3 = (s2_sx011_b1.apply(y_all / SCALE, exog=exog_all).fittedvalues.loc[BLOK3_START:BLOK3_END] * SCALE).clip(lower=0.0)
        y_all_imp_b1 = y_all.copy()
        y_all_imp_b1.loc[TRAIN_START:TEST_END] = y_blok1_stl
        sx_imp_b3_pred = (sx_imp_b1.apply(y_all_imp_b1 / SCALE).fittedvalues.loc[BLOK3_START:BLOK3_END] * SCALE).clip(lower=0.0)

    ma56_b3_pred = compute_daily_ma56_cal4_series(y_all, y_b3_true.index)
    hybrid_b3_pred = 0.5 * s2_sx011_b3 + 0.5 * ma56_b3_pred

    candidates = {
        "Exp1_Baseline_Coverage_MA7": ma7_all.loc[BLOK3_START:BLOK3_END],
        "Exp1_StateSpace_UC_MissingAware": uc_b3_pred,
        "Exp1_SARIMAX_MissingAware": sx_b3_pred,
        "Stage2_Exp1_SARIMAX011_Exog": s2_sx011_b3,
        "Stage2_Rizu_MA56_Kal4Fase_DOW": ma56_b3_pred,
        "Stage2_Hybrid_SARIMAX_MA56_Kal4Fase": hybrid_b3_pred,
        "Exp2_SARIMAX_STLImp": sx_imp_b3_pred,
        "Exp2_ML_Ridge_STLImp": ridge_b3_pred,
    }
    rows = []
    for name, yp in candidates.items():
        m = compute_metrics(y_b3_true, yp)
        rows.append({"blok": "blok_3_oot_62days", "model": name, **m})
    return pd.DataFrame(rows).sort_values("mae").reset_index(drop=True)


def generate_figures(
    harian: pd.DataFrame,
    mingguan: pd.DataFrame,
    bulanan: pd.DataFrame,
    val_preds: dict[str, pd.Series],
    test_preds: dict[str, pd.Series],
    weekly_summary: pd.DataFrame,
    monthly_summary: pd.DataFrame,
    monthly_detail: pd.DataFrame,
    best_model_name: str,
    best_test_series: pd.Series,
) -> None:
    """Create all 8 analytical & experimental PNG visualizations."""
    OUT_FIGS.mkdir(parents=True, exist_ok=True)
    df = harian.set_index("tanggal")
    b1 = df[df["blok"] == "blok_1"]

    # 1. Timeline 3 Blok Omzet Harian
    fig, ax = plt.subplots(figsize=(14, 4.8))
    ax.axvspan(TRAIN_START, TEST_END, color="#e8f4f8", alpha=0.7, label="Blok 1 (98,8% lengkap: Train/Val/Test)")
    ax.axvspan(pd.Timestamp("2025-10-13"), pd.Timestamp("2026-05-24"), color="#fdecea", alpha=0.8, label="Blok 2 (100% kosong, tidak diimputasi)")
    ax.axvspan(BLOK3_START, BLOK3_END, color="#fff8e1", alpha=0.8, label="Blok 3 (Parsial 40,3% omzet)")

    ax.plot(df.index, df["omzet"] / SCALE, color="#1f77b4", lw=0.9, alpha=0.75, label="Omzet Harian (Rp Juta)")
    roll28 = (df["omzet"] / SCALE).rolling(28, min_periods=7).mean()
    ax.plot(df.index, roll28, color="#0d3b66", lw=2.0, label="Rata-rata Bergerak 28 Hari")

    libur_pts = df[df["is_libur"] == 1]
    ax.scatter(libur_pts.index, libur_pts["omzet"] / SCALE, color="#2ca02c", s=22, zorder=5, label=f"Libur Resmi = 0 ({len(libur_pts)} hari)")
    ax.axvline(VAL_START, color="#555555", ls="--", lw=1)
    ax.axvline(TEST_START, color="#222222", ls="--", lw=1)
    ax.text(VAL_START + pd.Timedelta(days=4), 22.3, "Val", fontsize=9, fontweight="bold", color="#444444")
    ax.text(TEST_START + pd.Timedelta(days=4), 22.3, "Test", fontsize=9, fontweight="bold", color="#111111")

    ax.set_title("Timeline Omzet Harian Sony Snack (31 Jul 2023 – 25 Okt 2026) & Pembagian 3 Blok")
    ax.set_ylabel("Omzet (Rp Juta)")
    ax.set_ylim(-0.8, 26.2)
    ax.xaxis.set_major_locator(mdates.MonthLocator(interval=3))
    ax.xaxis.set_major_formatter(mdates.DateFormatter("%b %Y"))
    fig.autofmt_xdate()
    ax.legend(loc="upper right", ncol=2, frameon=True)
    fig.tight_layout()
    fig.savefig(OUT_FIGS / "01_timeline_3blok_omzet.png")
    plt.close(fig)

    # 2. Pola Hari (Day-of-Week) & Tren Bulanan Blok 1
    fig, axes = plt.subplots(1, 2, figsize=(14, 5.2))
    b1_plot = b1[b1["omzet"].notna()].copy()
    b1_plot["omzet_jt"] = b1_plot["omzet"] / SCALE
    sns.boxplot(data=b1_plot, x="hari", y="omzet_jt", hue="hari", order=DOW_LABELS, palette="Blues", legend=False, ax=axes[0], showfliers=True)
    means_dow = b1_plot.groupby("hari")["omzet_jt"].mean().reindex(DOW_LABELS)
    axes[0].plot(range(7), means_dow.values, color="#d62728", marker="o", lw=1.8, label="Rata-rata per Hari")
    axes[0].set_title("Pola Penjualan per Hari (Blok 1)")
    axes[0].set_xlabel("Hari")
    axes[0].set_ylabel("Omzet Harian (Rp Juta)")
    axes[0].legend(loc="upper left")

    m_b1 = bulanan[(bulanan["blok"] == "blok_1") & (bulanan["bulan_mulai"] >= "2023-08-01")].copy()
    m_b1["bulan_dt"] = pd.to_datetime(m_b1["bulan_mulai"])
    m_b1["omzet_obs_jt"] = m_b1["omzet_teramati"] / SCALE
    colors_m = ["#1f77b4" if pd.notna(v) else "#aec7e8" for v in m_b1["omzet"]]
    axes[1].bar(m_b1["bulan_dt"], m_b1["omzet_obs_jt"], width=20, color=colors_m, edgecolor="#0d3b66", linewidth=0.5)
    axes[1].annotate(
        "Ramadhan/Lebaran 2024",
        xy=(pd.Timestamp("2024-03-15"), 176),
        xytext=(pd.Timestamp("2024-03-15"), 238),
        ha="center",
        bbox=dict(boxstyle="round,pad=0.25", fc="white", ec="#d62728", alpha=0.95),
        arrowprops=dict(arrowstyle="->", color="#d62728", lw=1.2),
        fontsize=8.2,
        color="#d62728",
        fontweight="bold",
    )
    axes[1].annotate(
        "Ramadhan/Lebaran 2025",
        xy=(pd.Timestamp("2025-03-01"), 135),
        xytext=(pd.Timestamp("2025-03-01"), 195),
        ha="center",
        bbox=dict(boxstyle="round,pad=0.25", fc="white", ec="#d62728", alpha=0.95),
        arrowprops=dict(arrowstyle="->", color="#d62728", lw=1.2),
        fontsize=8.2,
        color="#d62728",
        fontweight="bold",
    )
    axes[1].set_title("Tren Omzet Bulanan Blok 1 (Biru Tua = Bulan Lengkap)")
    axes[1].set_xlabel("Bulan")
    axes[1].set_ylabel("Total Omzet Bulanan (Rp Juta)")
    axes[1].xaxis.set_major_locator(mdates.MonthLocator(interval=3))
    axes[1].xaxis.set_major_formatter(mdates.DateFormatter("%b %y"))
    plt.setp(axes[1].get_xticklabels(), rotation=35, ha="right")
    fig.tight_layout()
    fig.savefig(OUT_FIGS / "02_eda_dayofweek_dan_bulanan.png")
    plt.close(fig)

    # 3. Distribusi Omzet, Margin Harian, & Outlier
    pos_df = df[(df["omzet"] > 0) & df["laba"].notna()].copy()
    pos_df["margin_pct"] = pos_df["laba"] / pos_df["omzet"] * 100.0
    fig, axes = plt.subplots(1, 2, figsize=(13.5, 4.8))
    sns.histplot(pos_df["omzet"] / SCALE, bins=30, kde=True, color="#1f77b4", ax=axes[0])
    axes[0].axvline((pos_df["omzet"] / SCALE).median(), color="#d62728", ls="--", label=f"Median: Rp {(pos_df['omzet']/SCALE).median():.2f} jt")
    axes[0].set_title("Distribusi Omzet Harian (Hari Operasional > 0)")
    axes[0].set_xlabel("Omzet (Rp Juta)")
    axes[0].set_ylabel("Frekuensi (Hari)")
    axes[0].legend()

    axes[1].scatter(pos_df.index, pos_df["margin_pct"], s=14, alpha=0.6, color="#2ca02c", label="Margin Harian (%)")
    axes[1].axhline(pos_df["margin_pct"].median(), color="#0d3b66", ls="--", lw=1.5, label=f"Median Margin: {pos_df['margin_pct'].median():.2f}%")
    low_m = pos_df.loc[pos_df["margin_pct"].idxmin()]
    axes[1].scatter([low_m.name], [low_m["margin_pct"]], color="#d62728", s=65, zorder=5, label=f"Outlier {low_m.name.strftime('%Y-%m-%d')} ({low_m['margin_pct']:.2f}%)")
    axes[1].set_title("Stabilitas Rasio Laba/Omzet (Margin Harian)")
    axes[1].set_xlabel("Tanggal")
    axes[1].set_ylabel("Margin (%)")
    axes[1].xaxis.set_major_locator(mdates.MonthLocator(interval=6))
    axes[1].xaxis.set_major_formatter(mdates.DateFormatter("%b %Y"))
    axes[1].legend(loc="lower left")
    fig.tight_layout()
    fig.savefig(OUT_FIGS / "03_eda_margin_dan_outlier.png")
    plt.close(fig)

    # 4. Dekomposisi STL Blok 1 & ACF/PACF
    y_b1_cont = (b1["omzet"] / SCALE).interpolate(method="time")
    stl_fit = STL(y_b1_cont, period=7, robust=True).fit()
    fig, axes = plt.subplots(2, 2, figsize=(14, 7.5))
    axes[0, 0].plot(y_b1_cont.index, stl_fit.trend, color="#0d3b66", lw=1.8)
    axes[0, 0].set_title("Komponen Tren STL (Blok 1)")
    axes[0, 0].set_ylabel("Omzet (Rp Juta)")
    axes[0, 0].xaxis.set_major_locator(mdates.MonthLocator(interval=4))
    axes[0, 0].xaxis.set_major_formatter(mdates.DateFormatter("%b %y"))

    axes[0, 1].plot(y_b1_cont.index[-56:], stl_fit.seasonal[-56:], color="#2ca02c", lw=1.6)
    axes[0, 1].set_title("Komponen Musiman Mingguan STL (8 Minggu Terakhir Blok 1)")
    axes[0, 1].set_ylabel("Efek Musiman (Rp Juta)")
    axes[0, 1].xaxis.set_major_locator(mdates.WeekdayLocator(interval=2))
    axes[0, 1].xaxis.set_major_formatter(mdates.DateFormatter("%d %b"))

    plot_acf(y_b1_cont, lags=35, ax=axes[1, 0], title="ACF Omzet Harian (Blok 1: Puncak Lag 7, 14, 21, 28)")
    plot_pacf(y_b1_cont, lags=35, ax=axes[1, 1], method="ywm", title="PACF Omzet Harian (Blok 1)")
    fig.tight_layout()
    fig.savefig(OUT_FIGS / "04_eda_acf_pacf_stl.png")
    plt.close(fig)

    # 5. Actual vs Pred Daily (Validation & Test: Stage 1, Stage 2, & Hybrid)
    fig, axes = plt.subplots(2, 1, figsize=(14, 7.2))
    y_val = b1.loc[VAL_START:VAL_END, "omzet"] / SCALE
    axes[0].plot(y_val.index, y_val.values, color="#111111", lw=1.8, marker="o", markersize=3, label="Aktual")
    for label, s, color, ls in [
        ("Exp1: Coverage MA-7", val_preds["Exp1_Baseline_Coverage_MA7"], "#7f7f7f", ":"),
        ("Stage1 Exp1: SARIMAX", val_preds["Exp1_SARIMAX_MissingAware"], "#1f77b4", "-."),
        ("Stage2 Exp1: SARIMAX(011)+Exog", val_preds["Stage2_Exp1_SARIMAX011_Exog"], "#2ca02c", "--"),
        ("Stage2 Hybrid: SARIMAX+MA56", val_preds["Stage2_Hybrid_SARIMAX_MA56_Kal4Fase"], "#e67e22", "-"),
    ]:
        axes[0].plot(s.index, s.values / SCALE, color=color, ls=ls, lw=1.5, label=label)
    axes[0].set_title("Evaluasi Harian 1-Step-Ahead: Validation (28 Apr - 20 Jul 2025)")
    axes[0].set_ylabel("Omzet (Rp Juta)")
    axes[0].legend(loc="upper right", ncol=2, fontsize=8.3)

    y_test = b1.loc[TEST_START:TEST_END, "omzet"] / SCALE
    axes[1].plot(y_test.index, y_test.values, color="#111111", lw=1.8, marker="o", markersize=3, label="Aktual (NaN = gap)")
    for label, s, color, ls in [
        ("Exp1: Coverage MA-7", test_preds["Exp1_Baseline_Coverage_MA7"], "#7f7f7f", ":"),
        ("Stage1 Exp1: SARIMAX", test_preds["Exp1_SARIMAX_MissingAware (Retrain Train+Val)"], "#1f77b4", "-."),
        ("Stage2 Exp1: SARIMAX(011)+Exog", test_preds["Stage2_Exp1_SARIMAX011_Exog (Retrain Train+Val)"], "#2ca02c", "--"),
        ("Stage2 Hybrid: SARIMAX+MA56", test_preds["Stage2_Hybrid_SARIMAX_MA56_Kal4Fase (Retrain Train+Val)"], "#e67e22", "-"),
    ]:
        axes[1].plot(s.index, s.values / SCALE, color=color, ls=ls, lw=1.5, label=label)
    axes[1].set_title("Evaluasi Harian 1-Step-Ahead: Test Holdout (21 Jul - 12 Okt 2025)")
    axes[1].set_ylabel("Omzet (Rp Juta)")
    axes[1].legend(loc="upper right", ncol=2, fontsize=8.3)
    fig.tight_layout()
    fig.savefig(OUT_FIGS / "05_exp_daily_actual_vs_pred_val_test.png")
    plt.close(fig)

    # 6. Weekly & Monthly MVP Comparison (Stage 1 + Stage 2)
    fig, axes = plt.subplots(1, 2, figsize=(16.5, 6.4))
    w_test_sum = weekly_summary[weekly_summary["split"] == "Test"].sort_values("mae").copy()
    w_test_sum["mae_jt"] = w_test_sum["mae"] / SCALE
    sns.barplot(data=w_test_sum, y="model", x="mae_jt", hue="model", palette="viridis", legend=False, ax=axes[0])
    axes[0].set_title("MAE Mingguan (Test 9 Minggu Lengkap)")
    axes[0].set_xlabel("MAE Mingguan (Rp Juta)")
    axes[0].set_ylabel("")

    m_sum_sorted = monthly_summary.sort_values("mae").copy()
    m_sum_sorted["mae_jt"] = m_sum_sorted["mae"] / SCALE
    sns.barplot(data=m_sum_sorted, y="model", x="mae_jt", hue="model", palette="magma", legend=False, ax=axes[1])
    axes[1].set_title("MAE Bulanan (Backtest 7 Bulan 2025)")
    axes[1].set_xlabel("MAE Bulanan (Rp Juta)")
    axes[1].set_ylabel("")
    fig.tight_layout()
    fig.savefig(OUT_FIGS / "06_exp_weekly_monthly_comparison.png")
    plt.close(fig)

    # 7. Residual Diagnostics for Best Test Model
    resids = (b1.loc[TEST_START:TEST_END, "omzet"] - best_test_series).dropna() / SCALE
    fig, axes = plt.subplots(1, 2, figsize=(13.5, 4.6))
    axes[0].plot(resids.index, resids.values, marker="o", markersize=4, lw=1.0, color="#1f77b4")
    axes[0].axhline(0.0, color="#d62728", ls="--")
    axes[0].set_title("Residual Harian Test vs Waktu (Stage2 Hybrid)", fontsize=12)
    axes[0].set_ylabel("Residual (Rp Juta)")
    axes[0].xaxis.set_major_locator(mdates.WeekdayLocator(interval=2))
    axes[0].xaxis.set_major_formatter(mdates.DateFormatter("%d %b"))

    sns.histplot(resids.values, bins=16, kde=True, color="#2ca02c", ax=axes[1])
    axes[1].axvline(0.0, color="#d62728", ls="--")
    axes[1].set_title(f"Distribusi Residual Test (Mean={resids.mean():.2f} jt, Std={resids.std():.2f} jt)")
    axes[1].set_xlabel("Residual (Rp Juta)")
    fig.tight_layout()
    fig.savefig(OUT_FIGS / "07_residual_diagnostics.png")
    plt.close(fig)

    # 8. Stage 1 vs Stage 2 Hybrid Impact (Monthly WAPE & Actual vs Pred per Month)
    fig, axes = plt.subplots(1, 2, figsize=(16.5, 5.6), gridspec_kw={"width_ratios": [1.05, 1.15]})
    focus_models = [
        "Baseline_Monthly_ExpandingMean",
        "Baseline_Monthly_MA3",
        "Baseline_Daily_MA28_xDays",
        "Exp1_StateSpace_UC_MissingAware_MonthlySum",
        "Exp1_SARIMAX_MissingAware_MonthlySum",
        "Stage2_Exp1_UC_LLT_Exog_MonthlySum",
        "Stage2_Exp1_Ensemble_SX011_UCLLT_Exog_MonthlySum",
        "Stage2_Rizu_MA56_Kal4Fase_DOW_MonthlySum",
        "Stage2_Exp1_SARIMAX011_Exog_MonthlySum",
        "Stage2_Hybrid_SARIMAX_MA56_Kal4Fase_MonthlySum",
    ]
    m_focus = monthly_summary[monthly_summary["model"].isin(focus_models)].sort_values("wape_pct").copy()
    colors_bar = [
        "#e67e22" if "Hybrid" in nm else ("#2ca02c" if "Stage2" in nm else ("#1f77b4" if "Exp1" in nm else "#999999"))
        for nm in m_focus["model"]
    ]
    axes[0].barh(m_focus["model"], m_focus["wape_pct"], color=colors_bar)
    axes[0].invert_yaxis()
    axes[0].set_title("Dampak Stage 2 Hybrid (Oranye) vs Stage 2 (Hijau) vs Stage 1")
    axes[0].set_xlabel("WAPE Bulanan (%) - Makin Kecil Makin Baik")
    for idx_b, val_w in enumerate(m_focus["wape_pct"]):
        axes[0].text(val_w + 0.4, idx_b, f"{val_w:.2f}%", va="center", fontsize=8.5, fontweight="bold")
    axes[0].set_xlim(0, m_focus["wape_pct"].max() + 5.5)

    piv = monthly_detail.pivot(index="bulan_mulai", columns="model", values="pred") / SCALE
    act_m = monthly_detail.groupby("bulan_mulai")["actual"].first() / SCALE
    x_lbl = [d.strftime("%b %Y") for d in act_m.index]
    axes[1].plot(x_lbl, act_m.values, color="#111111", lw=2.3, marker="o", label="Aktual")
    axes[1].plot(x_lbl, piv["Exp1_SARIMAX_MissingAware_MonthlySum"].loc[act_m.index].values, color="#1f77b4", ls="--", marker="s", lw=1.5, label="Stage 1: SARIMAX (Tanpa Exog)")
    axes[1].plot(x_lbl, piv["Stage2_Exp1_SARIMAX011_Exog_MonthlySum"].loc[act_m.index].values, color="#2ca02c", ls="-.", marker="^", lw=1.7, label="Stage 2: SARIMAX011 + Exog")
    axes[1].plot(x_lbl, piv["Stage2_Hybrid_SARIMAX_MA56_Kal4Fase_MonthlySum"].loc[act_m.index].values, color="#e67e22", ls="-", marker="D", lw=2.2, label="Stage 2 Hybrid: SARIMAX + MA56 Kal4Fase")
    axes[1].set_title("Prediksi Bulanan 2025: Stage 1 vs Stage 2 Hybrid")
    axes[1].set_ylabel("Total Omzet Bulanan (Rp Juta)")
    plt.setp(axes[1].get_xticklabels(), rotation=25, ha="right")
    axes[1].legend(loc="lower right", fontsize=8.2)
    fig.tight_layout()
    fig.savefig(OUT_FIGS / "08_stage1_vs_stage2_tuning_impact.png")
    plt.close(fig)


def main() -> None:
    """Execute Stage 1 + Stage 2 pipeline and save tables, figures, and lightweight params."""
    OUT_TABLES.mkdir(parents=True, exist_ok=True)
    OUT_FIGS.mkdir(parents=True, exist_ok=True)
    OUT_MODELS.mkdir(parents=True, exist_ok=True)
    setup_plot_style()

    # Remove legacy bloated joblib file if present
    old_joblib = OUT_MODELS / "best_forecast_model.joblib"
    if old_joblib.exists():
        old_joblib.unlink()

    harian = pd.read_csv(PROC_DIR / "harian_v1.csv", parse_dates=["tanggal"])
    mingguan = pd.read_csv(PROC_DIR / "mingguan_v1.csv")
    bulanan = pd.read_csv(PROC_DIR / "bulanan_v1.csv")

    eda_tests = run_eda_statistical_tests(harian)
    eda_tests.to_csv(OUT_TABLES / "eda_statistical_tests.csv", index=False)

    df_all = harian.set_index("tanggal")
    exog_all = build_calendar_exog(df_all.index)
    b1 = df_all[df_all["blok"] == "blok_1"]
    y_blok1 = b1["omzet"]
    exog_b1 = exog_all.loc[b1.index]

    y_train = y_blok1.loc[TRAIN_START:TRAIN_END]
    y_tv = y_blok1.loc[TRAIN_START:VAL_END]
    ex_train = exog_b1.loc[TRAIN_START:TRAIN_END]
    ex_tv = exog_b1.loc[TRAIN_START:VAL_END]
    y_val_true = y_blok1.loc[VAL_START:VAL_END]
    y_test_true = y_blok1.loc[TEST_START:TEST_END]

    # Stage 1 Baselines
    ma7_full = coverage_aware_ma(y_blok1, window=7)
    snaive_full = seasonal_naive_7(y_blok1, ma7_full)

    # Stage 1 Grid Selection on Validation
    sarimax_candidates = [
        ((1, 0, 1), (1, 1, 1, 7)),
        ((0, 1, 1), (0, 1, 1, 7)),
        ((1, 1, 1), (1, 0, 1, 7)),
        ((1, 0, 0), (1, 1, 1, 7)),
    ]
    sarimax_grid_rows = []
    best_sx_order = sarimax_candidates[0]
    best_sx_val_mae = float("inf")
    best_sx_train_res = None
    for order, s_order in sarimax_candidates:
        res_tr = fit_sarimax(y_train, order, s_order)
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            p_val = (res_tr.apply(y_blok1 / SCALE).fittedvalues.loc[VAL_START:VAL_END] * SCALE).clip(lower=0.0)
        m = compute_metrics(y_val_true, p_val)
        sarimax_grid_rows.append({"order": str(order), "seasonal_order": str(s_order), **m})
        if m["mae"] < best_sx_val_mae:
            best_sx_val_mae = m["mae"]
            best_sx_order = (order, s_order)
            best_sx_train_res = res_tr

    uc_candidates = ["local linear trend", "local level"]
    best_uc_level = uc_candidates[0]
    best_uc_val_mae = float("inf")
    best_uc_train_res = None
    for lvl in uc_candidates:
        res_tr = fit_uc(y_train, lvl)
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            p_val = (res_tr.apply(y_blok1 / SCALE).fittedvalues.loc[VAL_START:VAL_END] * SCALE).clip(lower=0.0)
        m = compute_metrics(y_val_true, p_val)
        if m["mae"] < best_uc_val_mae:
            best_uc_val_mae = m["mae"]
            best_uc_level = lvl
            best_uc_train_res = res_tr

    sx_tv_res = fit_sarimax(y_tv, best_sx_order[0], best_sx_order[1])
    uc_tv_res = fit_uc(y_tv, best_uc_level)

    # Experiment 2 Imputation (strictly Train / Train+Val)
    miss_train_mask = b1.loc[TRAIN_START:TRAIN_END, "is_missing_non_libur"] == 1
    y_train_kalman = impute_train_series(y_train, miss_train_mask, "kalman")
    y_train_stl = impute_train_series(y_train, miss_train_mask, "stl")
    y_train_linear = impute_train_series(y_train, miss_train_mask, "linear")

    miss_tv_mask = b1.loc[TRAIN_START:VAL_END, "is_missing_non_libur"] == 1
    y_tv_kalman = impute_train_series(y_tv, miss_tv_mask, "kalman")
    y_tv_stl = impute_train_series(y_tv, miss_tv_mask, "stl")
    y_tv_linear = impute_train_series(y_tv, miss_tv_mask, "linear")

    sx_imp_kalman_tr = fit_sarimax(y_train_kalman, best_sx_order[0], best_sx_order[1])
    sx_imp_stl_tr = fit_sarimax(y_train_stl, best_sx_order[0], best_sx_order[1])
    sx_imp_lin_tr = fit_sarimax(y_train_linear, best_sx_order[0], best_sx_order[1])
    uc_imp_kalman_tr = fit_uc(y_train_kalman, best_uc_level)
    uc_imp_stl_tr = fit_uc(y_train_stl, best_uc_level)

    sx_imp_kalman_tv = fit_sarimax(y_tv_kalman, best_sx_order[0], best_sx_order[1])
    sx_imp_stl_tv = fit_sarimax(y_tv_stl, best_sx_order[0], best_sx_order[1])
    sx_imp_lin_tv = fit_sarimax(y_tv_linear, best_sx_order[0], best_sx_order[1])
    uc_imp_kalman_tv = fit_uc(y_tv_kalman, best_uc_level)
    uc_imp_stl_tv = fit_uc(y_tv_stl, best_uc_level)

    # Stage 1 ML Models (Ridge & RandomForest)
    y_buf_train = build_causal_history_buffer(y_blok1, y_train_stl, TRAIN_END)
    y_buf_tv = build_causal_history_buffer(y_blok1, y_tv_stl, VAL_END)

    train_ml_idx = y_train_stl.index[28:]
    val_idx = y_val_true.index
    test_idx = y_test_true.index

    X_train_ml = build_ml_design_matrix(train_ml_idx, y_buf_train, include_rich=False)
    y_train_ml = y_train_stl.loc[train_ml_idx]
    X_val_ml = build_ml_design_matrix(val_idx, y_buf_train, include_rich=False)
    X_test_ml_tr = build_ml_design_matrix(test_idx, y_buf_train, include_rich=False)

    best_ridge_alpha = 10.0
    best_ridge_val_mae = float("inf")
    best_ridge_tr = None
    for alpha in (0.1, 1.0, 10.0, 50.0, 100.0):
        pipe = Pipeline([("scaler", StandardScaler()), ("model", Ridge(alpha=alpha, random_state=SEED))])
        pipe.fit(X_train_ml, y_train_ml)
        m = compute_metrics(y_val_true, np.clip(pipe.predict(X_val_ml), 0.0, None))
        if m["mae"] < best_ridge_val_mae:
            best_ridge_val_mae = m["mae"]
            best_ridge_alpha = alpha
            best_ridge_tr = pipe

    best_rf_cfg = (6, 5)
    best_rf_val_mae = float("inf")
    best_rf_tr = None
    for md in (4, 6, 8):
        for msl in (3, 5, 10):
            rf = RandomForestRegressor(n_estimators=300, max_depth=md, min_samples_leaf=msl, random_state=SEED, n_jobs=-1)
            rf.fit(X_train_ml, y_train_ml)
            m = compute_metrics(y_val_true, np.clip(rf.predict(X_val_ml), 0.0, None))
            if m["mae"] < best_rf_val_mae:
                best_rf_val_mae = m["mae"]
                best_rf_cfg = (md, msl)
                best_rf_tr = rf

    tv_ml_idx = y_tv_stl.index[28:]
    X_tv_ml = build_ml_design_matrix(tv_ml_idx, y_buf_tv, include_rich=False)
    y_tv_ml = y_tv_stl.loc[tv_ml_idx]
    X_test_ml_tv = build_ml_design_matrix(test_idx, y_buf_tv, include_rich=False)

    ridge_tv = Pipeline([("scaler", StandardScaler()), ("model", Ridge(alpha=best_ridge_alpha, random_state=SEED))])
    ridge_tv.fit(X_tv_ml, y_tv_ml)
    rf_tv = RandomForestRegressor(n_estimators=300, max_depth=best_rf_cfg[0], min_samples_leaf=best_rf_cfg[1], random_state=SEED, n_jobs=-1)
    rf_tv.fit(X_tv_ml, y_tv_ml)

    # Stage 2 Models (+ Deterministic Calendar Exogenous Features & L1 HGBR)
    s2_sx011_tr = fit_sarimax(y_train, (0, 1, 1), (0, 1, 1, 7), exog=ex_train)
    s2_sx101_011_tr = fit_sarimax(y_train, (1, 0, 1), (0, 1, 1, 7), exog=ex_train)
    s2_ucllt_tr = fit_uc(y_train, "local linear trend", exog=ex_train)
    s2_sx011_stl_tr = fit_sarimax(y_train_stl, (0, 1, 1), (0, 1, 1, 7), exog=ex_train)
    s2_sx011_kal_tr = fit_sarimax(y_train_kalman, (0, 1, 1), (0, 1, 1, 7), exog=ex_train)

    s2_sx011_tv = fit_sarimax(y_tv, (0, 1, 1), (0, 1, 1, 7), exog=ex_tv)
    s2_sx101_011_tv = fit_sarimax(y_tv, (1, 0, 1), (0, 1, 1, 7), exog=ex_tv)
    s2_ucllt_tv = fit_uc(y_tv, "local linear trend", exog=ex_tv)
    s2_sx011_stl_tv = fit_sarimax(y_tv_stl, (0, 1, 1), (0, 1, 1, 7), exog=ex_tv)
    s2_sx011_kal_tv = fit_sarimax(y_tv_kalman, (0, 1, 1), (0, 1, 1, 7), exog=ex_tv)

    X_tr_rich = build_ml_design_matrix(train_ml_idx, y_buf_train, include_rich=True)
    X_val_rich = build_ml_design_matrix(val_idx, y_buf_train, include_rich=True)
    X_test_rich_tr = build_ml_design_matrix(test_idx, y_buf_train, include_rich=True)
    X_tv_rich = build_ml_design_matrix(tv_ml_idx, y_buf_tv, include_rich=True)
    X_test_rich_tv = build_ml_design_matrix(test_idx, y_buf_tv, include_rich=True)

    s2_hgbr_tr = HistGradientBoostingRegressor(
        loss="absolute_error", max_depth=3, learning_rate=0.05, max_iter=120, min_samples_leaf=15, random_state=SEED
    ).fit(X_tr_rich, y_train_ml)
    s2_hgbr_tv = HistGradientBoostingRegressor(
        loss="absolute_error", max_depth=3, learning_rate=0.05, max_iter=120, min_samples_leaf=15, random_state=SEED
    ).fit(X_tv_rich, y_tv_ml)

    # Transform Ablation Table
    ablation_df = run_transform_ablation(y_blok1, exog_b1, y_val_true)
    ablation_df.to_csv(OUT_TABLES / "exp_transform_ablation.csv", index=False)

    def _apply_blok1(res: Any, imp_train: pd.Series | None = None, exog_df: pd.DataFrame | None = None) -> pd.Series:
        s_in = y_blok1.copy()
        if imp_train is not None:
            s_in.loc[imp_train.index] = imp_train
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            if exog_df is not None:
                return (res.apply(s_in / SCALE, exog=exog_df).fittedvalues * SCALE).clip(lower=0.0)
            return (res.apply(s_in / SCALE).fittedvalues * SCALE).clip(lower=0.0)

    # Daily Validation predictions
    s2_sx011_val = _apply_blok1(s2_sx011_tr, exog_df=exog_b1).loc[VAL_START:VAL_END]
    s2_ucllt_val = _apply_blok1(s2_ucllt_tr, exog_df=exog_b1).loc[VAL_START:VAL_END]
    ma56_cal4_val = compute_daily_ma56_cal4_series(y_blok1, val_idx)
    val_preds: dict[str, pd.Series] = {
        "Exp1_Baseline_Coverage_MA7": ma7_full.loc[VAL_START:VAL_END],
        "Exp1_Baseline_Seasonal_Naive_7": snaive_full.loc[VAL_START:VAL_END],
        "Exp1_SARIMAX_MissingAware": _apply_blok1(best_sx_train_res).loc[VAL_START:VAL_END],
        "Exp1_StateSpace_UC_MissingAware": _apply_blok1(best_uc_train_res).loc[VAL_START:VAL_END],
        "Exp2_SARIMAX_KalmanImp": _apply_blok1(sx_imp_kalman_tr, y_train_kalman).loc[VAL_START:VAL_END],
        "Exp2_SARIMAX_STLImp": _apply_blok1(sx_imp_stl_tr, y_train_stl).loc[VAL_START:VAL_END],
        "Exp2_SARIMAX_LinearImp": _apply_blok1(sx_imp_lin_tr, y_train_linear).loc[VAL_START:VAL_END],
        "Exp2_StateSpace_UC_KalmanImp": _apply_blok1(uc_imp_kalman_tr, y_train_kalman).loc[VAL_START:VAL_END],
        "Exp2_StateSpace_UC_STLImp": _apply_blok1(uc_imp_stl_tr, y_train_stl).loc[VAL_START:VAL_END],
        "Exp2_ML_Ridge_STLImp": pd.Series(np.clip(best_ridge_tr.predict(X_val_ml), 0.0, None), index=val_idx),
        "Exp2_ML_RandomForest_STLImp": pd.Series(np.clip(best_rf_tr.predict(X_val_ml), 0.0, None), index=val_idx),
        "Stage2_Exp1_SARIMAX011_Exog": s2_sx011_val,
        "Stage2_Rizu_MA56_Kal4Fase_DOW": ma56_cal4_val,
        "Stage2_Hybrid_SARIMAX_MA56_Kal4Fase": 0.5 * s2_sx011_val + 0.5 * ma56_cal4_val,
        "Stage2_Exp1_SARIMAX101_011_Exog": _apply_blok1(s2_sx101_011_tr, exog_df=exog_b1).loc[VAL_START:VAL_END],
        "Stage2_Exp1_UC_LLT_Exog": s2_ucllt_val,
        "Stage2_Exp1_Ensemble_SX011_UCLLT_Exog": 0.5 * s2_sx011_val + 0.5 * s2_ucllt_val,
        "Stage2_Exp2_SARIMAX011_Exog_STLImp": _apply_blok1(s2_sx011_stl_tr, y_train_stl, exog_b1).loc[VAL_START:VAL_END],
        "Stage2_Exp2_SARIMAX011_Exog_KalmanImp": _apply_blok1(s2_sx011_kal_tr, y_train_kalman, exog_b1).loc[VAL_START:VAL_END],
        "Stage2_Exp2_HGBR_MAE_Exog_STLImp": pd.Series(np.clip(s2_hgbr_tr.predict(X_val_rich), 0.0, None), index=val_idx),
    }

    def _exp_group(name: str) -> str:
        if name.startswith("Stage2_Hybrid"):
            return "Stage2_Hybrid_SARIMAX_MA56_Kal4Fase"
        if name.startswith("Stage2_Rizu"):
            return "Stage2_Rizu_MA56_Kal4Fase_DOW"
        if name.startswith("Stage2_Exp1"):
            return "Stage2_Exp1_MissingAware_Exog"
        if name.startswith("Stage2_Exp2"):
            return "Stage2_Exp2_Imputasi_Exog"
        return "Exp1_MissingAware" if name.startswith("Exp1") else "Exp2_Imputasi"

    val_df = pd.DataFrame(
        [{"experiment": _exp_group(n), "model": n, **compute_metrics(y_val_true, sp)} for n, sp in val_preds.items()]
    ).sort_values("mae").reset_index(drop=True)
    val_df.to_csv(OUT_TABLES / "exp_daily_validation.csv", index=False)

    # Daily Test predictions
    s2_sx011_test_tr = _apply_blok1(s2_sx011_tr, exog_df=exog_b1).loc[TEST_START:TEST_END]
    s2_sx011_test_tv = _apply_blok1(s2_sx011_tv, exog_df=exog_b1).loc[TEST_START:TEST_END]
    s2_ucllt_test_tr = _apply_blok1(s2_ucllt_tr, exog_df=exog_b1).loc[TEST_START:TEST_END]
    s2_ucllt_test_tv = _apply_blok1(s2_ucllt_tv, exog_df=exog_b1).loc[TEST_START:TEST_END]
    ma56_cal4_test = compute_daily_ma56_cal4_series(y_blok1, test_idx)

    test_preds: dict[str, pd.Series] = {
        "Exp1_Baseline_Coverage_MA7": ma7_full.loc[TEST_START:TEST_END],
        "Exp1_Baseline_Seasonal_Naive_7": snaive_full.loc[TEST_START:TEST_END],
        "Exp1_SARIMAX_MissingAware (Train-only)": _apply_blok1(best_sx_train_res).loc[TEST_START:TEST_END],
        "Exp1_SARIMAX_MissingAware (Retrain Train+Val)": _apply_blok1(sx_tv_res).loc[TEST_START:TEST_END],
        "Exp1_StateSpace_UC_MissingAware (Train-only)": _apply_blok1(best_uc_train_res).loc[TEST_START:TEST_END],
        "Exp1_StateSpace_UC_MissingAware (Retrain Train+Val)": _apply_blok1(uc_tv_res).loc[TEST_START:TEST_END],
        "Exp2_SARIMAX_KalmanImp (Train-only)": _apply_blok1(sx_imp_kalman_tr, y_train_kalman).loc[TEST_START:TEST_END],
        "Exp2_SARIMAX_KalmanImp (Retrain Train+Val)": _apply_blok1(sx_imp_kalman_tv, y_tv_kalman).loc[TEST_START:TEST_END],
        "Exp2_SARIMAX_STLImp (Train-only)": _apply_blok1(sx_imp_stl_tr, y_train_stl).loc[TEST_START:TEST_END],
        "Exp2_SARIMAX_STLImp (Retrain Train+Val)": _apply_blok1(sx_imp_stl_tv, y_tv_stl).loc[TEST_START:TEST_END],
        "Exp2_SARIMAX_LinearImp (Train-only)": _apply_blok1(sx_imp_lin_tr, y_train_linear).loc[TEST_START:TEST_END],
        "Exp2_SARIMAX_LinearImp (Retrain Train+Val)": _apply_blok1(sx_imp_lin_tv, y_tv_linear).loc[TEST_START:TEST_END],
        "Exp2_StateSpace_UC_KalmanImp (Retrain Train+Val)": _apply_blok1(uc_imp_kalman_tv, y_tv_kalman).loc[TEST_START:TEST_END],
        "Exp2_StateSpace_UC_STLImp (Retrain Train+Val)": _apply_blok1(uc_imp_stl_tv, y_tv_stl).loc[TEST_START:TEST_END],
        "Exp2_ML_Ridge_STLImp (Train-only)": pd.Series(np.clip(best_ridge_tr.predict(X_test_ml_tr), 0.0, None), index=test_idx),
        "Exp2_ML_Ridge_STLImp (Retrain Train+Val)": pd.Series(np.clip(ridge_tv.predict(X_test_ml_tv), 0.0, None), index=test_idx),
        "Exp2_ML_RandomForest_STLImp (Train-only)": pd.Series(np.clip(best_rf_tr.predict(X_test_ml_tr), 0.0, None), index=test_idx),
        "Exp2_ML_RandomForest_STLImp (Retrain Train+Val)": pd.Series(np.clip(rf_tv.predict(X_test_ml_tv), 0.0, None), index=test_idx),
        "Stage2_Exp1_SARIMAX011_Exog (Train-only)": s2_sx011_test_tr,
        "Stage2_Exp1_SARIMAX011_Exog (Retrain Train+Val)": s2_sx011_test_tv,
        "Stage2_Rizu_MA56_Kal4Fase_DOW": ma56_cal4_test,
        "Stage2_Hybrid_SARIMAX_MA56_Kal4Fase (Train-only)": 0.5 * s2_sx011_test_tr + 0.5 * ma56_cal4_test,
        "Stage2_Hybrid_SARIMAX_MA56_Kal4Fase (Retrain Train+Val)": 0.5 * s2_sx011_test_tv + 0.5 * ma56_cal4_test,
        "Stage2_Exp1_SARIMAX101_011_Exog (Retrain Train+Val)": _apply_blok1(s2_sx101_011_tv, exog_df=exog_b1).loc[TEST_START:TEST_END],
        "Stage2_Exp1_UC_LLT_Exog (Train-only)": s2_ucllt_test_tr,
        "Stage2_Exp1_UC_LLT_Exog (Retrain Train+Val)": s2_ucllt_test_tv,
        "Stage2_Exp1_Ensemble_SX011_UCLLT_Exog (Train-only)": 0.5 * s2_sx011_test_tr + 0.5 * s2_ucllt_test_tr,
        "Stage2_Exp1_Ensemble_SX011_UCLLT_Exog (Retrain Train+Val)": 0.5 * s2_sx011_test_tv + 0.5 * s2_ucllt_test_tv,
        "Stage2_Exp2_SARIMAX011_Exog_STLImp (Retrain Train+Val)": _apply_blok1(s2_sx011_stl_tv, y_tv_stl, exog_b1).loc[TEST_START:TEST_END],
        "Stage2_Exp2_SARIMAX011_Exog_KalmanImp (Retrain Train+Val)": _apply_blok1(s2_sx011_kal_tv, y_tv_kalman, exog_b1).loc[TEST_START:TEST_END],
        "Stage2_Exp2_HGBR_MAE_Exog_STLImp (Train-only)": pd.Series(np.clip(s2_hgbr_tr.predict(X_test_rich_tr), 0.0, None), index=test_idx),
        "Stage2_Exp2_HGBR_MAE_Exog_STLImp (Retrain Train+Val)": pd.Series(np.clip(s2_hgbr_tv.predict(X_test_rich_tv), 0.0, None), index=test_idx),
    }

    test_df = pd.DataFrame(
        [{"experiment": _exp_group(n), "model": n, **compute_metrics(y_test_true, sp)} for n, sp in test_preds.items()]
    ).sort_values("mae").reset_index(drop=True)
    test_df.to_csv(OUT_TABLES / "exp_daily_test.csv", index=False)

    # Direct weekly models on mingguan_v1
    w_df = mingguan.copy()
    w_df["minggu_dt"] = pd.to_datetime(w_df["minggu_mulai"])
    w_b1 = w_df[w_df["blok"] == "blok_1"].set_index("minggu_dt")["omzet"]
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        dw_sx_tr = SARIMAX(w_b1.loc[:TRAIN_END] / SCALE, order=(1, 0, 1), trend="c", enforce_stationarity=False, enforce_invertibility=False).fit(disp=False, maxiter=200)
        dw_sx_tv = SARIMAX(w_b1.loc[:VAL_END] / SCALE, order=(1, 0, 1), trend="c", enforce_stationarity=False, enforce_invertibility=False).fit(disp=False, maxiter=200)
        dw_uc_tr = UnobservedComponents(w_b1.loc[:TRAIN_END] / SCALE, level="local level").fit(disp=False, maxiter=200)
        dw_uc_tv = UnobservedComponents(w_b1.loc[:VAL_END] / SCALE, level="local level").fit(disp=False, maxiter=200)

    models_tr = {
        "s1_sx": best_sx_train_res,
        "s1_uc": best_uc_train_res,
        "s1_sx_stl": sx_imp_stl_tr,
        "s1_uc_stl": uc_imp_stl_tr,
        "s1_ridge": best_ridge_tr,
        "s1_rf": best_rf_tr,
        "dw_sx": dw_sx_tr,
        "dw_uc": dw_uc_tr,
        "s2_sx011": s2_sx011_tr,
        "s2_ucllt": s2_ucllt_tr,
        "s2_sx011_stl": s2_sx011_stl_tr,
        "s2_hgbr": s2_hgbr_tr,
    }
    models_tv = {
        "s1_sx": sx_tv_res,
        "s1_uc": uc_tv_res,
        "s1_sx_stl": sx_imp_stl_tv,
        "s1_uc_stl": uc_imp_stl_tv,
        "s1_ridge": ridge_tv,
        "s1_rf": rf_tv,
        "dw_sx": dw_sx_tv,
        "dw_uc": dw_uc_tv,
        "s2_sx011": s2_sx011_tv,
        "s2_ucllt": s2_ucllt_tv,
        "s2_sx011_stl": s2_sx011_stl_tv,
        "s2_hgbr": s2_hgbr_tv,
    }

    weekly_summary, weekly_pred = evaluate_weekly_horizons(
        y_blok1=y_blok1,
        y_train_stl=y_train_stl,
        y_tv_stl=y_tv_stl,
        exog_b1=exog_b1,
        mingguan_v1=mingguan,
        models_tr=models_tr,
        models_tv=models_tv,
    )
    weekly_summary.to_csv(OUT_TABLES / "exp_weekly_val_test.csv", index=False)

    monthly_summary, monthly_detail = evaluate_monthly_backtest(
        y_blok1=y_blok1,
        exog_b1=exog_b1,
        bulanan_v1=bulanan,
        best_sarimax_order=best_sx_order,
        best_uc_level=best_uc_level,
        best_ridge_alpha=best_ridge_alpha,
    )
    monthly_summary.to_csv(OUT_TABLES / "exp_monthly_backtest.csv", index=False)
    monthly_detail.to_csv(OUT_TABLES / "exp_monthly_backtest_detail.csv", index=False)

    sens_df = evaluate_holiday_sensitivity(harian, best_sx_order, best_uc_level)
    sens_df.to_csv(OUT_TABLES / "exp_holiday_sensitivity.csv", index=False)

    # Best daily Test model among non-baseline models
    best_test_row = test_df[~test_df["model"].str.contains("Baseline")].iloc[0]
    best_test_name = str(best_test_row["model"])
    best_test_series = test_preds[best_test_name]

    laba_df = evaluate_laba_comparison(
        harian=harian,
        mingguan_v1=mingguan,
        omzet_test_pred=best_test_series,
        best_sarimax_order=best_sx_order,
        best_uc_level=best_uc_level,
        exog_b1=exog_b1,
        s2_sx011_tv=s2_sx011_tv,
    )
    laba_df.to_csv(OUT_TABLES / "exp_laba_comparison.csv", index=False)

    miss_b1_mask = b1["is_missing_non_libur"] == 1
    y_blok1_stl = impute_train_series(y_blok1, miss_b1_mask, "stl")
    blok3_df = evaluate_blok3_oot(harian, y_blok1_stl, exog_all, best_sx_order, best_uc_level, best_ridge_alpha)
    blok3_df.to_csv(OUT_TABLES / "exp_blok3_oot_diagnostic.csv", index=False)

    hybrid_test_name = "Stage2_Hybrid_SARIMAX_MA56_Kal4Fase (Retrain Train+Val)"
    hybrid_test_series = test_preds[hybrid_test_name]

    generate_figures(
        harian=harian,
        mingguan=mingguan,
        bulanan=bulanan,
        val_preds=val_preds,
        test_preds=test_preds,
        weekly_summary=weekly_summary,
        monthly_summary=monthly_summary,
        monthly_detail=monthly_detail,
        best_model_name=hybrid_test_name,
        best_test_series=hybrid_test_series,
    )

    # Refit final Stage 2 champion models on full Blok 1 (2023-07-31..2025-10-12)
    final_s2_sx011_b1 = fit_sarimax(y_blok1, (0, 1, 1), (0, 1, 1, 7), exog=exog_b1)
    final_s2_ucllt_b1 = fit_uc(y_blok1, "local linear trend", exog=exog_b1)
    final_s1_sx_b1 = fit_sarimax(y_blok1, best_sx_order[0], best_sx_order[1])

    daily_best_resids = (y_test_true - best_test_series).dropna()
    daily_best_lb_p = float(acorr_ljungbox(daily_best_resids, lags=[7], return_df=True)["lb_pvalue"].iloc[0])
    hybrid_resids = (y_test_true - hybrid_test_series).dropna()
    hybrid_lb_p = float(acorr_ljungbox(hybrid_resids, lags=[7], return_df=True)["lb_pvalue"].iloc[0])
    hybrid_resid_mean_jt = float((hybrid_resids / SCALE).mean())
    hybrid_resid_std_jt = float((hybrid_resids / SCALE).std())

    # Sample forecasts from Blok 1 end (next calendar week 2025-10-13..19 and next calendar month 2025-11-01..30)
    fut_49_idx = pd.date_range("2025-10-13", periods=49, freq="D")
    ex_fut_30 = build_calendar_exog(fut_49_idx)
    fc_sx_49 = np.clip(np.asarray(final_s2_sx011_b1.forecast(steps=49, exog=ex_fut_30), dtype=float) * SCALE, 0.0, None)
    fc_ma56_49 = predict_ma_kalender_4phase(y_blok1, fut_49_idx, window=56, pakai_hari=True)
    fc_hybrid_49 = 0.5 * fc_sx_49 + 0.5 * fc_ma56_49
    fc_uc_49 = np.clip(np.asarray(final_s2_ucllt_b1.forecast(steps=49, exog=ex_fut_30), dtype=float) * SCALE, 0.0, None)
    fc_ens_49 = 0.5 * fc_sx_49 + 0.5 * fc_uc_49

    b1_pos_margin = b1[(b1["omzet"] > 0) & b1["laba"].notna()]
    hist_margin_median = float((b1_pos_margin["laba"] / b1_pos_margin["omzet"]).median())
    hist_margin_mean = float((b1_pos_margin["laba"] / b1_pos_margin["omzet"]).mean())

    # 80% Multiplicative Prediction Intervals (Weekly strictly from Validation 12w; Monthly from 7m backtest)
    interval_ratios: dict[str, Any] = {}
    for w_model_key, label_key in [
        ("Stage2_Hybrid_SARIMAX_MA56_Kal4Fase_7dSum", "weekly_hybrid"),
        ("Stage2_Exp1_SARIMAX011_Exog_7dSum", "weekly_sarimax"),
    ]:
        v_sub = weekly_pred[(weekly_pred["split"] == "Validation") & (weekly_pred["model"] == w_model_key)]
        t_sub = weekly_pred[(weekly_pred["split"] == "Test") & (weekly_pred["model"] == w_model_key)]
        ratios_v = (v_sub["actual"] / v_sub["pred"].clip(lower=1.0)).to_numpy()
        q10, q90 = float(np.quantile(ratios_v, 0.10)), float(np.quantile(ratios_v, 0.90))
        t_act = t_sub["actual"].to_numpy()
        t_pr = t_sub["pred"].to_numpy()
        cov_w = float(np.mean((t_act >= t_pr * q10) & (t_act <= t_pr * q90)) * 100.0)
        interval_ratios[label_key] = {
            "model": w_model_key,
            "calibration_source": "Validation_12w",
            "rasio_bawah_q10": round(q10, 4),
            "rasio_atas_q90": round(q90, 4),
            "test_9w_coverage_pct": round(cov_w, 1),
        }

    for m_model_key, label_key in [
        ("Stage2_Hybrid_SARIMAX_MA56_Kal4Fase_MonthlySum", "monthly_hybrid"),
        ("Stage2_Exp1_SARIMAX011_Exog_MonthlySum", "monthly_sarimax"),
    ]:
        m_sub = monthly_detail[monthly_detail["model"] == m_model_key]
        ratios_m = (m_sub["actual"] / m_sub["pred"].clip(lower=1.0)).to_numpy()
        q10_m, q90_m = float(np.quantile(ratios_m, 0.10)), float(np.quantile(ratios_m, 0.90))
        cov_m = float(np.mean((m_sub["actual"] >= m_sub["pred"] * q10_m) & (m_sub["actual"] <= m_sub["pred"] * q90_m)) * 100.0)
        interval_ratios[label_key] = {
            "model": m_model_key,
            "calibration_source": "Empirical_7m_2025_Backtest",
            "rasio_bawah_q10": round(q10_m, 4),
            "rasio_atas_q90": round(q90_m, 4),
            "in_backtest_coverage_pct": round(cov_m, 1),
        }

    # Paired Block Bootstrap 95% CI comparisons
    boot_rows: list[dict[str, Any]] = []
    # Daily Test 81d (block=7)
    d_mask = y_test_true.notna()
    d_hyb_err = np.abs(y_test_true[d_mask] - test_preds["Stage2_Hybrid_SARIMAX_MA56_Kal4Fase (Retrain Train+Val)"][d_mask]).to_numpy()
    d_bas_err = np.abs(y_test_true[d_mask] - test_preds["Exp1_Baseline_Coverage_MA7"][d_mask]).to_numpy()
    md_d, lo_d, hi_d = block_bootstrap_mae_diff(d_hyb_err, d_bas_err, block_size=7)
    boot_rows.append(
        {
            "evaluation": "Daily_Test_81d",
            "model_a": "Stage2_Hybrid_SARIMAX_MA56_Kal4Fase (Retrain Train+Val)",
            "model_b": "Exp1_Baseline_Coverage_MA7",
            "mae_diff_a_minus_b_idr": round(md_d, 2),
            "ci95_low_idr": round(lo_d, 2),
            "ci95_high_idr": round(hi_d, 2),
            "statistically_better_95pct": bool(hi_d < 0.0),
            "interval_q10": None,
            "interval_q90": None,
            "test_coverage_pct": None,
        }
    )

    # Weekly Test 9w (block=3)
    wt_df = weekly_pred[weekly_pred["split"] == "Test"]
    for mod_b in ["Baseline_Weekly_MA4", "Stage2_Exp1_SARIMAX011_Exog_7dSum"]:
        a_s = wt_df[wt_df["model"] == "Stage2_Hybrid_SARIMAX_MA56_Kal4Fase_7dSum"].sort_values("minggu_mulai")
        b_s = wt_df[wt_df["model"] == mod_b].sort_values("minggu_mulai")
        err_a = np.abs(a_s["actual"].to_numpy() - a_s["pred"].to_numpy())
        err_b = np.abs(b_s["actual"].to_numpy() - b_s["pred"].to_numpy())
        md_w, lo_w, hi_w = block_bootstrap_mae_diff(err_a, err_b, block_size=3)
        boot_rows.append(
            {
                "evaluation": "Weekly_Test_9w",
                "model_a": "Stage2_Hybrid_SARIMAX_MA56_Kal4Fase_7dSum",
                "model_b": mod_b,
                "mae_diff_a_minus_b_idr": round(md_w, 2),
                "ci95_low_idr": round(lo_w, 2),
                "ci95_high_idr": round(hi_w, 2),
                "statistically_better_95pct": bool(hi_w < 0.0),
                "interval_q10": interval_ratios["weekly_hybrid"]["rasio_bawah_q10"],
                "interval_q90": interval_ratios["weekly_hybrid"]["rasio_atas_q90"],
                "test_coverage_pct": interval_ratios["weekly_hybrid"]["test_9w_coverage_pct"],
            }
        )

    # Monthly Backtest 7m (block=2)
    for mod_b in ["Baseline_Monthly_ExpandingMean", "Baseline_Monthly_MA3", "Stage2_Exp1_SARIMAX011_Exog_MonthlySum"]:
        a_m = monthly_detail[monthly_detail["model"] == "Stage2_Hybrid_SARIMAX_MA56_Kal4Fase_MonthlySum"].sort_values("bulan_mulai")
        b_m = monthly_detail[monthly_detail["model"] == mod_b].sort_values("bulan_mulai")
        md_m, lo_m, hi_m = block_bootstrap_mae_diff(a_m["abs_err"].to_numpy(), b_m["abs_err"].to_numpy(), block_size=2)
        boot_rows.append(
            {
                "evaluation": "Monthly_Backtest_7m",
                "model_a": "Stage2_Hybrid_SARIMAX_MA56_Kal4Fase_MonthlySum",
                "model_b": mod_b,
                "mae_diff_a_minus_b_idr": round(md_m, 2),
                "ci95_low_idr": round(lo_m, 2),
                "ci95_high_idr": round(hi_m, 2),
                "statistically_better_95pct": bool(hi_m < 0.0),
                "interval_q10": interval_ratios["monthly_hybrid"]["rasio_bawah_q10"],
                "interval_q90": interval_ratios["monthly_hybrid"]["rasio_atas_q90"],
                "test_coverage_pct": interval_ratios["monthly_hybrid"]["in_backtest_coverage_pct"],
            }
        )

    boot_df = pd.DataFrame(boot_rows)
    boot_df.to_csv(OUT_TABLES / "exp_bootstrap_and_intervals.csv", index=False)

    ref_cal = load_reference_calendar()
    b1_factors = fit_4phase_factors(y_blok1)

    # Lightweight JSON parameters (< 10 KB) replacing 91.5 MB .joblib
    champion_params = {
        "selected_model": "Stage2_Hybrid_SARIMAX_MA56_Kal4Fase",
        "scale": SCALE,
        "training_window": {"start": TRAIN_START.strftime("%Y-%m-%d"), "end": TEST_END.strftime("%Y-%m-%d")},
        "calendar_source": "dataset/referensi/kalender_libur.csv",
        "calendar_exog_windows": {
            "awal_ramadan": ref_cal[ref_cal["jenis"] == "awal_ramadan"]["tanggal"].dt.strftime("%Y-%m-%d").tolist(),
            "idul_fitri": ref_cal[ref_cal["jenis"] == "idul_fitri"]["tanggal"].dt.strftime("%Y-%m-%d").tolist(),
        },
        "hybrid_weights": {"stage2_sarimax011_exog": 0.5, "rizu_ma56_kal4fase_dow": 0.5},
        "stage2_sarimax011_exog": {
            "order": [0, 1, 1],
            "seasonal_order": [0, 1, 1, 7],
            "params": {k: round(float(v), 6) for k, v in zip(final_s2_sx011_b1.param_names, final_s2_sx011_b1.params)},
        },
        "rizu_ma56_kal4fase_dow": {
            "window": 56,
            "pakai_hari": True,
            "blok1_4phase_factors": {k: round(float(v), 6) for k, v in b1_factors.items()},
        },
        "stage2_uc_llt_exog": {
            "level": "local linear trend",
            "seasonal": 7,
            "params": {k: round(float(v), 6) for k, v in zip(final_s2_ucllt_b1.param_names, final_s2_ucllt_b1.params)},
        },
        "stage1_sarimax_missing_aware": {
            "order": list(best_sx_order[0]),
            "seasonal_order": list(best_sx_order[1]),
            "params": {k: round(float(v), 6) for k, v in zip(final_s1_sx_b1.param_names, final_s1_sx_b1.params)},
        },
        "interval_80_ratios": interval_ratios,
        "hist_margin_mean": round(hist_margin_mean, 6),
        "hist_margin_median": round(hist_margin_median, 6),
    }
    with open(OUT_MODELS / "champion_params.json", "w", encoding="utf-8") as f:
        json.dump(_sanitize_for_strict_json(champion_params), f, indent=2, ensure_ascii=False, allow_nan=False)

    w_test_df = weekly_summary[weekly_summary["split"] == "Test"]
    metadata = {
        "champion_model": "Stage2_Hybrid_SARIMAX_MA56_Kal4Fase",
        "calendar_source": "dataset/referensi/kalender_libur.csv",
        "stage1_best_daily_val": str(val_df[~val_df["model"].str.startswith("Stage2") & ~val_df["model"].str.contains("Baseline")].iloc[0]["model"]),
        "overall_best_daily_test": best_test_name,
        "overall_best_weekly_test": str(w_test_df.iloc[0]["model"]),
        "overall_best_monthly_backtest": str(monthly_summary.iloc[0]["model"]),
        "selected_stage1_sarimax_order": list(best_sx_order[0]),
        "selected_stage1_sarimax_seasonal_order": list(best_sx_order[1]),
        "selected_stage2_sarimax_order": [0, 1, 1],
        "selected_stage2_sarimax_seasonal_order": [0, 1, 1, 7],
        "sarimax_grid_validation": sarimax_grid_rows,
        "transform_ablation_validation": ablation_df.to_dict(orient="records"),
        "selected_uc_level": best_uc_level,
        "selected_ridge_alpha": best_ridge_alpha,
        "selected_rf_config": {"max_depth": best_rf_cfg[0], "min_samples_leaf": best_rf_cfg[1]},
        "test_residual_ljungbox_model": hybrid_test_name,
        "test_residual_ljungbox_lag7_pvalue": round(hybrid_lb_p, 4),
        "test_residual_hybrid_mean_jt": round(hybrid_resid_mean_jt, 3),
        "test_residual_hybrid_std_jt": round(hybrid_resid_std_jt, 3),
        "daily_best_residual_ljungbox_model": best_test_name,
        "daily_best_residual_ljungbox_lag7_pvalue": round(daily_best_lb_p, 4),
        "hist_margin_mean_pct": round(hist_margin_mean * 100.0, 2),
        "hist_margin_median_pct": round(hist_margin_median * 100.0, 2),
        "daily_validation_top6": val_df.head(6).to_dict(orient="records"),
        "daily_test_top6": test_df.head(6).to_dict(orient="records"),
        "weekly_test_top6": w_test_df.head(6).to_dict(orient="records"),
        "monthly_backtest_top7": monthly_summary.head(7).to_dict(orient="records"),
        "interval_80_ratios": interval_ratios,
        "bootstrap_ci_summary": boot_rows,
        "sample_forecast_from_blok1_end": {
            "origin_date": TEST_END.strftime("%Y-%m-%d"),
            "next_week_2025_10_13_to_19_omzet_hybrid_idr": int(round(float(fc_hybrid_49[:7].sum()))),
            "next_week_2025_10_13_to_19_omzet_sx011_idr": int(round(float(fc_sx_49[:7].sum()))),
            "next_week_2025_10_13_to_19_omzet_ens_idr": int(round(float(fc_ens_49[:7].sum()))),
            "next_month_2025_11_omzet_hybrid_idr": int(round(float(fc_hybrid_49[19:49].sum()))),
            "next_month_2025_11_omzet_sx011_idr": int(round(float(fc_sx_49[19:49].sum()))),
            "next_month_2025_11_omzet_ens_idr": int(round(float(fc_ens_49[19:49].sum()))),
            "next_week_estimated_laba_hybrid_idr": int(round(float(fc_hybrid_49[:7].sum() * hist_margin_mean))),
            "next_month_estimated_laba_hybrid_idr": int(round(float(fc_hybrid_49[19:49].sum() * hist_margin_mean))),
        },
        "limitations": [
            "Model dilatih pada Blok 1 (31 Jul 2023 - 12 Okt 2025). Blok 2 (224 hari) kosong 100% dan tidak diimputasi.",
            "Prediksi bersifat agregat total omzet (bukan per varian snack atau per toko).",
            "Fitur kalender Stage 2 & 4 fase Hijriah bersumber dari dataset/referensi/kalender_libur.csv (SKB 3 Menteri s.d. Juni 2027).",
            "Pada kondisi data historis terbaru belum terisi >= 14 hari operasional, gunakan status insufficient_data atau fallback rata-rata historis.",
            "Interval 80% mingguan divalidasi out-of-sample pada Test 9 minggu (cakupan 77,8%), sedangkan interval 80% bulanan dikalibrasi empiris in-backtest dari 7 bulan penuh 2025 (horizon 1-31 hari).",
        ],
    }
    with open(OUT_MODELS / "best_model_metadata.json", "w", encoding="utf-8") as f:
        json.dump(_sanitize_for_strict_json(metadata), f, indent=2, ensure_ascii=False, allow_nan=False)

    print("Eksperimen Stage 1 + Stage 2 Hybrid selesai!")
    print("\n--- Transform Ablation (Validation) ---")
    print(ablation_df.to_string(index=False))
    print("\n--- Top 6 Daily Validation ---")
    print(val_df.head(6).to_string(index=False))
    print("\n--- Top 6 Daily Test ---")
    print(test_df.head(6).to_string(index=False))
    print("\n--- Weekly Test (9 full weeks) ---")
    print(w_test_df.to_string(index=False))
    print("\n--- Monthly Expanding Backtest (7 full 2025 months) ---")
    print(monthly_summary.to_string(index=False))
    print("\n--- Bootstrap 95% CI & 80% Intervals ---")
    print(boot_df.to_string(index=False))


if __name__ == "__main__":
    main()
