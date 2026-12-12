"""ai-service (FastAPI). Hanya dipanggil apps/api, hanya membaca database.

Jalankan: .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8001
"""

import hmac

from fastapi import Depends, FastAPI, Header
from fastapi.responses import JSONResponse

from .catalog import Catalog, db_catalog, fixture_catalog
from .config import env
from .llm import GeminiExtractor, LLMError
from .schemas import InterpretRequest, InterpretResponse
from .service import Extractor, interpret

app = FastAPI(title="Sony Snack ai-service", version="0.1.0")

_extractor = None


def get_catalog() -> Catalog:
    url = env("DATABASE_URL")
    return db_catalog(url) if url else fixture_catalog()


def get_extractor() -> Extractor:
    global _extractor
    if _extractor is None:
        _extractor = GeminiExtractor()
    return _extractor


class InternalKeyError(Exception):
    pass


def require_internal_key(x_internal_key: str = Header(default="")) -> None:
    """Kontrak §12: hanya apps/api (atau bridge demo) yang membawa kunci bersama boleh memanggil.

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
