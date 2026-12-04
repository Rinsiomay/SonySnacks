# Sony Snack: Data Science & Time-Series Forecasting (Tim Capstone A26-CS134)

**Program**: Asah 2026 led by Dicoding supported by GoTo  
**Mitra UMKM**: Distributor Makanan Ringan Mas Sony (Cilegon)  
**Sub-Tim Data Science**: Ananta Galih Mahardhika (`DS318B6Y0179`) & Rizki Utama Fauzi (`DS200B6Y1972`)  
**Advisor**: Ricky Indra Gunawan  

Repositori kerja Data Science ini berisi pipeline pembersihan data, audit kualitas catatan UMKM, *Exploratory Data Analysis* (EDA), eksperimen *time-series forecasting* **Stage 1 & Stage 2**, serta generator ekspor siap serah terima (`H-02`) yang mematuhi skema Prisma pada repo utama tim (`https://github.com/Rinsiomay/SonySnacks`).

---

## 1. Latar Belakang & 5 Pertanyaan Bisnis

UMKM Distributor Makanan Ringan Mas Sony melayani toko fisik dan mitra sales keliling dengan produk pabrik (basreng, kerupuk, seblak, kripca, dll.). Pencatatan historis dari buku tulis dan foto nota periode `31 Juli 2023 – 25 Oktober 2026` (`1.183` hari kalender) memiliki celah data dan perbedaan kualitas antar-periode.

Lima pertanyaan bisnis utama yang dijawab melalui analisis data:
1. **Kualitas Data**: Bagaimana tingkat kelengkapan catatan penjualan historis di setiap periode dan bagaimana memisahkan toko libur (`0`) dari catatan hilang (`NaN`)?
2. **Tren Makro**: Bagaimana dinamika omzet & laba bulanan sepanjang `2023–2026`?
3. **Pola Mingguan**: Hari apa puncak penjualan dan titik sepi transaksi terjadi sebagai acuan jadwal pengadaan stok ke pabrik?
4. **Musiman & Outlier**: Seberapa besar dampak periode Ramadhan/Idul Fitri dan anomali margin harian terhadap performa usaha?
5. **Estimasi Laba & Prediksi**: Model *time-series* mana yang paling akurat dan tangguh terhadap kekosongan data untuk memprediksi pendapatan mingguan dan bulanan serta mengestimasi laba bersih?

---

## 2. Dataset v1, Aturan Privasi, & Pembagian 3 Blok

Skrip [`scripts/prepare_dataset.py`](scripts/prepare_dataset.py) menghasilkan dataset bersih versi `v1` di folder `dataset/` dengan aturan ketat hasil mentoring Advisor dan ketentuan Use Case Bagian L:

- **Privasi Data (Use Case Bagian L)**: Data mentah per-toko (`transaksi.csv`, `toko_id`, `nama_toko`, `nama_foto`) **tidak pernah dipakai** dan **tidak disertakan** di `dataset/`.
- **Anti-Leakage**: Kolom `jumlah_toko` (`840` entri, rata-rata `3,83`, median `4`) dihapus dari seluruh dataset modeling karena baru diketahui setelah hari berjalan selesai.
- **Pemisahan Tegas `0` vs `NaN`**:
  - `tercatat` (`832` hari): penjualan `> 0`.
  - `nol_tercatat` (`8` hari) + `libur_tanpa_angka` (`17` hari libur resmi/hari raya): ditetapkan `0.0` pada `v1` (`25` hari libur `= 0`), sementara kolom `omzet_raw` tetap menyimpan versi `v0` untuk uji sensitivitas.
  - Kekosongan non-libur (`kosong_di_buku` `60`, `tidak_lengkap` `14`, `foto_tidak_tersedia` `35`, `tanpa_catatan` `217`): tetap dipertahankan **`NaN`**, tidak ditimpa `0` ataupun nilai parsial (`omzet_parsial` disimpan terpisah sebagai batas bawah).

