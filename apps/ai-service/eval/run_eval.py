"""Evaluasi pembaca pesan terhadap dataset AI-02.

Pemakaian (dari apps/ai-service):
    .venv/bin/python -m eval.run_eval [--jeda 4]

Respons Gemini disimpan di eval/.cache/ (diabaikan git), jadi kalau terhenti karena
kuota, jalankan ulang dan contoh yang sudah dijawab tidak dikirim lagi.
Hasil ditulis ke eval/hasil_eval.md.
"""

import argparse
import hashlib
import json
import time
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path

from app.catalog import fixture_catalog
from app.config import DATA_DIR
from app.llm import SYSTEM_PROMPT, GeminiExtractor
from app.schemas import INTENTS
from app.service import interpret

EVAL_DIR = Path(__file__).resolve().parent
DATASET = DATA_DIR / "intent_dataset_v0.jsonl"


class CachedExtractor:
    def __init__(self, inner: GeminiExtractor, jeda: float):
        self.inner = inner
        self.jeda = jeda
        # Cache per model DAN per versi prompt: jawaban dari prompt lama tidak boleh dipakai ulang.
        prompt_id = hashlib.sha256(SYSTEM_PROMPT.encode()).hexdigest()[:10]
        self.path = EVAL_DIR / ".cache" / f"{inner.model}-{prompt_id}.json"
        self.path.parent.mkdir(exist_ok=True)
        self.cache = json.loads(self.path.read_text()) if self.path.exists() else {}

    def extract(self, text: str) -> dict:
        if text not in self.cache:
            time.sleep(self.jeda)
            self.cache[text] = self.inner.extract(text)
            self.path.write_text(json.dumps(self.cache, ensure_ascii=False, indent=1))
        return self.cache[text]


def norm_items(items, with_qty: bool):
    out = []
    for it in items:
        name = (it["product_name_raw"] if isinstance(it, dict) else it.product_name_raw).strip().lower()
        if with_qty:
            q = it["quantity"] if isinstance(it, dict) else it.quantity
            u = it["unit"] if isinstance(it, dict) else it.unit
            out.append((name, q, u))
        else:
            out.append((name,))
    return sorted(out, key=str)


