# Panduan serah terima Data Science ke Full-Stack dan Next-Gen AI (bahan untuk `H-02`)

Panduan ini membantu tim **Full-Stack** (`apps/api`, `apps/web`) dan **Next-Gen AI** (`apps/ai-service`) memakai keluaran Data Science di folder `data-science/` (lihat `docs/kontrak-antar-divisi.md`) tanpa perlu mengulang riset. Keputusan `Q-04` dan `Q-05` sudah ditetapkan ketua tim pada 5 Desember 2026 (`docs/PRD.md` bagian 11).

Dokumen ini dihasilkan oleh `scripts/generate_handoff_exports.py`. Untuk mengubahnya, ubah templat di skrip itu, bukan file ini.

---

## 1. File di `hasil/handoff/` dan pemetaannya ke `apps/api/prisma/schema.prisma`

1. **`historical_daily_revenue.csv` dan `historical_daily_revenue.json`** (`857` baris hari teramati, `2023-07-31` s.d. `2026-10-25`). Ini data nyata dan siap diimpor.
   - Dipetakan ke tabel **`historical_daily_revenue`**: `date` (`Date`), `revenue` (`BigInt >= 0`), `source` (`"sony_buku_v1"`), `revenue_definition` (`"setelah_diskon"`: Sony mengonfirmasi pada 4 Des 2026 bahwa nilai omzet yang dicatat *biasanya setelah diskon*), dan `is_dummy` (`false`).
   - Hari tanpa catatan (Blok 2 dan celah Blok 3) sengaja **tidak diekspor**, sesuai `docs/kontrak-api.md` bagian 9 ("hari tanpa cakupan ditandai sebagai data absen"). `25` hari bernilai `0` adalah hari toko tutup menurut catatan buku, bukan data hilang.
   - Di CSV, `is_dummy` tertulis `False` (gaya Python). Ubah ke boolean saat membaca; di JSON nilainya sudah `false`.
   - Impor dilakukan Full-Stack lewat skrip seed/upsert (`Q-04`). Kuncinya unik `(date, source)`, jadi aman diulang. Setelah impor, periksa jumlah baris (`857`), total pendapatan, dan tampilan grafik.
   - Tidak ada identitas toko atau sales dan tidak ada kolom `jumlah_toko`.

2. **`revenue_forecasts.json`, `revenue_forecasts_active.csv`, dan `revenue_forecasts_fallback_example.csv`**. Ini **contoh** untuk membangun dan menguji kartu perkiraan (`FR-15`), bukan perkiraan terkini.
   - Bentuknya cocok dengan tabel **`revenue_forecasts`** dan lolos seluruh `CHECK` constraint di `migration.sql`.
   - `active_from_blok1_end` adalah perkiraan seandainya dibuat pada akhir Blok 1 (12 Okt 2025, `method = "Stage2_Hybrid_SARIMAX_MA56_Kal4Fase"`):
     - **`week`** (`2025-10-13` s.d. `2025-10-19`): `revenue = 49,239,409` (`status = "available"`).
     - **`month`** (`2025-11-01` s.d. `2025-11-30`): `revenue = 212,005,226` (`status = "available"`).
   - Periode itu sudah lewat dan `updated_at` hanyalah waktu pembuatan contoh. **Jangan mengimpornya ke tabel produksi sebagai perkiraan minggu atau bulan depan.**
   - `fallback_insufficient_data_example` (per `2026-10-25`): `status = "insufficient_data"`, `revenue = null`, `method = null`, dan `reason` terisi, untuk menguji tampilan saat data belum cukup. Kondisi ini juga yang berlaku bila perkiraan dibuat sekarang dari data historis yang ada.

3. **File pelengkap**, juga berupa contoh dari perkiraan yang sama:
   - **`forecast_intervals_summary.json`**: rentang 80% (`omzet_rendah`, `omzet_tengah`, `omzet_tinggi`), estimasi laba (`4,581,000` mingguan dan `19,725,000` bulanan, memakai margin historis `9.3%`), dan `keyakinan`.
   - **`panduan_belanja.txt`**: ringkasan bahasa sederhana, diberi judul **CONTOH** di baris pertama. Isinya mengikuti data sampai 12 Okt 2025.
   - Kalender libur dan Ramadan: [`dataset/referensi/kalender_libur.csv`](../../dataset/referensi/kalender_libur.csv) (sampai Juni 2027).

---

## 2. Cara menjalankan

