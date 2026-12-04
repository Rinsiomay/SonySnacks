# Panduan Serah Terima Data Science -> Full-Stack & Next-Gen AI (`H-02`)

Dokumen ini disiapkan agar tim **Full-Stack (`apps/api`, `apps/web`)** dan **Next-Gen AI (`apps/ai-service`)** dapat langsung mengonsumsi keluaran divisi Data Science (**`data-science/`** sesuai `docs/kontrak-antar-divisi.md`) tanpa menunggu riset ulang.

---

## 1. File di `hasil/handoff/` & Pemetaan ke `apps/api/prisma/schema.prisma`

1. **`historical_daily_revenue.csv` & `historical_daily_revenue.json`** (`857` baris hari teramati, `2023-07-31` s.d. `2026-10-25`):
   - Memetakan langsung ke tabel **`historical_daily_revenue`**:
     - `date` (`Date`), `revenue` (`BigInt >= 0`), `source` (`"sony_buku_v1"`), `revenue_definition` (`"setelah_diskon"`, terkonfirmasi langsung ke Mas Sony pada 4 Des 2026 bahwa nilai omzet sebagaimana dicatat Sony *biasanya setelah diskon*), `is_dummy` (`false`).
   - Hari berstatus `NaN` (Blok 2 & celah Blok 3) sengaja tidak diekspor sesuai `docs/kontrak-api.md §9` (*"Hari tanpa cakupan ditandai sebagai data absen"*), sedangkan `25` hari libur resmi bernilai `0`.
   - **Bebas privasi**: 0 identitas toko/sales dan 0 kolom `jumlah_toko`.

2. **`revenue_forecasts.json`**, **`revenue_forecasts_active.csv`**, & **`revenue_forecasts_fallback_example.csv`**:
   - Memetakan langsung ke tabel **`revenue_forecasts`** (lolos seluruh `CHECK` constraint `migration.sql`):
     - `active_from_blok1_end` (`method = "Stage2_Hybrid_SARIMAX_MA56_Kal4Fase"`):
       - **`week`** (`2025-10-13` s.d. `2025-10-19`): `revenue = 49,239,409` (`status = "available"`).
       - **`month`** (`2025-11-01` s.d. `2025-11-30`): `revenue = 212,005,226` (`status = "available"`).
     - **`fallback_insufficient_data_example`** (evaluasi dinamis kondisi Blok 2-3 per `2026-10-25`): `status = "insufficient_data"`, `revenue = null`, lengkap dengan `reason` untuk pengujian kartu FR-15 di Next.js.

3. **File Pelengkap untuk Chatbot AE & Ringkasan Pemilik**:
   - **`forecast_intervals_summary.json`**: Menyediakan rentang 80% (`omzet_rendah`, `omzet_tengah`, `omzet_tinggi`), estimasi laba (`4,581,000` mingguan & `19,725,000` bulanan), serta tingkat `keyakinan`.
   - **`panduan_belanja.txt`**: Ringkasan bahasa Indonesia sederhana siap tampil atau diteruskan ke pemilik usaha (mengandung peringatan Ramadan otomatis bila dekat Ramadan).
   - **Referensi Kalender Resmi**: [`dataset/referensi/kalender_libur.csv`](../../dataset/referensi/kalender_libur.csv) (SKB 3 Menteri s.d. Juni 2027).

---

## 2. Cara Menjalankan Ekspor Statis & Inferensi Dinamis

```powershell
# A. Menghasilkan seluruh payload contoh Prisma & panduan belanja (hasil/handoff/)
.\.venv\Scripts\python.exe scripts\generate_handoff_exports.py

# B. Menjalankan inferensi dinamis untuk data & tanggal apa pun (mis. export terbaru PostgreSQL)
.\.venv\Scripts\python.exe scripts\predict_forecast.py --input hasil\handoff\historical_daily_revenue.csv --as-of 2026-12-04
```

Skrip `scripts/predict_forecast.py` mendukung pilihan `--model hybrid` (bawaan: 50% `Stage2 SARIMAX011_Exog` + 50% `MA56 Kalender 4 Fase`) atau `--model sarimax`, menerima input CSV/JSON dengan kolom `(date, revenue)` maupun `(tanggal, omzet)`, menegakkan syarat cakupan minimum (`>= 14/28` hari & `>= 60` total hari historis), dan otomatis mengembalikan status `insufficient_data` apabila data operasional terbaru belum mencukupi.

---

## 3. Target Folder Repo, Status `Q-04`, & 6 Keputusan `Q-05` untuk Rindra & Faried

- **Target folder resmi DS**: **`data-science/`** (mengikuti `docs/kontrak-antar-divisi.md`), dikirim lewat PR branch terpisah (`ds/ds-01-...`, `ds/ds-02-...`, `ds/ds-03-...`).
1. **Update `Q-04` (Sudah Dikonfirmasi Mas Sony)**: pada 4 Des 2026 Mas Sony mengonfirmasi *"udh biasanya"* (nilai omzet sebagaimana dicatat Sony *biasanya setelah diskon*), sehingga `revenue_definition` sudah diset **`"setelah_diskon"`** agar serasi dengan transaksi bersih web; tinggal konfirmasi teknis cara impor dari FS (seed 1x vs unggah file).
2. **Paket 6 Butir `Q-05` Siap ACC Rindra (`PRD §11` & `FR-15`)**:
   - **Data minimum per horizon (`week` & `month`)**: minimal **`>= 14` dari `28` hari terakhir** teramati; untuk model penuh Hybrid disyaratkan **`>= 60` hari historis total**. Jika `< 14/28` -> status `insufficient_data`; jika `>= 14/28` namun `< 60` total hari -> opsional fallback **Perkiraan Awal** (`--allow-baseline-fallback`).
   - **Jendela rata-rata bergerak**: baseline resmi `Coverage-aware MA-7` (harian), `Weekly MA-4` (mingguan), `Daily MA-28` (bulanan); komponen adaptif Hybrid memakai `MA-56`.
   - **Periode uji kronologis**: Blok 1 (`Train 2023-07-31..2025-04-27`, `Val 2025-04-28..2025-07-20`, `Test 2025-07-21..2025-10-12` / 9 minggu penuh, dan Expanding Backtest 7 bulan penuh 2025).
   - **Jadwal pembaruan tabel `revenue_forecasts`**: diusulkan **1x/minggu setiap Minggu malam `23:30 WIB`** + akhir bulan (atau cron harian `00:30 WIB`), ditulis batch oleh proses DS/data dan dibaca langsung oleh `GET /analytics/trends-forecast`.
   - **Metrik utama (`MAE` vs `MAPE`)**: disepakati **`MAE` (Rupiah)** sebagai metrik utama resmi (sesuai `FR-15` karena 25 hari libur `Rp 0` dan 4 hari sepi `< Rp 1 juta` mendistorsi `MAPE`), didampingi **`WAPE` (%)**, **`MAPE` operasional**, dan **`MdAPE`**.
   - **Penanda `method` pada API & kartu UI**: **`"Stage2_Hybrid_SARIMAX_MA56_Kal4Fase"`** (model utama), **`"baseline_rata_rata_bergerak"`** (fallback *Perkiraan Awal* sesuai `docs/kontrak-api.md §9`), atau **`null`** saat `status = "insufficient_data"`.
