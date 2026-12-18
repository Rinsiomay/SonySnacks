# Hasil evaluasi penerjemah bot

Rekaman `18cc910cc507`, 193 contoh, tanggal bisnis 2026-12-12. Model yang benar-benar menjawab (utama lalu cadangan saat 429): gemini-3.5-flash-lite 172×, gemini-3.1-flash-lite 21×.

- Tool benar: **193/193 (100.0%)**
- Benar penuh (tool, parameter yang dilabeli, dan data kurang): 192/193 (99.5%)
- Harga, potongan, dan klarifikasi: **10/10**
- Penerima campuran: 4 contoh, salah dinilai di semua baris: **0**
- Salah catat (bukan pencatatan tapi dijadikan pencatatan): **0**
- Sah ditolak (bisa dilayani tapi dijawab di luar konteks): **0**
- Macro F1: **1.000**, weighted F1: 1.000

| Intent | Jumlah | Precision | Recall | F1 |
|---|---:|---:|---:|---:|
| catat_penjualan | 65 | 1.000 | 1.000 | 1.000 |
| catat_barang_masuk | 24 | 1.000 | 1.000 | 1.000 |
| cek_stok | 29 | 1.000 | 1.000 | 1.000 |
| tanya_ringkasan | 25 | 1.000 | 1.000 | 1.000 |
| tanya_profil | 19 | 1.000 | 1.000 | 1.000 |
| bantuan | 7 | 1.000 | 1.000 | 1.000 |
| di_luar_konteks | 20 | 1.000 | 1.000 | 1.000 |
| daftar_mitra | 4 | 1.000 | 1.000 | 1.000 |

## Kesalahan

| id | Pesan | Salah di | Label | Prediksi |
|---|---|---|---|---|
| fu-004 | basreng | items, missing_fields | catat_penjualan ["basreng"] toko a | catat_penjualan ["basreng"] Toko A |
