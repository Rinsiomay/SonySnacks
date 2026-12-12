# Hasil evaluasi penerjemah bot

Rekaman `5cb1688411e8`, 163 contoh, tanggal bisnis 2026-12-12. Model yang benar-benar menjawab (utama lalu cadangan saat 429): gemini-3.5-flash-lite 117×, gemini-3.1-flash-lite 46×.

- Tool benar: **163/163 (100.0%)**
- Benar penuh (tool + produk + jumlah + penerima + data kurang): 163/163 (100.0%)
- Salah catat (bukan pencatatan tapi dijadikan pencatatan): **0**
- Sah ditolak (bisa dilayani tapi dijawab di luar konteks): **0**
- Macro F1: **1.000**, weighted F1: 1.000

| Intent | Jumlah | Precision | Recall | F1 |
|---|---:|---:|---:|---:|
| catat_penjualan | 46 | 1.000 | 1.000 | 1.000 |
| catat_barang_masuk | 16 | 1.000 | 1.000 | 1.000 |
| cek_stok | 28 | 1.000 | 1.000 | 1.000 |
| tanya_ringkasan | 23 | 1.000 | 1.000 | 1.000 |
| tanya_profil | 19 | 1.000 | 1.000 | 1.000 |
| bantuan | 7 | 1.000 | 1.000 | 1.000 |
| di_luar_konteks | 20 | 1.000 | 1.000 | 1.000 |
| daftar_mitra | 4 | 1.000 | 1.000 | 1.000 |

## Kesalahan

| id | Pesan | Salah di | Label | Prediksi |
|---|---|---|---|---|
