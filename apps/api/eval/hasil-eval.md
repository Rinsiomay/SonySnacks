# Hasil evaluasi penerjemah bot

Rekaman `5e13b46a9f20`, 185 contoh, tanggal bisnis 2026-12-12. Model yang benar-benar menjawab (utama lalu cadangan saat 429): gemini-3.1-flash-lite 7×, gemini-3.5-flash-lite 178×.

- Tool benar: **183/185 (98.9%)**
- Benar penuh (tool, parameter yang dilabeli, dan data kurang): 181/185 (97.8%)
- Harga, potongan, dan klarifikasi: **10/10**
- Penerima campuran: 4 contoh, salah dinilai di semua baris: **0**
- Salah catat (bukan pencatatan tapi dijadikan pencatatan): **0**
- Sah ditolak (bisa dilayani tapi dijawab di luar konteks): **1**
- Macro F1: **0.989**, weighted F1: 0.989

| Intent | Jumlah | Precision | Recall | F1 |
|---|---:|---:|---:|---:|
| catat_penjualan | 65 | 1.000 | 1.000 | 1.000 |
| catat_barang_masuk | 16 | 1.000 | 1.000 | 1.000 |
| cek_stok | 29 | 0.966 | 0.966 | 0.966 |
| di_luar_konteks | 20 | 0.950 | 0.950 | 0.950 |
| tanya_ringkasan | 25 | 1.000 | 1.000 | 1.000 |
| tanya_profil | 19 | 1.000 | 1.000 | 1.000 |
| bantuan | 7 | 1.000 | 1.000 | 1.000 |
| daftar_mitra | 4 | 1.000 | 1.000 | 1.000 |

## Kesalahan

| id | Pesan | Salah di | Label | Prediksi |
|---|---|---|---|---|
| cp-013 | ambil 5 basreng toko B | items, missing_fields | catat_penjualan ["basreng"] toko B | catat_penjualan ["basreng"] Toko B |
| cs-017 | barang apa aja yg stoknya mau habis? | intent | cek_stok []  | di_luar_konteks []  |
| dk-026 | hari ini masuk berapa bal? | intent | di_luar_konteks []  | cek_stok []  |
| fu-004 | basreng | items, missing_fields | catat_penjualan ["basreng"] toko a | catat_penjualan ["basreng"] Toko A |