| Blok | Rentang Tanggal | Hari (Minggu) | Kelengkapan Omzet v1 | Peran dalam Pemodelan |
|---|---|---:|---:|---|
| **`blok_1`** | `2023-07-31` – `2025-10-12` | 805 (115) | **98,76%** (`795/805`, hanya 10 `kosong_di_buku`) | **Data utama EDA, Train (`637` hari), Val (`84` hari), & Test (`84` hari)** |
| **`blok_2`** | `2025-10-13` – `2026-05-24` | 224 (32) | **0,00%** (`217` `tanpa_catatan` + `7` `foto_tidak_tersedia`) | **Tidak diimputasi & tidak dipakai training** |
| **`blok_3`** | `2026-05-25` – `2026-10-25` | 154 (22) | **40,26%** (`62/154` omzet; `34/154` laba) | **Diagnostik out-of-time parsial** & storytelling degradasi pencatatan |

Penjelasan lengkap skema dan panduan integrasi untuk tim Full-Stack & Gen AI tersedia di [`dataset/DATA_DICTIONARY.md`](dataset/DATA_DICTIONARY.md).

---

## 3. Ringkasan Temuan EDA

![Timeline 3 Blok Omzet](hasil/figures/01_timeline_3blok_omzet.png)

* **Pola Mingguan Sangat Signifikan (Kruskal-Wallis `H = 103,70, p = 4,23e-20` pada Blok 1 `n=795`)**:
  * **Sabtu** adalah hari puncak (rata-rata **Rp 10,53 juta**, median **Rp 10,70 juta**), disusul **Selasa** (rata-rata **Rp 9,31 juta**).
  * **Senin** adalah hari paling sepi (rata-rata **Rp 5,66 juta**, median **Rp 5,13 juta**), dan `7` dari `10` baris `kosong_di_buku` Blok 1 jatuh di hari Senin.
* **Tren, Akar Masalah Penurunan, & Musiman (Agregat)**: Omzet bulanan berada di kisaran **Rp 268-293 juta/bulan** pada akhir 2023 hingga Juli 2024 lalu melandai ke **Rp 204-250 juta/bulan** di tahun 2025. Rata-rata omzet per hari operasional turun **`-17,6%`** (`Rp 8,94 juta` Agu-Okt 2023 menjadi `Rp 7,37 juta` Jul-Sep 2025), namun **laba hampir bertahan (`-1,7%`)** karena **margin naik dari `8,39%` ke `10,00%`**. Penurunan terutama dipicu turunnya rata-rata toko pembeli aktif per hari (**`4,41`** menjadi **`3,72` toko/hari**) serta berkurangnya atau berhentinya pesanan sejumlah kecil mitra besar pada struktur konsentrasi Pareto **`12/36` toko = `80%` omzet** (disajikan hanya dalam bentuk agregat, tanpa kode maupun nilai per toko; di antara mitra besar juga terdapat kelompok bermargin rendah `~5%`). Pada periode Ramadan/Idul Fitri terlihat 4 fase terstruktur (2024 vs 2025: awal Ramadan `55% / 63%`, jelang Lebaran H-7 `45% / 41%`, minggu Lebaran `30% / 47%`, rebound minggu ke-2 s.d. ke-3 pasca-Lebaran `94% / 124%`).
* **Catatan Audit Fisik Buku/Nota**: Ditemukan `2` pasang baris kembar tercatat ganda di buku (`16` & `18 Sep 2025`), dan sejak `7 Sep 2026` di Blok 3 terdapat `6` mitra besar yang tidak tercatat di foto nota sehingga periode Sep-Okt 2026 bersifat parsial tidak utuh.
* **Stabilitas Margin & Outlier**: Pada `804` hari operasional dengan laba tercatat, **median margin adalah `9,71%`** (rata-rata `9,25%`, IQR `6,87% - 11,67%`), dengan 1 outlier margin rendah pada `2025-09-29` (`2,44%`: omzet `Rp 410.000`, laba `Rp 10.000`).
* **Stasioneritas & ACF**: Seri level Blok 1 non-stasioner menurut KPSS (`stat = 1,5541, p = 0,01`), namun menjadi **stasioner penuh** setelah pembedaan 1 atau musiman 7-hari (`ADF p < 0,001, KPSS p = 0,10`), dengan lonjakan ACF kuat di lag `7, 14, 21, 28`.

