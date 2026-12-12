"""Serving model peramalan omzet yang dilatih tim Data Science.

Model: Stage 2 Hybrid SARIMAX(0,1,1)(0,1,1,7) + MA-56 kalender 4 fase (lihat data-science/README.md §5–6).
Kode model TIDAK disalin ke sini: modul `data-science/scripts/predict_forecast.py` dimuat apa adanya,
jadi perbaikan oleh tim DS langsung berlaku dan tidak ada dua versi model.

Layanan ini tanpa state dan tanpa akses database: apps/api mengirim deret omzet harian (sudah digabung
dari histori dan transaksi operasional dengan aturan yang sama dengan grafik tren), ai-service menjalankan
model, apps/api yang menyimpan hasilnya ke `revenue_forecasts` (hanya api yang boleh menulis DB).
"""

import importlib
import sys
from datetime import date
from pathlib import Path
from typing import List, Optional

from .config import ROOT, env

DS_DIR = Path(env("DS_DIR") or ROOT.parent.parent / "data-science").resolve()


class ForecastError(Exception):
    """Input tidak bisa diproses model (mis. tanggal ganda, di luar kalender libur)."""


def _ds_module():
    # Paket `scripts` milik DS (punya __init__.py) dimuat dari DS_DIR; ai-service tidak punya paket bernama sama.
    if str(DS_DIR) not in sys.path:
        sys.path.insert(0, str(DS_DIR))
    try:
        return importlib.import_module("scripts.predict_forecast")
    except ModuleNotFoundError as exc:
        raise RuntimeError(f"Modul model DS tidak ditemukan di {DS_DIR}: {exc}") from exc


def _next_periods(as_of: date) -> dict:
    """Minggu kalender (Senin–Minggu) dan bulan kalender sesudah as_of, sama dengan predict_forecast.py."""
    from datetime import timedelta

    week_from = as_of + timedelta(days=7 - as_of.weekday())
    month_from = (as_of.replace(day=1) + timedelta(days=32)).replace(day=1)
    month_to = (month_from + timedelta(days=32)).replace(day=1) - timedelta(days=1)
    return {"week": (week_from, week_from + timedelta(days=6)), "month": (month_from, month_to)}


def _no_data(as_of: date, model: str) -> dict:
    """Belum ada satu pun omzet teramati: model DS tidak dijalankan, hasilnya insufficient_data, bukan error."""
    from datetime import datetime, timezone

    reason = "Belum ada data omzet harian yang teramati; catat penjualan dulu."
    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    records = [
        {"horizon": h, "period_from": f.isoformat(), "period_to": t.isoformat(), "revenue": None,
         "status": "insufficient_data", "method": None, "reason": reason, "updated_at": now}
        for h, (f, t) in _next_periods(as_of).items()
    ]
    intervals = [
        {"horizon": r["horizon"], "period_from": r["period_from"], "period_to": r["period_to"], "status": r["status"],
         "keyakinan": "rendah", "alasan_keyakinan": reason, "method": None}
        for r in records
    ]
    return {"as_of_date": as_of.isoformat(), "model": model, "forecasts": records, "intervals": intervals,
            "guidance": f"- {reason}\n"}


def forecast(history: List[dict], as_of_date: date, model: str = "hybrid") -> dict:
    """history: [{"date": date, "revenue": int | None}], None = hari tanpa data (bukan nol)."""
    import pandas as pd

    ds = _ds_module()
    if all(h["revenue"] is None for h in history):
        return _no_data(as_of_date, model)
    df = pd.DataFrame(
        {
            "date": [h["date"] for h in history],
            "revenue": [float("nan") if h["revenue"] is None else float(h["revenue"]) for h in history],
        }
    )
    as_of = as_of_date.isoformat()
    try:
        records = ds.generate_forecasts_for_date(daily_df=df, as_of_date=as_of, model_choice=model)
        intervals, guidance = ds.build_interval_and_guidance(records, df, as_of_date=as_of)
    except ValueError as exc:
        raise ForecastError(str(exc)) from exc
    return {"as_of_date": as_of, "model": model, "forecasts": records, "intervals": intervals, "guidance": guidance}
