"""ai-service (FastAPI). Hanya dipanggil apps/api, hanya membaca database.

Jalankan: .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8001
"""

import hmac

from fastapi import Depends, FastAPI, Header
from fastapi.responses import JSONResponse

from .catalog import Catalog, db_catalog, fixture_catalog
from .config import env
from .llm import GeminiExtractor, LLMError
from .forecast import ForecastError, forecast
from .rag import GeminiEmbedder, ProfileVectorStore
from .schemas import (
    ForecastRequest, ForecastResponse, InterpretRequest, InterpretResponse, ProfileSearchRequest,
    ProfileSearchResponse,
)
from .service import Extractor, interpret

app = FastAPI(
    title="Sony Snack ai-service",
    version="0.2.0",
    description=(
        "Layanan AI internal untuk apps/api. Semua endpoint /internal/* butuh header X-Internal-Key.\n\n"
        "- `POST /internal/interpret`: pesan pemilik menjadi intent dan data terstruktur (Gemini).\n"
        "- `POST /internal/forecast`: perkiraan omzet minggu dan bulan berikutnya "
        "(model SARIMAX + MA-56 dari tim Data Science).\n"
        "- `POST /internal/profile/search`: pencarian vektor (embedding Gemini + FAISS) untuk RAG profil usaha "
        "dan SOP."
    ),
)

_extractor = None
_profile_store = None


def get_catalog() -> Catalog:
    url = env("DATABASE_URL")
    return db_catalog(url) if url else fixture_catalog()


def get_extractor() -> Extractor:
    global _extractor
    if _extractor is None:
        _extractor = GeminiExtractor()
    return _extractor


def get_profile_store() -> ProfileVectorStore:
    global _profile_store
    if _profile_store is None:
        _profile_store = ProfileVectorStore(GeminiEmbedder())
    return _profile_store


class InternalKeyError(Exception):
    pass


def require_internal_key(x_internal_key: str = Header(default="")) -> None:
    """Kontrak §12: hanya apps/api (dan job perkiraannya) yang membawa kunci bersama boleh memanggil.

    Kunci server kosong berarti semua panggilan ditolak, bukan dibuka.
    """
    expected = env("AI_SERVICE_INTERNAL_KEY")
    if not expected or not hmac.compare_digest(x_internal_key.encode(), expected.encode()):
        raise InternalKeyError()


@app.exception_handler(InternalKeyError)
async def internal_key_error_handler(_, exc: InternalKeyError):
    return JSONResponse(
        status_code=401,
        media_type="application/problem+json",
        content={
            "type": "about:blank",
            "title": "Unauthorized",
            "status": 401,
            "detail": "Header X-Internal-Key tidak ada atau salah.",
            "code": "INTERNAL_KEY_INVALID",
        },
    )


@app.exception_handler(LLMError)
async def llm_error_handler(_, exc: LLMError):
    return JSONResponse(
        status_code=503,
        media_type="application/problem+json",
        content={
            "type": "about:blank",
            "title": "Service Unavailable",
            "status": 503,
            "detail": "Layanan pembaca pesan sedang tidak tersedia, coba lagi atau catat lewat web.",
            "code": "AI_UNAVAILABLE",
        },
    )


@app.exception_handler(ForecastError)
async def forecast_error_handler(_, exc: ForecastError):
    return JSONResponse(
        status_code=422,
        media_type="application/problem+json",
        content={
            "type": "about:blank",
            "title": "Unprocessable Entity",
            "status": 422,
            "detail": str(exc),
            "code": "FORECAST_INPUT_INVALID",
        },
    )


@app.get("/health")
def health():
    return {"status": "ok", "catalog": "database" if env("DATABASE_URL") else "contoh"}


@app.post("/internal/interpret", response_model=InterpretResponse, dependencies=[Depends(require_internal_key)])
def interpret_endpoint(
    req: InterpretRequest,
    catalog: Catalog = Depends(get_catalog),
    extractor: Extractor = Depends(get_extractor),
) -> InterpretResponse:
    return interpret(req.text, catalog, extractor, req.business_date,
                     summary_enabled=env("AI_INTENT_TANYA_RINGKASAN") == "1")


@app.post("/internal/forecast", response_model=ForecastResponse, dependencies=[Depends(require_internal_key)])
def forecast_endpoint(req: ForecastRequest) -> ForecastResponse:
    """Perkiraan omzet minggu dan bulan kalender berikutnya sesudah as_of_date.

    Data kurang (gerbang DS: >=14 hari teramati dari 28 hari terakhir, >=60 hari total) menghasilkan
    status insufficient_data beserta alasannya, bukan angka tebakan.
    """
    history = [{"date": h.date, "revenue": h.revenue} for h in req.history]
    return forecast(history, req.as_of_date, req.model)


@app.post("/internal/profile/search", response_model=ProfileSearchResponse,
          dependencies=[Depends(require_internal_key)])
def profile_search_endpoint(
    req: ProfileSearchRequest,
    store: ProfileVectorStore = Depends(get_profile_store),
) -> ProfileSearchResponse:
    """Cari bagian catatan profil/SOP yang paling mirip dengan pertanyaan (RAG, tahap ambil).

    Bagian di-embed sekali per isi catatan lalu disimpan di indeks FAISS di memori. Embedding gagal membalas
    503 AI_UNAVAILABLE dan apps/api kembali ke pencarian kata kunci.
    """
    sections = [s.model_dump() for s in req.sections]
    hits = store.search(req.question, sections, req.limit)
    return ProfileSearchResponse(hits=hits, embedding_model=store.embedder.model)