![Pola Harian dan Tren Bulanan](hasil/figures/02_eda_dayofweek_dan_bulanan.png)

---

## 4. Metodologi & Hasil Eksperimen (Stage 1 + Stage 2 Tuning)

Seluruh eksperimen dijalankan secara kronologis tanpa *data leakage* oleh [`scripts/run_experiments.py`](scripts/run_experiments.py):
- **Train**: `2023-07-31` – `2025-04-27` (`637` hari / `91` minggu; hanya `7` celah `kosong_di_buku`).
- **Validation**: `2025-04-28` – `2025-07-20` (`84` hari / `12` minggu lengkap).
- **Test Holdout**: `2025-07-21` – `2025-10-12` (`84` hari / `12` minggu; `81` hari diketahui, `9` minggu penuh).
- **Stage 1 (Eksperimen 1 Missing-Aware vs Eksperimen 2 Imputasi Berpola Train-only)**: Membandingkan model tanpa imputasi vs imputasi *hanya* `7` titik `kosong_di_buku` di Train memakai **Kalman Smoother**, **STL-based Interpolation**, dan **Linear Interpolation** (`SARIMAX`, `State-Space UC`, `Ridge`, `Random Forest`).
- **Stage 2 (Kalender Resmi SKB 3 Menteri, Model 4-Fase Hijriah, & Hybrid Juara)**: Mengintegrasikan kalender resmi [`dataset/referensi/kalender_libur.csv`](dataset/referensi/kalender_libur.csv) (`118` entri s.d. Juni 2027) melalui [`scripts/calendar_utils.py`](scripts/calendar_utils.py) untuk fitur eksogen deterministik (`is_ramadhan`, `is_lebaran_window`, bebas *leakage*), menambahkan model adaptif lokal **`Stage2_Rizu_MA56_Kal4Fase_DOW`** (`MA56` + faktor hari + 4 fase Ramadan/Lebaran), serta memadukannya ke model gabungan **`Stage2_Hybrid_SARIMAX_MA56_Kal4Fase`** (50% `Stage2_Exp1_SARIMAX011_Exog` + 50% `MA56 Kal4Fase DOW`). Evaluasi diperkuat **Interval Prediksi 80%**, **Paired Block Bootstrap 95% CI**, metrik **`MdAPE`**, dan ablasi transformasi target (`Sqrt`, `Log1p`, `Raw_Scaled_IDR`).

### A. Ablasi Transformasi Target (Validation `n=84`, `SARIMAX(1,0,1)(1,1,1,7)+Exog`)

| Transformasi | MAE (Rp) | RMSE (Rp) | WAPE | MAPE Op | MdAPE Op | Catatan |
|---|---:|---:|---:|---:|---:|---|
| `Sqrt_Raw` | **2.390.844** | 3.016.690 | **33,04%** | 69,69% | 28,24% | Unggul tipis pada MAE harian |
| **`Raw_Scaled_IDR` (Dipilih)** | 2.398.498 | **2.985.351** | 33,15% | 74,72% | **27,08%** | RMSE & MdAPE terbaik, bebas bias retransformasi multi-hari |
| `Log1p_Median` | 2.400.348 | 3.084.147 | 33,18% | **67,44%** | 27,47% | Retransformasi median sedikit meremehkan total |
| `Sqrt_BiasCorrected` | 2.494.368 | 3.062.469 | 34,47% | 76,92% | 29,56% | Koreksi varians menambah bias naik |
| `Log1p_SmearingMean` | 2.619.132 | 3.176.913 | 36,20% | 79,31% | 30,60% | Koreksi Duan smearing over-predict |

### B. Perbandingan Harian 1-Step-Ahead (Validation `n=84` & Test `n=81`)

