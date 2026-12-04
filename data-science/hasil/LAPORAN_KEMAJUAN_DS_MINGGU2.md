# Laporan Kemajuan Sub-Tim Data Science (Minggu 2, Tim A26-CS134)

**Periode Laporan**: 27 November – 4 Desember 2026 (Menuju Laporan Kemajuan 4–6 Desember 2026)  
**PIC Data Science**: Ananta Galih Mahardhika (`DS318B6Y0179`) & Rizki Utama Fauzi (`DS200B6Y1972`)  
**Mitra UMKM**: Distributor Makanan Ringan Mas Sony (Cilegon)

---

## 1. Ringkasan Capaian Minggu 2 (Stage 1 + Stage 2 Tuning + Handoff Siap Prisma)

Seluruh tugas Data Science (`DS-01`, `DS-02`, `DS-03`) pasca-mentoring 27 Nov 2026 bersama Advisor **Ricky Indra Gunawan** telah diselesaikan, ditingkatkan ke **Stage 2 Tuning**, dan disiapkan paket serah terimanya (`H-02`):

1. **`DS-01`: Dataset Bersih `v1` & Kamus Data (`dataset/`)**:
   - Skrip [`scripts/prepare_dataset.py`](../scripts/prepare_dataset.py) memvalidasi `1.183` hari (`31 Jul 2023 – 25 Okt 2026`), memisahkan tegas **`0`** (`25` hari libur resmi: `8` `nol_tercatat` + `17` `libur_tanpa_angka`) vs **`NaN`** (catatan hilang/foto tidak tersedia/tidak lengkap), menghapus identitas toko & kolom leakage `jumlah_toko`, serta menyusun [`dataset/DATA_DICTIONARY.md`](../dataset/DATA_DICTIONARY.md).

2. **`DS-02`: EDA & Data Storytelling ([`notebooks/01_eda_storytelling.ipynb`](../notebooks/01_eda_storytelling.ipynb))**:
   - Memetakan `3` blok periode: Blok 1 (`805` hari, `98,76%` lengkap), Blok 2 (`224` hari, `0%`, tidak diimputasi), dan Blok 3 (`154` hari, `40,26%` parsial), plus catatan audit ganda `16` & `18 Sep 2025` dan gap `6` toko besar sejak `7 Sep 2026`.
   - Temuan utama: puncak **Sabtu** (mean `Rp 10,53 juta`) & **Selasa** (`Rp 9,31 juta`), hari sepi **Senin** (`Rp 5,66 juta`, Kruskal-Wallis `p = 4,23e-20`), median margin historis **`9,71%`** (`mean 9,25%`), serta penjelasan bisnis agregat di balik penurunan omzet `-17,6%` per hari ops (dipicu turunnya rata-rata toko aktif per hari dari `4,41` menjadi `3,72` serta berkurangnya/berhentinya pesanan sejumlah kecil mitra besar pada struktur konsentrasi Pareto `12/36` toko = `80%` omzet, tanpa rincian kode maupun nilai per toko, termasuk adanya kelompok mitra besar bermargin rendah `~5%`) sementara laba bertahan (`-1,7%`) berkat kenaikan margin (`8,39% -> 10,00%`) serta profil 4 fase Ramadan.

