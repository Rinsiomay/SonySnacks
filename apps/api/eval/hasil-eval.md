# Hasil evaluasi penerjemah bot

Rekaman `c1cec4b60dc4`, 173 contoh, tanggal bisnis 2026-12-12. Model yang benar-benar menjawab (utama lalu cadangan saat 429): gemini-3.5-flash-lite 155×, gemini-3.1-flash-lite 18×.

- Tool benar: **171/173 (98.8%)**
- Benar penuh (tool, parameter yang dilabeli, dan data kurang): 167/173 (96.5%)
- Harga, potongan, dan klarifikasi: **9/9**
- Salah catat (bukan pencatatan tapi dijadikan pencatatan): **0**
- Sah ditolak (bisa dilayani tapi dijawab di luar konteks): **2**
- Macro F1: **0.988**, weighted F1: 0.989

| Intent | Jumlah | Precision | Recall | F1 |
|---|---:|---:|---:|---:|
| catat_penjualan | 53 | 1.000 | 1.000 | 1.000 |
| catat_barang_masuk | 16 | 1.000 | 1.000 | 1.000 |
| cek_stok | 29 | 1.000 | 0.966 | 0.982 |
| di_luar_konteks | 20 | 0.909 | 1.000 | 0.952 |
| tanya_ringkasan | 25 | 1.000 | 1.000 | 1.000 |
| tanya_profil | 19 | 1.000 | 0.947 | 0.973 |
| bantuan | 7 | 1.000 | 1.000 | 1.000 |
| daftar_mitra | 4 | 1.000 | 1.000 | 1.000 |

## Kesalahan

| id | Pesan | Salah di | Label | Prediksi |
|---|---|---|---|---|
| cp-013 | ambil 5 basreng toko B | items, missing_fields | catat_penjualan ["basreng"] toko B | catat_penjualan ["basreng"] Toko B |
| cp-014 | kacang atom 2 ke toko A | items, missing_fields | catat_penjualan ["kacang atom"] toko A | catat_penjualan ["kacang atom"] Toko A |
| cp-035 | basreng 2 bal basreng 3 bal toko A | items | catat_penjualan ["basreng","basreng"] toko A | catat_penjualan ["basreng"] Toko A |
| cs-017 | barang apa aja yg stoknya mau habis? | intent | cek_stok []  | di_luar_konteks []  |
| tp-010 | pabriknya ambil barang dari mana aja? | intent | tanya_profil []  | di_luar_konteks []  |
| fu-004 | basreng | items, missing_fields | catat_penjualan ["basreng"] toko a | catat_penjualan ["basreng"] Toko A |