| Model | Tahap | Val MAE (Rp) | Test MAE (Rp) | Test RMSE (Rp) | Test WAPE | Test MAPE Op | Test MdAPE |
|---|---|---:|---:|---:|---:|---:|---:|
| **`Exp1_SARIMAX_MissingAware (Retrain Train+Val)`** | Stage 1 | 2.322.601 | **2.697.310** | 3.330.173 | **37,46%** | 71,76% | 36,07% |
| `Exp2_SARIMAX_STLImp` *(Val / Test Train-only)* | Stage 1 | **2.322.076** | 2.697.574 | 3.327.896 | 37,47% | **71,42%** | 36,45% |
| `Exp2_SARIMAX_KalmanImp (Retrain Train+Val)` | Stage 1 | 2.326.131 | 2.698.282 | 3.327.831 | 37,48% | 71,43% | 36,03% |
| `Stage2_Exp1_SARIMAX101_011_Exog (Retrain Train+Val)` | Stage 2 | 2.399.580 | 2.721.642 | **3.314.199** | 37,80% | 78,70% | 33,87% |
| `Stage2_Exp1_UC_LLT_Exog (Retrain Train+Val)` | Stage 2 | 2.345.700 | 2.730.065 | 3.347.845 | 37,92% | 72,13% | 34,02% |
| `Stage2_Exp1_Ensemble_SX011_UCLLT_Exog (Retrain Train+Val)` | Stage 2 | 2.347.547 | 2.730.482 | 3.346.902 | 37,92% | 73,87% | 33,58% |
| `Stage2_Exp1_SARIMAX011_Exog (Retrain Train+Val)` | Stage 2 | 2.356.750 | 2.730.899 | 3.353.521 | 37,93% | 75,62% | 34,40% |
| **`Stage2_Hybrid_SARIMAX_MA56_Kal4Fase (Retrain Train+Val)`** | **Stage 2 Hybrid** | 2.395.299 | 2.762.998 | 3.417.971 | 38,37% | 83,11% | **31,95%** |
| `Exp2_SARIMAX_LinearImp (Retrain Train+Val)` | Stage 1 | 2.407.927 | 2.806.593 | 3.441.511 | 38,98% | 78,36% | 35,14% |
| `Stage2_Rizu_MA56_Kal4Fase_DOW` | Stage 2 Adaptif | 2.486.534 | 2.898.095 | 3.587.402 | 40,25% | 92,05% | 32,53% |
| `Stage2_Exp2_HGBR_MAE_Exog_STLImp (Retrain Train+Val)` | Stage 2 | 2.380.572 | 2.987.938 | 3.651.115 | 41,50% | 104,89% | **30,89%** |
| `Exp1_Baseline_Coverage_MA7` | Baseline | 2.997.379 | 3.412.475 | 4.246.347 | 47,39% | 124,00% | 36,05% |
| `Exp1_Baseline_Seasonal_Naive_7` | Baseline | 3.210.000 | 3.929.848 | 4.845.086 | 54,58% | 95,81% | 48,98% |

> **Catatan `MAPE Op` vs `MdAPE`**: Rata-rata `MAPE` harian Test terangkat ke `~71%` hanya karena `4` hari dengan omzet `< Rp 1 juta` (seperti `2025-09-29` `Rp 410.000`). Nilai tengah error harian (`MdAPE`) berada di kisaran **`30,9% - 36,1%`** (dan `Stage2_Hybrid` mengungguli `Coverage MA-7` secara statistik sebesar `-Rp 649.477/hari`, CI 95% `[-1,01 jt, -0,33 jt]`).

### C. Target MVP: Prediksi Mingguan (Test `9` Minggu) & Bulanan (Backtest `7` Bulan 2025)

