"""Katalog produk dan pencocokan nama (kode biasa, bukan LLM).

Aturan: nama yang tidak dikenali tidak pernah ditebak. Pencocokan hanya terjadi bila
nama persis ada di kamus/nama resmi, atau sangat mirip (typo) dengan TEPAT SATU produk.

Sumber data:
- DbCatalog: PostgreSQL dengan koneksi read-only (ai-service dilarang menulis).
- FixtureCatalog: data/katalog_contoh.json, salinan seed dummy untuk pengembangan.
"""

import difflib
import json
import re
from dataclasses import dataclass
from typing import Dict, List, Optional

from .config import DATA_DIR

FUZZY_THRESHOLD = 0.85


@dataclass(frozen=True)
class Product:
    id: str
    sku: str
    name: str
    unit: str
    stock: int


def normalize(text: str) -> str:
    text = re.sub(r"[^\w\s]", " ", text.lower())
    return re.sub(r"\s+", " ", text).strip()


class Catalog:
    def __init__(self, products: List[Product], partners: List[str], kamus: Dict[str, List[str]]):
        self.products = products
        self.partners = partners
        self._by_sku = {p.sku: p for p in products}
        self._alias: Dict[str, str] = {}
        for p in products:
            self._alias[normalize(p.name)] = p.sku
        for sku, aliases in kamus.items():
            if sku in self._by_sku:
                for a in aliases:
                    self._alias[normalize(a)] = sku

    def match(self, name_raw: str) -> Optional[Product]:
        key = normalize(name_raw)
        if not key:
            return None
        if key in self._alias:
            return self._by_sku[self._alias[key]]
        candidates = {
            sku
            for alias, sku in self._alias.items()
            if difflib.SequenceMatcher(None, key, alias).ratio() >= FUZZY_THRESHOLD
        }
        if len(candidates) == 1:
            return self._by_sku[candidates.pop()]
        return None


def load_kamus() -> Dict[str, List[str]]:
    raw = json.loads((DATA_DIR / "kamus_nama_produk.json").read_text(encoding="utf-8"))
    return {k: v for k, v in raw.items() if not k.startswith("_")}


def fixture_catalog() -> Catalog:
    raw = json.loads((DATA_DIR / "katalog_contoh.json").read_text(encoding="utf-8"))
    products = [Product(**p) for p in raw["products"]]
    return Catalog(products, raw["partners"], load_kamus())


def db_catalog(database_url: str) -> Catalog:
    import psycopg

    with psycopg.connect(database_url, connect_timeout=5) as conn:
        conn.read_only = True  # pagar kedua; user DB-nya juga sebaiknya hanya punya SELECT
        with conn.cursor() as cur:
            cur.execute("SELECT id::text, sku, name, unit, stock FROM products WHERE active ORDER BY sku")
            products = [Product(*row) for row in cur.fetchall()]
            cur.execute("SELECT name FROM partners WHERE active")
            partners = [row[0] for row in cur.fetchall()]
    return Catalog(products, partners, load_kamus())