3. **`DS-03`: Eksperimen Peramalan Stage 1, Stage 2 (SKB 3 Menteri + 4-Fase), & Hybrid ([`scripts/run_experiments.py`](../scripts/run_experiments.py) & [`notebooks/02_forecasting_experiments.ipynb`](../notebooks/02_forecasting_experiments.ipynb))**:
   - **Stage 1**: Membandingkan *Missing-Aware* vs *Imputasi Berpola Train-only* (`Kalman Smoother`, `STL Interpolation`, `Linear Interpolation`).
   - **Stage 2 & Hybrid Gabungan**: Memakai kalender resmi SKB 3 Menteri ([`dataset/referensi/kalender_libur.csv`](../dataset/referensi/kalender_libur.csv), [`scripts/calendar_utils.py`](../scripts/calendar_utils.py)) untuk fitur `is_ramadhan` & `is_lebaran_window`, menambahkan model adaptif 4-fase **`Stage2_Rizu_MA56_Kal4Fase_DOW`**, serta memadukannya menjadi juara **`Stage2_Hybrid_SARIMAX_MA56_Kal4Fase`** (50% `Stage2 SARIMAX011_Exog` + 50% `MA56 Kal4Fase DOW`). Evaluasi dilengkapi **Interval 80%** (*out-of-sample* mingguan `77,8%`, empiris *in-backtest* bulanan `71,4%`), **Paired Block Bootstrap 95% CI**, metrik **`MdAPE`**, dan **`7/7` pengujian `pytest` anti-leakage, strict JSON, & penjaga privasi anti kode toko** (`10/10` total bersama `test_dataset_v1.py`: [`tests/test_pipeline_and_leakage.py`](../tests/test_pipeline_and_leakage.py)).

| Horizon Evaluasi | Model Juara | MAE (Rp) | WAPE | MAPE / MdAPE | Perbandingan vs Baseline & Stage 1 |
|---|---|---:|---:|---|---|
| **Harian Val (`n=84`)** | `Exp2_SARIMAX_STLImp` / `Exp1_SARIMAX_MissingAware` | `2.322.076` / `2.322.601` | `32,09%` / `32,10%` | `62,4%` / `27,1%` | Turun **~22,5%** vs `Coverage_MA7` (`2.997.379`) |
| **Harian Test (`n=81`)** | `Exp1_SARIMAX` / `Stage2_Hybrid` (`MdAPE` terendah) | `2.697.310` / `2.762.998` | `37,46%` / `38,37%` | `71,76%` / **`31,95%`** | Signifikan 95% Bootstrap vs `Coverage_MA7` (`-Rp 649.477/hari`) |
| **Mingguan Test (`9` w)** | **`Stage2_Hybrid_SARIMAX_MA56_Kal4Fase_7dSum`** | **`5.707.790`** | **`11,54%`** | `12,24%` / `7,89%` | Ungguli `Stage2 SARIMAX` (`5,77 jt`), Stage 1 (`6,12 jt`), & `MA4` (`6,18 jt`); 80% coverage **`77,8%`** |
| **Bulanan (`7` bln 2025)** | **`Stage2_Hybrid_SARIMAX_MA56_Kal4Fase_MonthlySum`** | **`10.665.317`** | **`5,12%`** | **`5,77%`** / `3,67%` | **RMSE terendah `Rp 11,84 jt`** (`Stage2 SARIMAX` `10,40 jt` / `4,99%`); signifikan 95% vs `ExpandingMean` (`56,02 jt`, **-81%**) |
| **Laba Mingguan (`9` w *7d-ahead*)** | `Stage2_Hybrid7d × MeanMargin (9,22%)` | **`797.098`** | **`16,34%`** | `16,35%` / `14,80%` | Peringkat #1, ungguli `Weekly_MA4` (`836.472`) & `Direct_Stage2` (`873.427`) |

4. **`H-02`: Paket Serah Terima & CLI Inferensi Dinamis (`hasil/handoff/` & `scripts/predict_forecast.py`)**:
   - Skrip [`scripts/generate_handoff_exports.py`](../scripts/generate_handoff_exports.py) dan CLI [`scripts/predict_forecast.py`](../scripts/predict_forecast.py) (`--model hybrid|sarimax`) menghasilkan [`historical_daily_revenue.csv`](handoff/historical_daily_revenue.csv) (`857` baris teramati, `revenue_definition = "setelah_diskon"` karena nilai omzet dan laba sebagaimana dicatat Sony biasanya setelah diskon, konfirmasi 4 Des 2026), [`revenue_forecasts.json`](handoff/revenue_forecasts.json) (`week = Rp 49.239.409`, `month = Rp 212.005.226`), [`forecast_intervals_summary.json`](handoff/forecast_intervals_summary.json), [`panduan_belanja.txt`](handoff/panduan_belanja.txt), serta contoh fallback `insufficient_data` yang lolos seluruh `CHECK` constraint PostgreSQL (lihat [`HANDOFF_GUIDE_FS_AE.md`](handoff/HANDOFF_GUIDE_FS_AE.md)).
   - File `.joblib` berukuran besar (`91,5 MB`) telah diganti dengan parameter JSON ringan ([`hasil/models/champion_params.json`](models/champion_params.json)).

