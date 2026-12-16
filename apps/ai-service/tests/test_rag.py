"""RAG profil/SOP: indeks FAISS, cache embedding, klien embedding Gemini, dan endpoint /internal/profile/search.

Tanpa jaringan: embedding diganti FakeEmbedder (kantong kata ke vektor), klien Gemini diuji lewat MockTransport.
"""

import json
import re

import httpx
import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.main import app, get_profile_store
from app.rag import DIMENSION, EmbeddingError, GeminiEmbedder, ProfileVectorStore, fingerprint

SECTIONS = [
    {"id": "tutup-buku", "title": "Tutup buku", "text": "Tidak ada tutup buku. Transaksi boleh dikoreksi kapan saja."},
    {"id": "stok-bulanan", "title": "Stok bulanan", "text": "Hitung stok fisik tiap tanggal 1 sampai 7."},
    {"id": "barang-rusak", "title": "Barang rusak", "text": "Barang rusak dikeluarkan lewat sesuaikan stok alasan rusak."},
]
VOCAB = ["tutup", "buku", "transaksi", "koreksi", "stok", "hitung", "fisik", "tanggal", "rusak", "barang", "alasan"]


class FakeEmbedder:
    model = "fake-embedding"

    def __init__(self, fail=False):
        self.doc_calls = 0
        self.query_calls = 0
        self.fail = fail

    @staticmethod
    def _vec(text):
        words = re.findall(r"[a-z]+", text.lower())
        v = np.array([sum(w.startswith(k) for w in words) for k in VOCAB], dtype="float32") + 0.01
        return v / np.linalg.norm(v)

    def embed_documents(self, docs):
        if self.fail:
            raise EmbeddingError("kuota habis")
        self.doc_calls += 1
        return np.stack([self._vec(d["title"] + " " + d["text"]) for d in docs])

    def embed_query(self, text):
        if self.fail:
            raise EmbeddingError("kuota habis")
        self.query_calls += 1
        return self._vec(text)[None, :]


def test_faiss_mengurutkan_bagian_paling_mirip():
    store = ProfileVectorStore(FakeEmbedder())
    hits = store.search("kapan hitung stok fisik?", SECTIONS, 3)
    assert [h["id"] for h in hits][0] == "stok-bulanan"
    assert hits[0]["score"] >= hits[1]["score"] >= hits[2]["score"]
    assert -1.0 <= hits[-1]["score"] <= 1.0001


def test_bagian_hanya_di_embed_sekali_selama_catatan_tidak_berubah():
    embedder = FakeEmbedder()
    store = ProfileVectorStore(embedder)
    store.search("tutup buku?", SECTIONS)
    store.search("barang rusak gimana", SECTIONS)
    assert embedder.doc_calls == 1 and embedder.query_calls == 2
    changed = [*SECTIONS[:2], {**SECTIONS[2], "text": "Isi baru."}]
    store.search("barang rusak gimana", changed)
    assert embedder.doc_calls == 2
    assert fingerprint(SECTIONS, "m") != fingerprint(changed, "m")


def test_limit_tidak_melebihi_jumlah_bagian():
    hits = ProfileVectorStore(FakeEmbedder()).search("stok", SECTIONS[:2], 5)
    assert len(hits) == 2


def _gemini_client(handler):
    return httpx.Client(transport=httpx.MockTransport(handler))


def test_gemini_embedder_mengirim_task_type_dan_menormalkan():
    seen = []

    def handler(request):
        body = json.loads(request.content)
        seen.append((request.url.path, request.headers["x-goog-api-key"], body))
        if request.url.path.endswith(":batchEmbedContents"):
            return httpx.Response(200, json={"embeddings": [{"values": [3.0, 4.0] + [0.0] * (DIMENSION - 2)}
                                                            for _ in body["requests"]]})
        return httpx.Response(200, json={"embedding": {"values": [0.0, 2.0] + [0.0] * (DIMENSION - 2)}})

    emb = GeminiEmbedder(api_key="k", model="gemini-embedding-001", client=_gemini_client(handler))
    docs = emb.embed_documents(SECTIONS[:2])
    query = emb.embed_query("tutup buku?")
    assert docs.shape == (2, DIMENSION) and np.allclose(np.linalg.norm(docs, axis=1), 1.0)
    assert np.allclose(query[0, :2], [0.0, 1.0])
    path, key, body = seen[0]
    assert path == "/v1beta/models/gemini-embedding-001:batchEmbedContents" and key == "k"
    first = body["requests"][0]
    assert first["taskType"] == "RETRIEVAL_DOCUMENT" and first["title"] == "Tutup buku"
    assert first["outputDimensionality"] == DIMENSION and first["model"] == "models/gemini-embedding-001"
    assert seen[1][2]["taskType"] == "RETRIEVAL_QUERY" and "title" not in seen[1][2]


@pytest.mark.parametrize("response", [
    httpx.Response(429, json={"error": "quota"}),
    httpx.Response(200, json={"tidak": "dikenal"}),
    httpx.Response(200, json={"embedding": {"values": [0.0] * DIMENSION}}),
])
def test_gemini_embedder_gagal_menjadi_embedding_error(response):
    emb = GeminiEmbedder(api_key="k", client=_gemini_client(lambda request: response))
    with pytest.raises(EmbeddingError):
        emb.embed_query("x")


def test_gemini_embedder_tanpa_kunci():
    with pytest.raises(EmbeddingError):
        GeminiEmbedder(api_key="", client=_gemini_client(lambda r: httpx.Response(200))).embed_query("x")


KEY = "kunci-tes-rahasia"
HDR = {"X-Internal-Key": KEY}
BODY = {"question": "kapan hitung stok fisik?", "sections": SECTIONS, "limit": 2}


@pytest.fixture(autouse=True)
def internal_key(monkeypatch):
    monkeypatch.setenv("AI_SERVICE_INTERNAL_KEY", KEY)
    monkeypatch.setenv("GEMINI_API_KEY", "")
    yield
    app.dependency_overrides.pop(get_profile_store, None)


def client(embedder):
    store = ProfileVectorStore(embedder)
    app.dependency_overrides[get_profile_store] = lambda: store
    return TestClient(app)


def test_endpoint_kontrak_respons():
    r = client(FakeEmbedder()).post("/internal/profile/search", json=BODY, headers=HDR)
    assert r.status_code == 200
    body = r.json()
    assert set(body) == {"hits", "embedding_model", "vector_store"}
    assert body["vector_store"] == "faiss" and body["embedding_model"] == "fake-embedding"
    assert [h["id"] for h in body["hits"]] == ["stok-bulanan", body["hits"][1]["id"]] and len(body["hits"]) == 2


def test_endpoint_tanpa_kunci_ditolak():
    r = client(FakeEmbedder()).post("/internal/profile/search", json=BODY)
    assert r.status_code == 401 and r.json()["code"] == "INTERNAL_KEY_INVALID"


def test_endpoint_body_tidak_valid_422():
    for bad in [{**BODY, "sections": []}, {**BODY, "question": ""}, {**BODY, "limit": 9}]:
        r = client(FakeEmbedder()).post("/internal/profile/search", json=bad, headers=HDR)
        assert r.status_code == 422


def test_endpoint_embedding_gagal_503():
    r = client(FakeEmbedder(fail=True)).post("/internal/profile/search", json=BODY, headers=HDR)
    assert r.status_code == 503 and r.json()["code"] == "AI_UNAVAILABLE"
