"""Pencarian vektor untuk RAG profil usaha dan SOP (POST /internal/profile/search, kontrak §12).

Alurnya:
1. apps/api mengirim pertanyaan pengelola (nama mitra sudah disamarkan) dan bagian-bagian catatan profil/SOP.
   Catatan tetap satu sumber di apps/api/src/bot/knowledge/profil-sop.md; layanan ini tidak menyimpan salinannya.
2. Setiap bagian diubah menjadi embedding Gemini (task RETRIEVAL_DOCUMENT) lalu dimasukkan ke indeks FAISS.
   Indeks disimpan di memori per sidik jari isi catatan + model, jadi bagian hanya di-embed sekali selama catatannya
   tidak berubah.
3. Pertanyaan di-embed (task RETRIEVAL_QUERY), lalu FAISS mencari bagian terdekat dengan kemiripan kosinus.

Layanan ini hanya mengembalikan id bagian dan skornya. Menyusun jawaban tetap di apps/api. Isinya hanya informasi
statis: stok, harga, omzet, dan laba tidak pernah lewat sini (AGENTS.md).
"""

import hashlib
import json
from collections import OrderedDict
from typing import List, Protocol, Sequence

import faiss
import httpx
import numpy as np

from .config import env
from .llm import LLMError

API_URL = "https://generativelanguage.googleapis.com/v1beta/models"
DEFAULT_EMBEDDING_MODEL = "gemini-embedding-001"
DIMENSION = 768
MAX_CACHED_INDEXES = 4


class EmbeddingError(LLMError):
    """Embedding gagal (kunci kosong, kuota, jaringan, atau jawaban rusak). Endpoint membalas 503."""


class Embedder(Protocol):
    model: str

    def embed_documents(self, docs: Sequence[dict]) -> np.ndarray: ...

    def embed_query(self, text: str) -> np.ndarray: ...


def _normalize(vectors: np.ndarray) -> np.ndarray:
    """gemini-embedding-001 hanya ternormalisasi pada 3072 dimensi; di 768 dimensi perlu dinormalkan sendiri."""
    vectors = np.asarray(vectors, dtype="float32")
    if vectors.ndim == 1:
        vectors = vectors[None, :]
    norms = np.linalg.norm(vectors, axis=1, keepdims=True)
    if not np.all(np.isfinite(vectors)) or np.any(norms == 0):
        raise EmbeddingError("embedding kosong atau tidak valid")
    return vectors / norms


class GeminiEmbedder:
    """Embedding lewat REST Gemini (batchEmbedContents untuk dokumen, embedContent untuk pertanyaan)."""

    def __init__(self, api_key: str = "", model: str = "", timeout: float = 10.0, client: httpx.Client = None):
        self.api_key = api_key or env("GEMINI_API_KEY")
        self.model = model or env("GEMINI_EMBEDDING_MODEL", DEFAULT_EMBEDDING_MODEL)
        self.timeout = timeout
        self.client = client

    def _post(self, method: str, body: dict) -> dict:
        if not self.api_key:
            raise EmbeddingError("GEMINI_API_KEY belum diisi")
        url = f"{API_URL}/{self.model}:{method}"
        try:
            if self.client is not None:
                res = self.client.post(url, json=body, headers={"x-goog-api-key": self.api_key}, timeout=self.timeout)
            else:
                res = httpx.post(url, json=body, headers={"x-goog-api-key": self.api_key}, timeout=self.timeout)
            res.raise_for_status()
            return res.json()
        except httpx.HTTPStatusError as exc:
            raise EmbeddingError(f"embedding gagal: {exc.response.status_code}") from exc
        except (httpx.HTTPError, ValueError) as exc:
            raise EmbeddingError(f"embedding gagal: {type(exc).__name__}") from exc

    def _request(self, text: str, task: str, title: str = None) -> dict:
        req = {
            "model": f"models/{self.model}",
            "content": {"parts": [{"text": text}]},
            "taskType": task,
            "outputDimensionality": DIMENSION,
        }
        if title:
            req["title"] = title
        return req

    def embed_documents(self, docs: Sequence[dict]) -> np.ndarray:
        body = {"requests": [self._request(d["text"], "RETRIEVAL_DOCUMENT", d["title"]) for d in docs]}
        data = self._post("batchEmbedContents", body)
        try:
            vectors = [e["values"] for e in data["embeddings"]]
        except (KeyError, TypeError) as exc:
            raise EmbeddingError("jawaban batchEmbedContents tidak dikenal") from exc
        if len(vectors) != len(docs):
            raise EmbeddingError("jumlah embedding tidak sama dengan jumlah bagian")
        return _normalize(np.array(vectors))

    def embed_query(self, text: str) -> np.ndarray:
        data = self._post("embedContent", self._request(text, "RETRIEVAL_QUERY"))
        try:
            values = data["embedding"]["values"]
        except (KeyError, TypeError) as exc:
            raise EmbeddingError("jawaban embedContent tidak dikenal") from exc
        return _normalize(np.array(values))


def fingerprint(sections: Sequence[dict], model: str) -> str:
    payload = json.dumps({"model": model, "sections": [[s["id"], s["title"], s["text"]] for s in sections]},
                         ensure_ascii=False, sort_keys=True)
    return hashlib.sha256(payload.encode()).hexdigest()


class ProfileVectorStore:
    """Indeks FAISS (IndexFlatIP di atas vektor ternormalisasi = kemiripan kosinus) per isi catatan."""

    def __init__(self, embedder: Embedder):
        self.embedder = embedder
        self._indexes: "OrderedDict[str, tuple]" = OrderedDict()

    def index_for(self, sections: Sequence[dict]):
        key = fingerprint(sections, self.embedder.model)
        if key in self._indexes:
            self._indexes.move_to_end(key)
            return self._indexes[key]
        vectors = self.embedder.embed_documents(sections)
        index = faiss.IndexFlatIP(vectors.shape[1])
        index.add(vectors)
        entry = (index, [s["id"] for s in sections])
        self._indexes[key] = entry
        while len(self._indexes) > MAX_CACHED_INDEXES:
            self._indexes.popitem(last=False)
        return entry

    def search(self, question: str, sections: Sequence[dict], limit: int = 3) -> List[dict]:
        index, ids = self.index_for(sections)
        query = self.embedder.embed_query(question)
        if query.shape[1] != index.d:
            raise EmbeddingError("dimensi embedding pertanyaan tidak sama dengan indeks")
        scores, positions = index.search(query, min(limit, len(ids)))
        return [
            {"id": ids[pos], "score": round(float(score), 4)}
            for score, pos in zip(scores[0], positions[0])
            if pos >= 0
        ]
