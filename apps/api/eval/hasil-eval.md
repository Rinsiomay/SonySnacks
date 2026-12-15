# Hasil evaluasi penerjemah bot

Rekaman `374282e06913`, 166 contoh, tanggal bisnis 2026-12-12. Model yang benar-benar menjawab (utama lalu cadangan saat 429): gemini-3.5-flash-lite 141×, gemini-3.1-flash-lite 25×.

- Tool benar: **165/166 (99.4%)**
- Benar penuh (tool, parameter yang dilabeli, dan data kurang): 162/166 (97.6%)
- Salah catat (bukan pencatatan tapi dijadikan pencatatan): **0**
- Sah ditolak (bisa dilayani tapi dijawab di luar konteks): **1**
- Macro F1: **0.995**, weighted F1: 0.994

| Intent | Jumlah | Precision | Recall | F1 |
|---|---:|---:|---:|---:|
| catat_penjualan | 46 | 1.000 | 1.000 | 1.000 |
| catat_barang_masuk | 16 | 1.000 | 1.000 | 1.000 |
| cek_stok | 29 | 1.000 | 0.966 | 0.982 |
| di_luar_konteks | 20 | 0.952 | 1.000 | 0.976 |
| tanya_ringkasan | 25 | 1.000 | 1.000 | 1.000 |
| tanya_profil | 19 | 1.000 | 1.000 | 1.000 |
| bantuan | 7 | 1.000 | 1.000 | 1.000 |
| daftar_mitra | 4 | 1.000 | 1.000 | 1.000 |

## Kesalahan

| id | Pesan | Salah di | Label | Prediksi |
|---|---|---|---|---|
| cp-014 | kacang atom 2 ke toko A | items, missing_fields | catat_penjualan ["kacang atom"] toko A | catat_penjualan ["kacang atom"] Toko A |
| cp-035 | basreng 2 bal basreng 3 bal toko A | items | catat_penjualan ["basreng","basreng"] toko A | catat_penjualan ["basreng"] Toko A |
| cs-017 | barang apa aja yg stoknya mau habis? | intent | cek_stok []  | di_luar_konteks []  |
| fu-004 | basreng | items, missing_fields | catat_penjualan ["basreng"] toko a | catat_penjualan ["basreng"] Toko A |