def compare(row: dict, res, n_products: int) -> list:
    """Kembalikan daftar bagian yang salah (kosong = benar semua)."""
    wrong = []
    if res.intent != row["intent"]:
        return ["intent"]
    if row["intent"] in ("catat_penjualan", "catat_barang_masuk"):
        if norm_items(res.items, True) != norm_items(row["items"], True):
            wrong.append("items")
        exp_partner = (row["partner_name_raw"] or "").lower()
        if (res.partner_name_raw or "").lower() != exp_partner:
            wrong.append("penerima")
        if sorted(res.missing_fields) != sorted(row["missing_fields"]):
            wrong.append("missing_fields")
    elif row["intent"] == "tanya_ringkasan":
        if norm_items(res.items, False) != norm_items(row["items"], False):
            wrong.append("items")
        if (res.partner_name_raw or "").lower() != (row["partner_name_raw"] or "").lower():
            wrong.append("penerima")
    elif row["intent"] == "cek_stok":
        if row["items"]:
            if norm_items(res.items, False) != norm_items(row["items"], False):
                wrong.append("items")
        elif not (len(res.items) == n_products and all(i.matched for i in res.items)):
            wrong.append("items")
    return wrong


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--jeda", type=float, default=4.0, help="detik antar panggilan baru ke Gemini")
    args = parser.parse_args()

    rows = [json.loads(l) for l in DATASET.read_text(encoding="utf-8").splitlines() if l.strip()]
    catalog = fixture_catalog()
    extractor = CachedExtractor(GeminiExtractor(), args.jeda)

    confusion = defaultdict(Counter)
    per_intent = defaultdict(lambda: [0, 0])  # benar, total
    field_errors = Counter()
    failures = []
    for i, row in enumerate(rows, 1):
        res = interpret(row["text"], catalog, extractor, date.today(), summary_enabled=True)
        confusion[row["intent"]][res.intent] += 1
        wrong = compare(row, res, len(catalog.products))
        per_intent[row["intent"]][1] += 1
        if wrong:
            field_errors.update(wrong)
            failures.append((row, res, wrong))
        else:
            per_intent[row["intent"]][0] += 1
        print(f"[{i}/{len(rows)}] {'OK ' if not wrong else 'SALAH ' + ','.join(wrong)} {row['id']}", flush=True)

    total = len(rows)
    intent_ok = sum(confusion[k][k] for k in INTENTS)
    exact_ok = total - len(failures)
    dk = confusion["di_luar_konteks"]
    dk_total = sum(dk.values())
    false_reject = sum(confusion[k]["di_luar_konteks"] for k in INTENTS if k != "di_luar_konteks")

    lines = [
        "# Hasil evaluasi pembaca pesan (AI-03)",
        "",
        f"**Tanggal** {date.today().isoformat()} · **Model** `{extractor.inner.model}` · **Dataset** `data/intent_dataset_v0.jsonl` ({total} contoh, katalog contoh seed)",
        "",
        "Dibuat otomatis oleh `eval/run_eval.py`. Benar penuh berarti intent, produk, jumlah, satuan, penerima, dan `missing_fields` semuanya sesuai label.",
        "",
        "## Ringkasan",
        "",
        "| Ukuran | Hasil |",
        "|---|---|",
        f"| Akurasi intent | {intent_ok}/{total} ({intent_ok / total:.1%}) |",
        f"| Benar penuh (intent + semua isi) | {exact_ok}/{total} ({exact_ok / total:.1%}) |",
        f"| Pertanyaan di luar konteks ditolak dengan benar | {dk['di_luar_konteks']}/{dk_total} ({dk['di_luar_konteks'] / dk_total:.1%}) |",
        f"| Pesan sah yang keliru ditolak sebagai di luar konteks | {false_reject} |",
        "",
        "## Per intent",
        "",
        "| Intent | Benar penuh |",
        "|---|---|",
    ]
    for k in INTENTS:
        ok, n = per_intent[k]
        lines.append(f"| `{k}` | {ok}/{n} ({ok / n:.1%}) |")
    # Precision, recall, dan F1 intent per kelas. Macro F1 memberi bobot sama ke tiap kelas, jadi kelas
    # yang contohnya lebih banyak tidak menutupi kelas kecil (keseimbangan kelas, README ai-service).
    f1s = []
    lines += ["", "## Precision, recall, dan F1 intent per kelas", "",
              "| Intent | Jumlah | Precision | Recall | F1 |", "|---|---:|---:|---:|---:|"]
    for k in INTENTS:
        tp = confusion[k][k]
        predicted = sum(confusion[label][k] for label in INTENTS)
        actual = sum(confusion[k].values())
        prec = tp / predicted if predicted else 0.0
        rec = tp / actual if actual else 0.0
        f1 = 2 * prec * rec / (prec + rec) if prec + rec else 0.0
        f1s.append(f1)
        lines.append(f"| `{k}` | {actual} | {prec:.3f} | {rec:.3f} | {f1:.3f} |")
    lines.append(f"| **Macro F1** | {total} | | | **{sum(f1s) / len(f1s):.3f}** |")
    lines += ["", "## Matriks kebingungan (baris = label, kolom = prediksi)", "", "| | " + " | ".join(f"`{k}`" for k in INTENTS) + " |", "|---|" + "---|" * len(INTENTS)]
    for k in INTENTS:
        lines.append(f"| `{k}` | " + " | ".join(str(confusion[k][p]) for p in INTENTS) + " |")
    lines += ["", "## Kesalahan", ""]
    if not failures:
        lines.append("Tidak ada.")
    else:
        lines += ["| id | Pesan | Bagian salah | Label | Prediksi |", "|---|---|---|---|---|"]
        for row, res, wrong in failures:
            exp = {"intent": row["intent"], "items": row["items"], "penerima": row["partner_name_raw"], "kurang": row["missing_fields"]}
            got = {"intent": res.intent, "items": [i.model_dump(include={"product_name_raw", "quantity", "unit"}) for i in res.items][:3],
                   "penerima": res.partner_name_raw, "kurang": res.missing_fields}
            cell = lambda d: json.dumps(d, ensure_ascii=False).replace("|", "\\|")
            lines.append(f"| {row['id']} | {row['text']} | {', '.join(wrong)} | `{cell(exp)}` | `{cell(got)}` |")
    (EVAL_DIR / "hasil_eval.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"\nAkurasi intent {intent_ok}/{total}, benar penuh {exact_ok}/{total}, macro F1 {sum(f1s) / len(f1s):.3f}. Hasil: eval/hasil_eval.md")


if __name__ == "__main__":
    main()
