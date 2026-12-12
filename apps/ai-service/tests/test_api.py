import pytest
from fastapi.testclient import TestClient

from app.catalog import fixture_catalog
from app.llm import LLMError
from app.main import app, get_catalog, get_extractor


class FakeLLM:
    def extract(self, text):
        return {"intent": "cek_stok", "items": [{"product_name_raw": "kerupuk", "quantity": None, "unit": None}],
                "partner_name_raw": None, "pembeli_langsung": False}


class BrokenLLM:
    def extract(self, text):
        raise LLMError("kuota habis")


KEY = "kunci-tes-rahasia"
HDR = {"X-Internal-Key": KEY}
BODY = {"message_id": "wamid.1", "text": "stok kerupuk brp", "business_date": "2026-12-05"}


@pytest.fixture(autouse=True)
def internal_key(monkeypatch):
    monkeypatch.setenv("AI_SERVICE_INTERNAL_KEY", KEY)


def client(llm):
    app.dependency_overrides[get_catalog] = fixture_catalog
    app.dependency_overrides[get_extractor] = lambda: llm
    return TestClient(app)


def test_kontrak_respons():
    r = client(FakeLLM()).post("/internal/interpret", json=BODY, headers=HDR)
    assert r.status_code == 200
    body = r.json()
    assert set(body) == {"intent", "items", "partner_name_raw", "missing_fields", "answer_text", "mentioned_date", "period"}
    assert body["items"][0]["stock"] == 40
    assert body["mentioned_date"] is None


def test_mentioned_date_dikirim_sebagai_tanggal_iso():
    body = {**BODY, "text": "stok kerupuk kemarin brp"}
    r = client(FakeLLM()).post("/internal/interpret", json=body, headers=HDR)
    assert r.status_code == 200 and r.json()["mentioned_date"] == "2026-12-04"


def test_request_tidak_valid_ditolak():
    r = client(FakeLLM()).post("/internal/interpret", json={"text": "", "business_date": "x"}, headers=HDR)
    assert r.status_code == 422


def test_llm_gagal_jadi_503():
    r = client(BrokenLLM()).post("/internal/interpret", json={"message_id": "m", "text": "stok", "business_date": "2026-12-05"}, headers=HDR)
    assert r.status_code == 503 and r.json()["code"] == "AI_UNAVAILABLE"


class CountingLLM(FakeLLM):
    calls = 0

    def extract(self, text):
        CountingLLM.calls += 1
        return super().extract(text)


@pytest.mark.parametrize("headers", [{}, {"X-Internal-Key": ""}, {"X-Internal-Key": "salah"}, {"X-Internal-Key": KEY + "x"}])
def test_tanpa_kunci_atau_kunci_salah_401_dan_llm_tidak_dipanggil(headers):
    CountingLLM.calls = 0
    r = client(CountingLLM()).post("/internal/interpret", json=BODY, headers=headers)
    assert r.status_code == 401
    assert r.headers["content-type"].startswith("application/problem+json")
    assert r.json()["code"] == "INTERNAL_KEY_INVALID"
    assert CountingLLM.calls == 0


def test_kunci_dicek_sebelum_validasi_body():
    r = client(FakeLLM()).post("/internal/interpret", json={"text": ""})
    assert r.status_code == 401


def test_kunci_server_kosong_menolak_semua(monkeypatch):
    monkeypatch.setenv("AI_SERVICE_INTERNAL_KEY", "")
    monkeypatch.setattr("app.main.env", lambda name, default="": "" if name == "AI_SERVICE_INTERNAL_KEY" else default)
    r = client(FakeLLM()).post("/internal/interpret", json=BODY, headers={"X-Internal-Key": ""})
    assert r.status_code == 401


def test_health_tetap_terbuka():
    assert client(FakeLLM()).get("/health").status_code == 200


class StockInLLM:
    def extract(self, text):
        return {"intent": "catat_barang_masuk", "items": [{"product_name_raw": "basreng", "quantity": 20, "unit": "bal"}],
                "partner_name_raw": None, "pembeli_langsung": False}


def test_kontrak_barang_masuk():
    body = {**BODY, "text": "masuk 20 bal basreng dari pabrik"}
    r = client(StockInLLM()).post("/internal/interpret", json=body, headers=HDR)
    assert r.status_code == 200
    got = r.json()
    assert got["intent"] == "catat_barang_masuk"
    assert got["partner_name_raw"] is None and got["missing_fields"] == []
    assert got["items"][0]["quantity"] == 20 and got["items"][0]["unit"] == "bal" and got["items"][0]["matched"] is True


class SummaryLLM:
    def extract(self, text):
        return {"intent": "tanya_ringkasan", "items": [{"product_name_raw": "basreng", "quantity": None, "unit": None}],
                "partner_name_raw": "toko B", "pembeli_langsung": False}


def test_tanya_ringkasan_saklar_mati_jadi_di_luar_konteks(monkeypatch):
    monkeypatch.delenv("AI_INTENT_TANYA_RINGKASAN", raising=False)
    body = {**BODY, "text": "toko B bulan ini ambil basreng berapa"}
    got = client(SummaryLLM()).post("/internal/interpret", json=body, headers=HDR).json()
    assert got["intent"] == "di_luar_konteks" and got["period"] is None and got["items"] == []


def test_tanya_ringkasan_saklar_hidup_period_dikirim_sebagai_from_to(monkeypatch):
    monkeypatch.setenv("AI_INTENT_TANYA_RINGKASAN", "1")
    body = {**BODY, "text": "toko B bulan ini ambil basreng berapa", "business_date": "2026-12-12"}
    got = client(SummaryLLM()).post("/internal/interpret", json=body, headers=HDR).json()
    assert got["intent"] == "tanya_ringkasan"
    assert got["period"] == {"from": "2026-12-01", "to": "2026-12-12"}
    assert got["partner_name_raw"] == "toko B" and got["missing_fields"] == []
    assert got["items"][0]["matched"] is True and got["items"][0]["quantity"] is None
