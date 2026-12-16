# Hasil evaluasi pembaca pesan (AI-03)

**Tanggal** 2026-12-16 · **Model** `gemini-3.1-flash-lite` · **Dataset** `data/intent_dataset_v0.jsonl` (152 contoh, katalog contoh seed)

Dibuat otomatis oleh `eval/run_eval.py`. Benar penuh berarti intent, produk, jumlah, satuan, penerima, dan `missing_fields` semuanya sesuai label.

## Ringkasan

| Ukuran | Hasil |
|---|---|
| Akurasi intent | 145/152 (95.4%) |
| Benar penuh (intent + semua isi) | 142/152 (93.4%) |
| Pertanyaan di luar konteks ditolak dengan benar | 22/24 (91.7%) |
| Pesan sah yang keliru ditolak sebagai di luar konteks | 5 |

## Per intent

| Intent | Benar penuh |
|---|---|
| `catat_penjualan` | 37/39 (94.9%) |
| `catat_barang_masuk` | 25/27 (92.6%) |
| `cek_stok` | 27/27 (100.0%) |
| `tanya_ringkasan` | 15/15 (100.0%) |
| `tanya_profil` | 16/20 (80.0%) |
| `di_luar_konteks` | 22/24 (91.7%) |

## Matriks kebingungan (baris = label, kolom = prediksi)

| | `catat_penjualan` | `catat_barang_masuk` | `cek_stok` | `tanya_ringkasan` | `tanya_profil` | `di_luar_konteks` |
|---|---|---|---|---|---|---|
| `catat_penjualan` | 38 | 0 | 0 | 0 | 0 | 1 |
| `catat_barang_masuk` | 0 | 27 | 0 | 0 | 0 | 0 |
| `cek_stok` | 0 | 0 | 27 | 0 | 0 | 0 |
| `tanya_ringkasan` | 0 | 0 | 0 | 15 | 0 | 0 |
| `tanya_profil` | 0 | 0 | 0 | 0 | 16 | 4 |
| `di_luar_konteks` | 0 | 0 | 0 | 1 | 1 | 22 |

## Kesalahan

| id | Pesan | Bagian salah | Label | Prediksi |
|---|---|---|---|---|
| cp-026 | catat penjualan dong | missing_fields | `{"intent": "catat_penjualan", "items": [], "penerima": null, "kurang": ["produk", "jumlah", "penerima"]}` | `{"intent": "catat_penjualan", "items": [], "penerima": null, "kurang": ["produk", "penerima"]}` |
| cp-038 | kerupuk 10 bal toko A diskon 5% | intent | `{"intent": "catat_penjualan", "items": [{"product_name_raw": "kerupuk", "quantity": 10, "unit": "bal"}], "penerima": "toko A", "kurang": []}` | `{"intent": "di_luar_konteks", "items": [], "penerima": null, "kurang": []}` |
| bm-009 | masuk dari pabrik 25 bal | items, missing_fields | `{"intent": "catat_barang_masuk", "items": [], "penerima": null, "kurang": ["produk"]}` | `{"intent": "catat_barang_masuk", "items": [{"product_name_raw": "25 bal", "quantity": 25, "unit": "bal"}], "penerima": null, "kurang": []}` |
| bm-022 | kiriman pabrik hari ini 30 pak | items, missing_fields | `{"intent": "catat_barang_masuk", "items": [], "penerima": null, "kurang": ["produk"]}` | `{"intent": "catat_barang_masuk", "items": [{"product_name_raw": "kiriman pabrik", "quantity": 30, "unit": "pak"}], "penerima": null, "kurang": []}` |
| tp-008 | kalau ada barang rusak retur nya gimana | intent | `{"intent": "tanya_profil", "items": [], "penerima": null, "kurang": []}` | `{"intent": "di_luar_konteks", "items": [], "penerima": null, "kurang": []}` |
| tp-010 | pabriknya ambil barang dari mana aja? | intent | `{"intent": "tanya_profil", "items": [], "penerima": null, "kurang": []}` | `{"intent": "di_luar_konteks", "items": [], "penerima": null, "kurang": []}` |
| tp-013 | kapan biasanya stok bulanan dihitung? | intent | `{"intent": "tanya_profil", "items": [], "penerima": null, "kurang": []}` | `{"intent": "di_luar_konteks", "items": [], "penerima": null, "kurang": []}` |
| tp-015 | kategori produk kita apa aja | intent | `{"intent": "tanya_profil", "items": [], "penerima": null, "kurang": []}` | `{"intent": "di_luar_konteks", "items": [], "penerima": null, "kurang": []}` |
| dk-008 | kamu siapa sih | intent | `{"intent": "di_luar_konteks", "items": [], "penerima": null, "kurang": []}` | `{"intent": "tanya_profil", "items": [], "penerima": null, "kurang": []}` |
| dk-026 | hari ini masuk berapa bal? | intent | `{"intent": "di_luar_konteks", "items": [], "penerima": null, "kurang": []}` | `{"intent": "tanya_ringkasan", "items": [], "penerima": null, "kurang": []}` |

## Catatan pengukuran 16 Des 2026 (ditulis manual)

- Model utama `gemini-3.5-flash-lite` sudah dicoba lebih dulu, tetapi kuota harian tier gratis habis setelah 108 dari 152 contoh. Pada 108 contoh itu, 102 benar penuh. Kesalahannya ada di cp-025 (items, missing_fields), cp-026 (missing_fields), cp-038 (intent), bm-018 "tambah stok atom 6 pak dari pabrik" (intent), bm-023 "masuk 10 bal basreng harga 9rb" (intent), dan cs-017 (intent). Hasil penuh 152 contoh di atas memakai model cadangan `gemini-3.1-flash-lite`.
- Kedua kesalahan barang masuk pada model cadangan (bm-009 dan bm-022) aman saat runtime. Teks yang tersalin sebagai produk ("25 bal", "kiriman pabrik") tidak cocok ke katalog, jadi `matched=false` dan Express menanyakan produknya tanpa menyimpan apa pun.
- Tidak ada pesan non-pencatatan yang keliru dibaca sebagai `catat_penjualan` atau `catat_barang_masuk`. Tidak ada salah catat.
- Prompt `app/llm.py` tidak diubah, jadi contoh baru tetap berfungsi sebagai data uji dan tidak bocor ke prompt.