---

## 2. Status Checklist Worksheet Tech Stack (Jujur & Tidak Dipaksakan)

### A. Main Quest (Checklist Wajib Data Science)
- [x] **#1**: Mengidentifikasi & menganalisis masalah UMKM bersama tim serta menjelaskan peran data.
- [x] **#2**: Merumuskan 5 pertanyaan bisnis yang dijawab melalui analisis data.
- [x] **#3**: Melakukan seluruh tahapan *data wrangling* (`prepare_dataset.py`, aturan `0` vs `NaN`, audit cross-check, penghapusan fitur leakage).
- [x] **#4**: Mengolah dan menganalisis data untuk menjawab pertanyaan bisnis beserta penjelasan proses & hasil (`01_eda_storytelling.ipynb`).
- [x] **#5**: Menyajikan temuan dan rekomendasi relevan (*draf awal di README & notebook; finalisasi laporan bisnis untuk Mas Sony di Minggu 4*).
- [x] **#6**: Menyediakan data, hasil analisis, dan payload model siap pakai dengan panduan integrasi (`DATA_DICTIONARY.md`, `hasil/handoff/`, `champion_params.json`).
- [ ] **#7**: Memeriksa ketepatan data dan hasil analisis sebelum digunakan dalam solusi akhir *(dilakukan saat integrasi end-to-end dengan tim FS/AE di Minggu 3 & verifikasi final Minggu 4)*.

### B. Side Quest (Hanya yang Relevan dengan Proyek Ini)
Tim **tidak memaksakan** item Side Quest yang tidak relevan (tidak membuat aplikasi Streamlit terpisah, tidak melatih klasifikasi sentimen/F1-score, dan tidak membuat data dummy untuk model peramalan karena data primer Blok 1 sudah lengkap `98,76%`). Item Side Quest yang relevan sudah terpenuhi secara alami: kamus data, split kronologis bebas leakage, serta pembandingan & penyempurnaan model *time-series forecasting* pada data uji.

---

## 3. Rencana Tindak Lanjut & Pengingat Administrasi

- **Koordinasi 1 Kali dengan Rindra (Ketua Tim) & Faried (AE)**:
  1. Buka PR terpisah ke folder resmi **`data-science/`** (sesuai `docs/kontrak-antar-divisi.md`) per kode tugas (`ds/ds-01-...`, `ds/ds-02-...`, `ds/ds-03-...`) mengikuti `docs/git-workflow.md`.
  2. Keputusan **`Q-04`** (`revenue_definition = "setelah_diskon"`) sudah dikonfirmasi langsung ke Mas Sony pada 4 Des 2026 bahwa nilai omzet dan laba sebagaimana dicatat Sony *biasanya setelah diskon* (*"udh biasanya"*); tinggal konfirmasi teknis cara impor historis dan pengesahan **6 butir `Q-05`** oleh Rindra/Faried (data minimum `>= 14/28` hari & `>= 60` historis, jendela MA `MA-7`/`MA-4`/`MA-28`/`MA-56`, uji Val 12w + Test 9w + Backtest 7 bln, pembaruan mingguan Minggu `23:30 WIB` + akhir bulan, metrik utama **`MAE` (Rp)** sesuai `FR-15` didampingi `WAPE`, serta penanda `method = "Stage2_Hybrid_SARIMAX_MA56_Kal4Fase"` / `"baseline_rata_rata_bergerak"` / `null`).
- **Minggu 3–4 (7–20 Des 2026)**: Verifikasi angka tren & kartu perkiraan di web bersama Rindra/Faried (`H-02`) serta susun laporan rekomendasi bisnis final + demo ke Mas Sony.
- **Administrasi Segera**: Pastikan seluruh anggota DS telah mengisi **feedback mentoring Advisor** di platform Dicoding.