```powershell
# A. Membuat ulang seluruh file contoh di folder ini (updated_at ikut berubah)
.\.venv\Scripts\python.exe scripts\generate_handoff_exports.py

# B. Membuat perkiraan untuk data dan tanggal tertentu (mis. ekspor terbaru dari PostgreSQL)
.\.venv\Scripts\python.exe scripts\predict_forecast.py --input hasil\handoff\historical_daily_revenue.csv --as-of 2026-12-04 --output perkiraan.json
```

`scripts/predict_forecast.py` mendukung `--model hybrid` (bawaan: 50% `Stage2 SARIMAX011_Exog` dan 50% `MA56 Kalender 4 Fase`) atau `--model sarimax`. Inputnya CSV atau JSON dengan kolom `(date, revenue)` atau `(tanggal, omzet)`. Skrip menegakkan syarat cakupan minimum (`>= 14` dari `28` hari terakhir dan `>= 60` hari historis) dan mengembalikan `insufficient_data` bila belum terpenuhi. Keluarannya JSON berisi `horizon`, `period_from`, `period_to`, `revenue`, `status`, `method`, `reason`, dan `updated_at`, yaitu kolom tabel `revenue_forecasts`.

---

## 3. Keputusan yang sudah ditetapkan

- **`Q-04` (5 Des 2026)**: `revenue_definition = "setelah_diskon"`. Impor seri historis lewat skrip seed/upsert oleh Full-Stack, tanpa endpoint unggah CSV. Data Science memvalidasi isi file terhadap catatan Sony; Full-Stack memvalidasi jumlah baris, total, dan tampilan setelah impor. Celah dari 26 Okt 2026 sampai go-live tampil sebagai jeda, bukan nol.
- **`Q-05` (5 Des 2026)**:
  - **Data minimum per horizon (`week` dan `month`)**: sedikitnya `14` dari `28` hari terakhir teramati; model penuh Hybrid juga butuh `>= 60` hari historis. Di bawah `14/28` statusnya `insufficient_data`. Bila `>= 14/28` tetapi total `< 60` hari, boleh memakai *Perkiraan Awal* (`--allow-baseline-fallback`).
  - **Baseline**: `Coverage-aware MA-7` (harian), `Weekly MA-4` (mingguan), `Daily MA-28` (bulanan). Komponen adaptif Hybrid memakai `MA-56`.
  - **Periode uji kronologis**: Train `2023-07-31..2025-04-27`, Validation `2025-04-28..2025-07-20`, Test `2025-07-21..2025-10-12` (`9` minggu penuh), dan backtest `7` bulan penuh 2025.
  - **Jadwal pembaruan tabel `revenue_forecasts`**: tiap Minggu pukul `23:30 WIB` dan akhir bulan.
  - **Metrik utama**: `MAE` (Rupiah), didampingi `WAPE`, `MAPE` operasional, dan `MdAPE`.
  - **Penanda `method`**: `"Stage2_Hybrid_SARIMAX_MA56_Kal4Fase"` (model utama), `"baseline_rata_rata_bergerak"` (*Perkiraan Awal*, `docs/kontrak-api.md` bagian 9), atau `null` saat `insufficient_data`.

## 4. Yang masih perlu diputuskan

1. **Siapa menjalankan pembaruan mingguan.** Aturan repo menetapkan `apps/api` sebagai satu-satunya penulis database, sedangkan perkiraan dihitung oleh `scripts/predict_forecast.py` (Python). Data Science hanya menyediakan skrip dan keluaran JSON; yang menjalankannya terjadwal dan menulis hasilnya ke `revenue_forecasts` belum ditetapkan.
2. **Perkiraan mingguan: model atau baseline.** `FR-15` meminta baseline ditampilkan bila model belum unggul. Pada Test mingguan Hybrid lebih baik daripada `Weekly MA-4`, tetapi selisihnya tidak signifikan, dan pada Validation `Weekly MA-4` justru lebih baik (lihat `README.md` bagian 5C). Pada horizon bulanan Hybrid unggul jelas terutama saat Ramadan. Ketua tim perlu memutuskan label yang ditampilkan.
3. **Perkiraan terkini belum bisa dibuat.** Data historis yang ada berakhir pada 25 Okt 2026, sehingga per 6 Des 2026 tidak ada hari teramati dalam 28 hari terakhir. Perkiraan baru berstatus `insufficient_data` sampai catatan operasional baru terkumpul.