| Horizon | Model | Tahap | MAE (Rp) | RMSE (Rp) | WAPE | MAPE Op | MdAPE |
|---|---|---|---:|---:|---:|---:|---:|
| **Mingguan (Test 9w)** | `Stage2_Rizu_MA56_Kal4Fase_DOW_7dSum` | Stage 2 Adaptif | **5.642.952** | 7.715.745 | **11,41%** | **12,10%** | **7,08%** |
| **Mingguan (Test 9w)** | **`Stage2_Hybrid_SARIMAX_MA56_Kal4Fase_7dSum`** | **Stage 2 Hybrid** | **5.707.790** | **7.711.081** | **11,54%** | 12,24% | 7,89% |
| **Mingguan (Test 9w)** | `Stage2_Exp2_SARIMAX011_Exog_STLImp_7dSum` | Stage 2 | 5.772.363 | 7.718.083 | 11,67% | 12,38% | 8,12% |
| **Mingguan (Test 9w)** | `Stage2_Exp1_SARIMAX011_Exog_7dSum` | Stage 2 | 5.772.629 | 7.713.031 | 11,67% | 12,38% | 8,09% |
| **Mingguan (Test 9w)** | `Stage2_Exp1_Ensemble_SX011_UCLLT_Exog_7dSum` | Stage 2 | 5.807.613 | **7.677.472** | 11,74% | 12,33% | 7,12% |
| Mingguan (Test 9w) | `Exp1_SARIMAX_MissingAware_7dSum` | Stage 1 | 6.115.850 | 7.942.834 | 12,36% | 13,02% | 8,95% |
| Mingguan (Test 9w) | `Baseline_Weekly_MA4` | Baseline | 6.178.639 | 8.914.854 | 12,49% | 13,51% | **6,67%** |
| Mingguan (Test 9w) | `Baseline_Coverage_MA7_x7` | Baseline | 11.442.389 | 13.594.929 | 23,13% | 23,22% | 19,59% |
| **Bulanan (7 bln 2025)** | `Stage2_Exp1_Ensemble_SX011_UCLLT_Exog_MonthlySum` | Stage 2 | **10.318.762** | 17.139.989 | **4,95%** | 6,58% | **1,60%** |
| **Bulanan (7 bln 2025)** | `Stage2_Exp1_SARIMAX011_Exog_MonthlySum` | Stage 2 | 10.398.743 | 15.475.387 | 4,99% | 6,38% | 2,93% |
| **Bulanan (7 bln 2025)** | **`Stage2_Hybrid_SARIMAX_MA56_Kal4Fase_MonthlySum`** | **Stage 2 Hybrid** | **10.665.317** | **11.841.354** | **5,12%** | 5,77% | 3,67% |
| **Bulanan (7 bln 2025)** | `Stage2_Rizu_MA56_Kal4Fase_DOW_MonthlySum` | Stage 2 Adaptif | 11.369.159 | 12.723.759 | 5,46% | **5,37%** | 4,45% |
| Bulanan (7 bln 2025) | `Baseline_Daily_MA28_xDays` | Baseline | 31.651.908 | 50.156.581 | 15,20% | 19,31% | 4,77% |
| Bulanan (7 bln 2025) | `Exp1_StateSpace_UC_MissingAware_MonthlySum` | Stage 1 | 32.686.362 | 46.303.493 | 15,69% | 18,54% | 8,02% |
| Bulanan (7 bln 2025) | `Exp1_SARIMAX_MissingAware_MonthlySum` | Stage 1 | 35.038.579 | 50.234.094 | 16,82% | 21,03% | 5,33% |
| Bulanan (7 bln 2025) | `Baseline_Monthly_MA3` | Baseline | 36.466.214 | 46.945.452 | 17,51% | 21,06% | 10,02% |
| Bulanan (7 bln 2025) | `Baseline_Monthly_ExpandingMean` | Baseline | 56.016.183 | 67.351.994 | 26,89% | 31,95% | 21,96% |

![Dampak Stage 2 Hybrid vs Stage 1](hasil/figures/08_stage1_vs_stage2_tuning_impact.png)

### D. Uji Statistik Bootstrap, Kalibrasi Interval 80%, Laba, & Diagnostik Blok 3

- **Paired Block Bootstrap 95% CI & Interval 80% ([`exp_bootstrap_and_intervals.csv`](hasil/tables/exp_bootstrap_and_intervals.csv))**:
  - Harian Test: `Stage2_Hybrid` mengungguli `Coverage_MA7` secara signifikan (`-Rp 649.477/hari`, CI 95% `[-1.012.023, -331.930]`).
  - Bulanan 2025: `Stage2_Hybrid` mengungguli `ExpandingMean` (`-Rp 45,35 juta`, CI `[-79,84 jt, -24,96 jt]`) dan `Monthly_MA3` (`-Rp 25,80 juta`, CI `[-46,19 jt, -14,21 jt]`) secara signifikan.
  - Cakupan **Interval 80%**: rasio mingguan `[0,8674, 1,1972]` mencatat **`77,8%` (`7/9` minggu Test)** secara *out-of-sample*; rasio bulanan `[0,9489, 1,0965]` dikalibrasi secara empiris *in-backtest* dari `7` bulan penuh 2025 (horizon `1-31` hari, cakupan `71,4%` atau `5/7` bulan).
