"""Konfigurasi dari environment atau apps/ai-service/.env (tanpa dependensi tambahan)."""

import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent  # apps/ai-service
DATA_DIR = ROOT / "data"
ENV_FILE = ROOT / ".env"


def _load_env_file() -> dict:
    values = {}
    if ENV_FILE.exists():
        for line in ENV_FILE.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, _, val = line.partition("=")
            values[key.strip()] = val.strip().strip('"').strip("'")
    return values


_FILE_VALUES = _load_env_file()


def env(name: str, default: str = "") -> str:
    """Environment variable menang atas isi .env."""
    return os.environ.get(name) or _FILE_VALUES.get(name) or default
