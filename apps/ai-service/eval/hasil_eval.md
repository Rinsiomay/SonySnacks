# Hasil evaluasi pembaca pesan (AI-03)

**Tanggal** 2026-12-05 · **Model** `gemini-3.5-flash-lite` · **Dataset** `data/intent_dataset_v0.jsonl` (108 contoh, katalog contoh seed)

Dibuat otomatis oleh `eval/run_eval.py`. Benar penuh berarti intent, produk, jumlah, satuan, penerima, dan `missing_fields` semuanya sesuai label.

## Ringkasan

| Ukuran | Hasil |
|---|---|
| Akurasi intent | 100/108 (92.6%) |
| Benar penuh (intent + semua isi) | 99/108 (91.7%) |
| Pertanyaan di luar konteks ditolak dengan benar | 25/25 (100.0%) |
| Pesan sah yang keliru ditolak sebagai di luar konteks | 8 |

## Per intent

| Intent | Benar penuh |
|---|---|
| `catat_penjualan` | 35/38 (92.1%) |
| `cek_stok` | 24/25 (96.0%) |
| `tanya_profil` | 15/20 (75.0%) |
| `di_luar_konteks` | 25/25 (100.0%) |

## Matriks kebingungan (baris = label, kolom = prediksi)

| | `catat_penjualan` | `cek_stok` | `tanya_profil` | `di_luar_konteks` |
|---|---|---|---|---|
| `catat_penjualan` | 36 | 0 | 0 | 2 |
| `cek_stok` | 0 | 24 | 0 | 1 |
| `tanya_profil` | 0 | 0 | 15 | 5 |
| `di_luar_konteks` | 0 | 0 | 0 | 25 |

## Kesalahan

| id | Pesan | Bagian salah | Label | Prediksi |
|---|---|---|---|---|
| cp-026 | catat penjualan dong | missing_fields | `{"intent": "catat_penjualan", "items": [], "penerima": null, "kurang": ["produk", "jumlah", "penerima"]}` | `{"intent": "catat_penjualan", "items": [], "penerima": null, "kurang": ["produk", "penerima"]}` |
| cp-036 | kemarin toko B ambil 5 bal basreng | intent | `{"intent": "catat_penjualan", "items": [{"product_name_raw": "basreng", "quantity": 5, "unit": "bal"}], "penerima": "toko B", "kurang": []}` | `{"intent": "di_luar_konteks", "items": [], "penerima": null, "kurang": []}` |
| cp-038 | kerupuk 10 bal toko A diskon 5% | intent | `{"intent": "catat_penjualan", "items": [{"product_name_raw": "kerupuk", "quantity": 10, "unit": "bal"}], "penerima": "toko A", "kurang": []}` | `{"intent": "di_luar_konteks", "items": [], "penerima": null, "kurang": []}` |
| cs-017 | barang apa aja yg stoknya mau habis? | intent | `{"intent": "cek_stok", "items": [], "penerima": null, "kurang": []}` | `{"intent": "di_luar_konteks", "items": [], "penerima": null, "kurang": []}` |
| tp-007 | sop terima barang dari pabrik apa aja? | intent | `{"intent": "tanya_profil", "items": [], "penerima": null, "kurang": []}` | `{"intent": "di_luar_konteks", "items": [], "penerima": null, "kurang": []}` |
| tp-008 | kalau ada barang rusak retur nya gimana | intent | `{"intent": "tanya_profil", "items": [], "penerima": null, "kurang": []}` | `{"intent": "di_luar_konteks", "items": [], "penerima": null, "kurang": []}` |
| tp-010 | pabriknya ambil barang dari mana aja? | intent | `{"intent": "tanya_profil", "items": [], "penerima": null, "kurang": []}` | `{"intent": "di_luar_konteks", "items": [], "penerima": null, "kurang": []}` |
| tp-013 | kapan biasanya stok bulanan dihitung? | intent | `{"intent": "tanya_profil", "items": [], "penerima": null, "kurang": []}` | `{"intent": "di_luar_konteks", "items": [], "penerima": null, "kurang": []}` |
| tp-015 | kategori produk kita apa aja | intent | `{"intent": "tanya_profil", "items": [], "penerima": null, "kurang": []}` | `{"intent": "di_luar_konteks", "items": [], "penerima": null, "kurang": []}` |
