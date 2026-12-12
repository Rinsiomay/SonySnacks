"""POST /internal/forecast: model DS dipanggil apa adanya lewat FastAPI."""

import csv
from datetime import date

import pytest
from fastapi.testclient import TestClient

from app.forecast import DS_DIR
from app.main import app

KEY = "tes-kunci-internal"
HISTORY_CSV = DS_DIR / "hasil" / "handoff" / "historical_daily_revenue.csv"


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("AI_SERVICE_INTERNAL_KEY", KEY)
    return TestClient(app)


def history_until(as_of: str):
    with open(HISTORY_CSV, encoding="utf-8") as f:
        rows = [r for r in csv.DictReader(f) if r["date"] <= as_of]
    return [{"date": r["date"], "revenue": int(r["revenue"])} for r in rows[-400:]]


def post(client, body, key=KEY):
    return client.post("/internal/forecast", json=body, headers={"X-Internal-Key": key})


def test_tanpa_kunci_ditolak(client):
    assert post(client, {"as_of_date": "2025-10-12", "history": [{"date": "2025-10-12", "revenue": 1}]}, key="salah").status_code == 401


def test_perkiraan_tersedia_untuk_data_lengkap(client):
    res = post(client, {"as_of_date": "2025-10-12", "history": history_until("2025-10-12")})
    assert res.status_code == 200
    body = res.json()
    by_h = {f["horizon"]: f for f in body["forecasts"]}
    # Periode kalender sesudah as_of: Senin 13 Okt s.d. Minggu 19 Okt, dan November penuh.
    assert (by_h["week"]["period_from"], by_h["week"]["period_to"]) == ("2025-10-13", "2025-10-19")
    assert (by_h["month"]["period_from"], by_h["month"]["period_to"]) == ("2025-11-01", "2025-11-30")
    for f in body["forecasts"]:
        assert f["status"] == "available" and f["revenue"] > 0
        assert f["method"] == "Stage2_Hybrid_SARIMAX_MA56_Kal4Fase"
    for i in body["intervals"]:
        assert i["omzet_rendah"] <= i["omzet_tengah"] <= i["omzet_tinggi"]
    assert "Minggu Depan" in body["guidance"]


def test_data_kurang_dijawab_insufficient_bukan_tebakan(client):
    # 10 hari saja: gerbang DS menolak memberi angka.
    hist = [{"date": date(2025, 10, d).isoformat(), "revenue": 5_000_000} for d in range(3, 13)]
    body = post(client, {"as_of_date": "2025-10-12", "history": hist}).json()
    assert [f["status"] for f in body["forecasts"]] == ["insufficient_data", "insufficient_data"]
    assert all(f["revenue"] is None and f["reason"] for f in body["forecasts"])


def test_input_salah_dijawab_422(client):
    dup = [{"date": "2025-10-12", "revenue": 1}, {"date": "2025-10-12", "revenue": 2}]
    res = post(client, {"as_of_date": "2025-10-12", "history": dup})
    assert res.status_code == 422 and res.json()["code"] == "FORECAST_INPUT_INVALID"
    assert post(client, {"as_of_date": "2025-10-12", "history": [{"date": "2025-10-12", "revenue": -5}]}).status_code == 422


def test_tanpa_data_sama_sekali_insufficient_dengan_periode_benar(client):
    hist = [{"date": date(2026, 12, d).isoformat(), "revenue": None} for d in range(1, 12)]
    body = post(client, {"as_of_date": "2026-12-11", "history": hist}).json()
    by_h = {f["horizon"]: f for f in body["forecasts"]}
    assert (by_h["week"]["period_from"], by_h["week"]["period_to"]) == ("2026-12-14", "2026-12-20")
    assert (by_h["month"]["period_from"], by_h["month"]["period_to"]) == ("2027-01-01", "2027-01-31")
    assert all(f["status"] == "insufficient_data" and f["revenue"] is None for f in body["forecasts"])


@pytest.mark.parametrize("as_of", ["2026-12-13", "2026-12-14", "2026-12-31", "2027-01-31", "2027-02-27"])
def test_periode_sama_dengan_model_ds(as_of):
    """_next_periods (jalur tanpa data) harus sama persis dengan periode yang dihitung model DS."""
    from app.forecast import _ds_module, _next_periods
    import pandas as pd

    d = date.fromisoformat(as_of)
    days = pd.date_range(end=as_of, periods=90, freq="D")
    df = pd.DataFrame({"date": days, "revenue": [5_000_000.0] * len(days)})
    records = _ds_module().generate_forecasts_for_date(daily_df=df, as_of_date=as_of)
    ds = {r["horizon"]: (r["period_from"], r["period_to"]) for r in records}
    ours = {h: (f.isoformat(), t.isoformat()) for h, (f, t) in _next_periods(d).items()}
    assert ours == ds