- **Estimasi Laba Mingguan (*True 7-Day-Ahead*, Test 9w)**: Mengalikan prediksi omzet 7 hari `Stage2_Hybrid` dengan rata-rata margin historis Train+Val (`9,22%`) meraih **peringkat #1 dengan MAE `Rp 797.098`** (`WAPE 16,34%`, `MAPE 16,35%`, `MdAPE 14,80%`), sedangkan varian margin median `9,66%` (`MAE Rp 821.448`) meraih **RMSE terbaik `Rp 1.000.224`** dan **`MdAPE 10,71%`**. Keduanya mengungguli `Laba_Weekly_Baseline_MA4` (`MAE Rp 836.472`, `WAPE 17,15%`), `Laba_Direct_Stage2_SARIMAX011_Exog_7dSum` (`MAE Rp 873.427`), dan `Laba_Direct_SARIMAX_7dSum` (`MAE Rp 1.009.747`).
- **Sensitivitas `libur_tanpa_angka`**: Penetapan `0.0` pada `17` hari libur resmi (`v1`) sedikit menurunkan error Test SARIMAX (`MAE Rp 2.697.310` vs `Rp 2.718.059` pada `v0`) dan menyelamatkan `6` bulan penuh di Blok 1 dari status incomplete.
- **Diagnostik Out-of-Time Blok 3 (`62` hari teramati pasca-gap `224` hari)**: `Coverage_MA7` (`MAE Rp 2,66 juta`) dan `StateSpace_UC` (`MAE Rp 2,78 juta`) beradaptasi lebih cepat secara lokal dibanding `Stage2_Exp1_SARIMAX011_Exog` (`Rp 2,89 juta`), `Stage2_Hybrid` (`Rp 2,91 juta`, `WAPE 48,53%`), `Stage2_Rizu_MA56` (`Rp 3,05 juta`), maupun `ML_Ridge` (`MAE Rp 3,21 juta`), karena Blok 3 terfragmentasi (`40,26%` kelengkapan).

---

## 5. Pemilihan Model Terbaik, Keterbatasan, & Paket Serah Terima (`H-02`)

- **Model Juara Terpilih**: **`Stage2_Hybrid_SARIMAX_MA56_Kal4Fase`** (gabungan 50% **`Stage2_Exp1_SARIMAX011_Exog`** + 50% **`MA56 Kalender 4-Fase DOW`** dengan kalender SKB 3 Menteri `dataset/referensi/kalender_libur.csv`):
  - **Bulanan**: **RMSE terendah `Rp 11,84 juta` (`MAE Rp 10,67 juta`, `WAPE 5,12%`, `MAPE 5,77%`)**, memotong error Ramadan Maret 2025 dari `28,48%` (`SARIMAX011_Exog`) ke `15,55%` dan mengungguli rata-rata historis (`Rp 56,02 juta`) sebesar **~81%**.
  - **Mingguan**: **MAE `Rp 5,71 juta` (`WAPE 11,54%`, `MdAPE 7,89%`, `RMSE Rp 7,71 juta`)**, unggul atas Stage 2 SARIMAX tunggal (`Rp 5,77 juta`), Stage 1 (`Rp 6,12 juta`), dan `Weekly MA-4` (`Rp 6,18 juta` / RMSE `Rp 8,91 juta`).
  - **Parameter Ringan**: Disimpan di [`hasil/models/champion_params.json`](hasil/models/champion_params.json) (`< 4 KB`, menggantikan biner `.joblib` `91,5 MB` agar ringan di GitHub).
- **Keterbatasan Model**:
  1. Hanya memprediksi **agregat total omzet/laba usaha** (bukan per varian snack atau per toko).
  2. Tetap bergantung pada kesinambungan pencatatan harian terbaru; jika hari teramati dalam 28 hari terakhir `< 14` hari (seperti kondisi Blok 2/3), sistem wajib mengembalikan status **`insufficient_data`** (sesuai kontrak `FR-15` & `revenue_forecasts`).

