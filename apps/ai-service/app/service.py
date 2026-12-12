"""Inti POST /internal/interpret: LLM membaca, kode biasa memeriksa dan mencocokkan.

Semua pagar ada di sini, tidak diserahkan ke LLM:
- intent di luar label kontrak menjadi di_luar_konteks;
- tanya_ringkasan hanya keluar bila saklarnya hidup; periode dibaca dengan aturan (dates.py);
- nama produk/penerima yang tidak benar-benar ada di pesan dianggap tidak dikenali;
- pencocokan ke katalog lewat kamus (catalog.py), tidak pernah ditebak;
- missing_fields dihitung dari aturan, bukan dari LLM;
- stok dibaca dari katalog (DB read-only), tidak pernah dari LLM atau RAG;
- mentioned_date dibaca dengan aturan (dates.py), tidak dari LLM.
"""

import re
from typing import Dict, List, Optional, Protocol, Tuple

from datetime import date

from .catalog import Catalog
from .dates import find_mentioned_date, find_period
from .schemas import INTENTS, UNITS, InterpretResponse, Item, Period

PROFILE_NOT_READY = (
    "Maaf, informasi profil usaha dan SOP belum tersedia di bot. "
    "Silakan cek dashboard atau hubungi pengelola."
)


class Extractor(Protocol):
    def extract(self, text: str) -> dict: ...


def mask_partners(text: str, partners: List[str]) -> Tuple[str, Dict[str, str]]:
    """Ganti nama mitra terdaftar dengan penanda sebelum dikirim ke LLM eksternal."""
    mapping: Dict[str, str] = {}
    for name in sorted(partners, key=len, reverse=True):  # nama terpanjang dulu
        if len(name.strip()) < 3:
            continue
        pattern = re.compile(re.escape(name), re.IGNORECASE)
        if pattern.search(text):
            token = f"MITRA_{len(mapping) + 1}"
            text = pattern.sub(token, text)
            mapping[token] = name
    return text, mapping


def _unmask(value: Optional[str], mapping: Dict[str, str]) -> Optional[str]:
    if value is None:
        return None
    for token, name in mapping.items():
        value = value.replace(token, name)
    return value


def _in_text(value: str, text: str) -> bool:
    return value.strip().lower() in text.lower()


def _clean_quantity(q):
    if isinstance(q, bool) or not isinstance(q, (int, float)):
        return None
    return int(q) if float(q).is_integer() else q


def interpret(text: str, catalog: Catalog, extractor: Extractor, business_date: date,
              summary_enabled: bool = False) -> InterpretResponse:
    """summary_enabled: saklar tanya_ringkasan. Mati = pertanyaan rekap tetap di_luar_konteks, supaya
    apps/api yang belum mengenal label ini tidak menolak jawaban (Joi) dan membalas "AI belum tersedia"."""
    res = _interpret(text, catalog, extractor, business_date, summary_enabled)
    res.mentioned_date = find_mentioned_date(text, business_date)
    return res


def _interpret(text: str, catalog: Catalog, extractor: Extractor, business_date: date,
               summary_enabled: bool) -> InterpretResponse:
    masked, mapping = mask_partners(text, catalog.partners)
    raw = extractor.extract(masked)

    intent = raw.get("intent")
    if intent not in INTENTS or (intent == "tanya_ringkasan" and not summary_enabled):
        intent = "di_luar_konteks"

    if intent == "tanya_profil":
        return InterpretResponse(intent=intent, answer_text=PROFILE_NOT_READY)
    if intent == "di_luar_konteks":
        return InterpretResponse(intent=intent)

    items: List[Item] = []
    for entry in raw.get("items") or []:
        name = _unmask((entry or {}).get("product_name_raw") or "", mapping).strip()
        if not name:
            continue
        product = catalog.match(name) if _in_text(name, text) else None
        item = Item(product_name_raw=name, product_id=product.id if product else None, matched=product is not None)
        if intent in ("catat_penjualan", "catat_barang_masuk"):
            item.quantity = _clean_quantity(entry.get("quantity"))
            unit = entry.get("unit")
            item.unit = unit if unit in UNITS else None
        elif intent == "cek_stok":
            item.stock = product.stock if product else None
        items.append(item)

    if intent == "cek_stok":
        if not items:  # usulan Q-AI-5: tanpa produk = semua produk aktif
            items = [
                Item(product_name_raw=p.name, product_id=p.id, matched=True, stock=p.stock)
                for p in catalog.products
            ]
        return InterpretResponse(intent=intent, items=items)

    if intent == "tanya_ringkasan":
        # Fungsi yang diminta + parameternya; angkanya dihitung apps/api dari PostgreSQL.
        partner = _unmask(raw.get("partner_name_raw"), mapping)
        if partner is not None and (not partner.strip() or not _in_text(partner, text)):
            partner = None
        span = find_period(text, business_date)
        period = Period(from_=span[0], to=span[1]) if span else None
        return InterpretResponse(intent=intent, items=items, partner_name_raw=partner, period=period)

    if intent == "catat_barang_masuk":
        # Barang masuk dari pabrik: tanpa penerima (kontrak §12), jadi penerima tidak pernah ditanyakan.
        missing = []
        if not items:
            missing.append("produk")
        if any(i.quantity is None for i in items):
            missing.append("jumlah")
        return InterpretResponse(intent=intent, items=items, missing_fields=missing)

    partner = _unmask(raw.get("partner_name_raw"), mapping)
    if partner is not None and (not partner.strip() or not _in_text(partner, text)):
        partner = None
    direct = bool(raw.get("pembeli_langsung"))

    missing: List[str] = []
    if not items:
        missing.append("produk")
    if any(i.quantity is None for i in items):
        missing.append("jumlah")
    if partner is None and not direct:
        missing.append("penerima")

    return InterpretResponse(intent=intent, items=items, partner_name_raw=partner, missing_fields=missing)
