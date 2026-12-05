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


def client(llm):
    app.dependency_overrides[get_catalog] = fixture_catalog
    app.dependency_overrides[get_extractor] = lambda: llm
    return TestClient(app)


def test_kontrak_respons():
    r = client(FakeLLM()).post("/internal/interpret", json={"message_id": "wamid.1", "text": "stok kerupuk brp", "business_date": "2026-12-05"})
    assert r.status_code == 200
    body = r.json()
    assert set(body) == {"intent", "items", "partner_name_raw", "missing_fields", "answer_text"}
    assert body["items"][0]["stock"] == 40


def test_request_tidak_valid_ditolak():
    r = client(FakeLLM()).post("/internal/interpret", json={"text": "", "business_date": "x"})
    assert r.status_code == 422


def test_llm_gagal_jadi_503():
    r = client(BrokenLLM()).post("/internal/interpret", json={"message_id": "m", "text": "stok", "business_date": "2026-12-05"})
    assert r.status_code == 503 and r.json()["code"] == "AI_UNAVAILABLE"
