"""Validasi dataset contoh pesan intent (AI-02).

Pemakaian:
    python apps/ai-service/scripts/validate_dataset.py [path_dataset.jsonl]

Hanya memakai pustaka standar Python. Keluar dengan kode 1 bila ada kesalahan.
Aturan mengikuti apps/ai-service/docs/definisi-intent.md §4.
"""

from __future__ import annotations

import json
import sys
from collections import Counter
from pathlib import Path

INTENTS = {"catat_penjualan", "catat_barang_masuk", "cek_stok", "tanya_ringkasan", "tanya_profil", "di_luar_konteks"}
UNITS = {"pak", "toples", "bal"}
MISSING_FIELDS = {"produk", "jumlah", "penerima"}
REQUIRED_KEYS = {"id", "text", "intent", "items", "partner_name_raw", "missing_fields", "catatan"}
ITEM_KEYS = {"product_name_raw", "quantity", "unit"}
MIN_DI_LUAR_KONTEKS = 10  # PRD FR-16: minimal 10 pertanyaan di luar konteks
# Keseimbangan kelas (AI-03): kelas terkecil minimal separuh kelas terbesar. Alasannya di README ai-service.
MIN_RASIO_KELAS = 0.5

DEFAULT_PATH = Path(__file__).resolve().parent.parent / "data" / "intent_dataset_v0.jsonl"


def check_row(row: dict) -> list[str]:
    errors: list[str] = []
    keys = set(row)
    if keys != REQUIRED_KEYS:
        errors.append(f"kunci tidak sesuai: kurang {sorted(REQUIRED_KEYS - keys)}, lebih {sorted(keys - REQUIRED_KEYS)}")
        return errors

    text = row["text"]
    text_lower = text.lower()
    intent = row["intent"]

    if not isinstance(text, str) or not text.strip():
        errors.append("text kosong")
    if intent not in INTENTS:
        errors.append(f"intent tidak dikenal: {intent!r}")

    items = row["items"]
    if not isinstance(items, list):
        errors.append("items harus list")
        items = []
    for i, item in enumerate(items):
        if not isinstance(item, dict) or set(item) != ITEM_KEYS:
            errors.append(f"items[{i}] harus punya kunci {sorted(ITEM_KEYS)}")
            continue
        name = item["product_name_raw"]
        if not isinstance(name, str) or not name.strip():
            errors.append(f"items[{i}].product_name_raw kosong")
        elif name.lower() not in text_lower:
            errors.append(f"items[{i}].product_name_raw {name!r} tidak ada di text")
        qty = item["quantity"]
        if qty is not None and (isinstance(qty, bool) or not isinstance(qty, (int, float))):
            errors.append(f"items[{i}].quantity harus angka atau null")
        if item["unit"] is not None and item["unit"] not in UNITS:
            errors.append(f"items[{i}].unit tidak dikenal: {item['unit']!r}")

    partner = row["partner_name_raw"]
    if partner is not None:
        if not isinstance(partner, str) or partner.lower() not in text_lower:
            errors.append(f"partner_name_raw {partner!r} tidak ada di text")

    missing = row["missing_fields"]
    if not isinstance(missing, list) or not set(missing) <= MISSING_FIELDS:
        errors.append(f"missing_fields hanya boleh {sorted(MISSING_FIELDS)}")
        missing = []

    if intent == "catat_penjualan":
        if not items and "produk" not in missing:
            errors.append("catat_penjualan tanpa items harus punya 'produk' di missing_fields")
        if any(it.get("quantity") is None for it in items if isinstance(it, dict)) and "jumlah" not in missing:
            errors.append("ada item tanpa quantity tetapi 'jumlah' tidak di missing_fields")
        if partner is not None and "penerima" in missing:
            errors.append("partner_name_raw terisi tetapi 'penerima' di missing_fields")
    elif intent == "tanya_ringkasan":
        if missing:
            errors.append("tanya_ringkasan tidak memakai missing_fields")
        if any(it.get("quantity") is not None or it.get("unit") is not None for it in items if isinstance(it, dict)):
            errors.append("tanya_ringkasan tidak melabeli quantity atau unit")
    elif intent == "catat_barang_masuk":
        if partner is not None:
            errors.append("catat_barang_masuk tidak punya penerima: partner_name_raw harus null")
        if "penerima" in missing:
            errors.append("catat_barang_masuk tidak menanyakan penerima")
        if not items and "produk" not in missing:
            errors.append("catat_barang_masuk tanpa items harus punya 'produk' di missing_fields")
        if any(it.get("quantity") is None for it in items if isinstance(it, dict)) and "jumlah" not in missing:
            errors.append("ada item tanpa quantity tetapi 'jumlah' tidak di missing_fields")
    else:
        if partner is not None:
            errors.append(f"partner_name_raw hanya untuk catat_penjualan, bukan {intent}")
        if missing:
            errors.append(f"missing_fields hanya untuk intent pencatatan, bukan {intent}")
        if intent == "cek_stok":
            if any(it.get("quantity") is not None or it.get("unit") is not None for it in items if isinstance(it, dict)):
                errors.append("cek_stok tidak melabeli quantity atau unit")
        elif items:
            errors.append(f"items harus kosong untuk {intent}")

    return errors


def main() -> int:
    path = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_PATH
    errors: list[str] = []
    rows: list[dict] = []

    for lineno, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        if not line.strip():
            continue
        try:
            row = json.loads(line)
        except json.JSONDecodeError as exc:
            errors.append(f"baris {lineno}: JSON tidak valid ({exc})")
            continue
        rows.append(row)
        for err in check_row(row):
            errors.append(f"baris {lineno} ({row.get('id')}): {err}")

    ids = Counter(r.get("id") for r in rows)
    errors += [f"id ganda: {i}" for i, n in ids.items() if n > 1]
    texts = Counter(str(r.get("text", "")).strip().lower() for r in rows)
    errors += [f"text ganda: {t!r}" for t, n in texts.items() if n > 1]

    per_intent = Counter(r.get("intent") for r in rows)
    if per_intent["di_luar_konteks"] < MIN_DI_LUAR_KONTEKS:
        errors.append(f"di_luar_konteks minimal {MIN_DI_LUAR_KONTEKS}, ada {per_intent['di_luar_konteks']}")
    counts = [per_intent[i] for i in INTENTS]
    rasio = min(counts) / max(counts) if max(counts) else 0.0
    if rasio < MIN_RASIO_KELAS:
        errors.append(f"kelas tidak seimbang: rasio terkecil/terbesar {rasio:.2f}, minimal {MIN_RASIO_KELAS}")
    for intent in sorted(INTENTS - set(per_intent)):
        errors.append(f"intent {intent} belum punya contoh")

    menunggu = sum(1 for r in rows if str(r.get("catatan", "")).startswith("MENUNGGU"))

    print(f"Dataset: {path}")
    print(f"Total contoh: {len(rows)}")
    for intent in sorted(INTENTS):
        print(f"  {intent:<18} {per_intent[intent]}")
    print(f"Rasio kelas terkecil/terbesar: {rasio:.2f} (minimal {MIN_RASIO_KELAS})")
    print(f"Menunggu keputusan ketua tim: {menunggu}")

    if errors:
        print(f"\n{len(errors)} kesalahan:")
        for err in errors:
            print(f"  - {err}")
        return 1
    print("\nOK, semua aturan terpenuhi.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