### Paket Siap Serah Terima Prisma (`hasil/handoff/` & Inferensi Dinamis)
Skrip [`scripts/generate_handoff_exports.py`](scripts/generate_handoff_exports.py) dan CLI inferensi dinamis [`scripts/predict_forecast.py`](scripts/predict_forecast.py) (target folder **`data-science/`** sesuai `docs/kontrak-antar-divisi.md` di repo tim) memproduksi payload siap masuk database `apps/api/prisma/schema.prisma` dan lolos seluruh `CHECK` constraint PostgreSQL:
- `hasil/handoff/historical_daily_revenue.csv` & `.json` (`857` baris teramati, `revenue_definition = "setelah_diskon"`, nilai omzet sebagaimana dicatat Sony biasanya setelah diskon, konfirmasi 4 Des 2026).
- `hasil/handoff/revenue_forecasts.json`, `revenue_forecasts_active.csv`, & `revenue_forecasts_fallback_example.csv` (contoh aktif Blok 1: minggu `2025-10-13..19` = **`Rp 49.239.409`**, bulan `2025-11` = **`Rp 212.005.226`**, serta contoh `insufficient_data` pasca Blok 2-3).
- `hasil/handoff/forecast_intervals_summary.json` (rentang 80% + estimasi laba + tingkat keyakinan) dan `hasil/handoff/panduan_belanja.txt` (ringkasan siap pakai untuk pemilik usaha & chatbot AE).
- Paket `6` keputusan integrasi `Q-05` ([`hasil/handoff/HANDOFF_GUIDE_FS_AE.md`](hasil/handoff/HANDOFF_GUIDE_FS_AE.md)): minimum `>= 14/28` hari aktif + `>= 60` hari historis (`--allow-baseline-fallback` untuk `"baseline_rata_rata_bergerak"` FR-15), jendela MA `MA-7`/`MA-4`/`MA-28`/`MA-56`, uji Val 12w + Test 9w + Backtest 7 bln, jadwal pembaruan mingguan Minggu `23:30 WIB` + akhir bulan, metrik utama **`MAE` (Rp)** didampingi `WAPE`, serta label `"Stage2_Hybrid_SARIMAX_MA56_Kal4Fase"`.
- Pengujian otomatis anti-leakage, privasi (termasuk penjaga anti kode toko), kalender SKB, strict JSON, & Prisma (`7/7 PASS` di `test_pipeline_and_leakage.py`; `10/10 PASS` total termasuk `test_dataset_v1.py`): [`tests/test_pipeline_and_leakage.py`](tests/test_pipeline_and_leakage.py).

---

## 6. Cara Reproduksi

```powershell
# 1. Buat & aktifkan virtual environment
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt -c requirements-lock.txt
# (atau `pip install -r requirements.txt` untuk instalasi lintas OS tanpa lockfile)

# 2. Bangun & validasi dataset bersih v1
.\.venv\Scripts\python.exe scripts\prepare_dataset.py --raw-dir <folder_mentah_lokal>

# 3. Jalankan eksperimen Stage 1, Stage 2, & Hybrid, grafik, & simpan parameter juara
.\.venv\Scripts\python.exe scripts\run_experiments.py

# 4. Jalankan pengujian otomatis anti-leakage, privasi anti kode toko, strict JSON, & kontrak Prisma (10/10 test)
.\.venv\Scripts\python.exe -m pytest tests -v

# 5. Hasilkan payload siap serah terima Prisma & panduan belanja (hasil/handoff/)
.\.venv\Scripts\python.exe scripts\generate_handoff_exports.py

# 6. Jalankan inferensi dinamis untuk data & tanggal operasional terbaru (--model hybrid | sarimax)
.\.venv\Scripts\python.exe scripts\predict_forecast.py --input hasil\handoff\historical_daily_revenue.csv --as-of 2025-10-12 --model hybrid
```

- **Notebook Analisis**:
  - [`notebooks/01_eda_storytelling.ipynb`](notebooks/01_eda_storytelling.ipynb)
  - [`notebooks/02_forecasting_experiments.ipynb`](notebooks/02_forecasting_experiments.ipynb)
