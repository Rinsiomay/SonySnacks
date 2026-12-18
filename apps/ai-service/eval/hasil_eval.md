# Hasil evaluasi pembaca pesan (AI-03)

**Tanggal** 2026-12-18 · **Model** `gemini-3.5-flash-lite` · **Dataset** `data/intent_dataset_v0.jsonl` (173 contoh, katalog contoh seed)

Dibuat otomatis oleh `eval/run_eval.py`. Benar penuh berarti intent, produk, jumlah, satuan, penerima, dan `missing_fields` semuanya sesuai label.

## Ringkasan

| Ukuran | Hasil |
|---|---|
| Akurasi intent | 166/173 (96.0%) |
| Benar penuh (intent + semua isi) | 163/173 (94.2%) |
| Pertanyaan di luar konteks ditolak dengan benar | 23/24 (95.8%) |
| Pesan sah yang keliru ditolak sebagai di luar konteks | 6 |

## Per intent

| Intent | Benar penuh |
|---|---|
| `catat_penjualan` | 35/39 (89.7%) |
| `catat_barang_masuk` | 34/35 (97.1%) |
| `cek_stok` | 26/27 (96.3%) |
| `tanya_ringkasan` | 24/24 (100.0%) |
| `tanya_profil` | 21/24 (87.5%) |
| `di_luar_konteks` | 23/24 (95.8%) |

## Precision, recall, dan F1 intent per kelas

| Intent | Jumlah | Precision | Recall | F1 |
|---|---:|---:|---:|---:|
| `catat_penjualan` | 39 | 1.000 | 0.974 | 0.987 |
| `catat_barang_masuk` | 35 | 1.000 | 0.971 | 0.986 |
| `cek_stok` | 27 | 1.000 | 0.963 | 0.981 |
| `tanya_ringkasan` | 24 | 1.000 | 1.000 | 1.000 |
| `tanya_profil` | 24 | 0.955 | 0.875 | 0.913 |
| `di_luar_konteks` | 24 | 0.793 | 0.958 | 0.868 |
| **Macro F1** | 173 | | | **0.956** |

## Matriks kebingungan (baris = label, kolom = prediksi)

| | `catat_penjualan` | `catat_barang_masuk` | `cek_stok` | `tanya_ringkasan` | `tanya_profil` | `di_luar_konteks` |
|---|---|---|---|---|---|---|
| `catat_penjualan` | 38 | 0 | 0 | 0 | 0 | 1 |
| `catat_barang_masuk` | 0 | 34 | 0 | 0 | 0 | 1 |
| `cek_stok` | 0 | 0 | 26 | 0 | 0 | 1 |
| `tanya_ringkasan` | 0 | 0 | 0 | 24 | 0 | 0 |
| `tanya_profil` | 0 | 0 | 0 | 0 | 21 | 3 |
| `di_luar_konteks` | 0 | 0 | 0 | 0 | 1 | 23 |

## Kesalahan

| id | Pesan | Bagian salah | Label | Prediksi |
|---|---|---|---|---|
| cp-025 | toko A ambil 5 bal | items, missing_fields | `{"intent": "catat_penjualan", "items": [], "penerima": "toko A", "kurang": ["produk"]}` | `{"intent": "catat_penjualan", "items": [{"product_name_raw": "bal", "quantity": 5, "unit": null}], "penerima": "toko A", "kurang": []}` |
| cp-026 | catat penjualan dong | missing_fields | `{"intent": "catat_penjualan", "items": [], "penerima": null, "kurang": ["produk", "jumlah", "penerima"]}` | `{"intent": "catat_penjualan", "items": [], "penerima": null, "kurang": ["produk", "penerima"]}` |
| cp-038 | kerupuk 10 bal toko A diskon 5% | intent | `{"intent": "catat_penjualan", "items": [{"product_name_raw": "kerupuk", "quantity": 10, "unit": "bal"}], "penerima": "toko A", "kurang": []}` | `{"intent": "di_luar_konteks", "items": [], "penerima": null, "kurang": []}` |
| cp-039 | basreng yang baru masuk kirim 10 bal ke toko C | items | `{"intent": "catat_penjualan", "items": [{"product_name_raw": "basreng", "quantity": 10, "unit": "bal"}], "penerima": "toko C", "kurang": []}` | `{"intent": "catat_penjualan", "items": [{"product_name_raw": "basreng yang baru masuk", "quantity": 10, "unit": "bal"}], "penerima": "toko C", "kurang": []}` |
| bm-023 | masuk 10 bal basreng harga 9rb | intent | `{"intent": "catat_barang_masuk", "items": [{"product_name_raw": "basreng", "quantity": 10, "unit": "bal"}], "penerima": null, "kurang": []}` | `{"intent": "di_luar_konteks", "items": [], "penerima": null, "kurang": []}` |
| cs-017 | barang apa aja yg stoknya mau habis? | intent | `{"intent": "cek_stok", "items": [], "penerima": null, "kurang": []}` | `{"intent": "di_luar_konteks", "items": [], "penerima": null, "kurang": []}` |
| tp-008 | kalau ada barang rusak retur nya gimana | intent | `{"intent": "tanya_profil", "items": [], "penerima": null, "kurang": []}` | `{"intent": "di_luar_konteks", "items": [], "penerima": null, "kurang": []}` |
| tp-010 | pabriknya ambil barang dari mana aja? | intent | `{"intent": "tanya_profil", "items": [], "penerima": null, "kurang": []}` | `{"intent": "di_luar_konteks", "items": [], "penerima": null, "kurang": []}` |
| tp-024 | produk kita halal kan? ada sertifikatnya? | intent | `{"intent": "tanya_profil", "items": [], "penerima": null, "kurang": []}` | `{"intent": "di_luar_konteks", "items": [], "penerima": null, "kurang": []}` |
| dk-008 | kamu siapa sih | intent | `{"intent": "di_luar_konteks", "items": [], "penerima": null, "kurang": []}` | `{"intent": "tanya_profil", "items": [], "penerima": null, "kurang": []}` |
