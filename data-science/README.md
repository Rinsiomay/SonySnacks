# Sony Snack: Data Science dan Peramalan Pendapatan (Tim Capstone A26-CS134)

**Program**: Asah 2026 oleh Dicoding, didukung GoTo  
**Mitra UMKM**: Distributor makanan ringan Mas Sony (Cilegon)  
**Sub-tim Data Science**: Ananta Galih Mahardika (`DS318B6Y0179`) dan Rizki Utama Fauzi (`DS200B6Y1972`)  
**Advisor**: Ricky Indra Gunawan  
**Terakhir diperbarui**: 6 Desember 2026

Folder ini berisi seluruh pekerjaan Data Science: dataset bersih dan kamus datanya, pemeriksaan kualitas
catatan, analisis data eksploratif (EDA), eksperimen peramalan pendapatan mingguan dan bulanan, serta
paket serah terima untuk Full-Stack dan Next-Gen AI. Skema paket serah terima mengikuti
`apps/api/prisma/schema.prisma`. Aturan kerja folder ada di [`AGENTS.md`](AGENTS.md).

---

## 1. Masalah UMKM, peran data, dan pertanyaan bisnis

**Masalah.** Mas Sony mendistribusikan makanan ringan ke toko dan mitra sales. Penjualan dicatat di buku
tulis, sehingga gambaran tren dan perkiraan penjualan berikutnya tidak tersedia saat memutuskan
pembelian stok ke pabrik. Aplikasi tim (lihat [`../README.md`](../README.md)) memindahkan pencatatan ke sistem dan
menampilkan perkiraan pendapatan di dasbor analitik.

**Peran data.** Catatan buku periode `31 Juli 2023 – 25 Oktober 2026` (`1.183` hari kalender)
didigitalkan dan dibersihkan menjadi dataset harian. Dataset ini dipakai untuk tiga hal: memahami pola
penjualan, memberi bukti tren di dasbor, dan melatih serta mengevaluasi model yang menghasilkan
perkiraan pendapatan minggu dan bulan depan. Perkiraan itu membantu keputusan pembelian stok ke
pabrik; ia tidak merinci kebutuhan per produk atau per toko.

**Pertanyaan bisnis.** Pertanyaan 1–5 dijawab di [`notebooks/01_eda_storytelling.ipynb`](notebooks/01_eda_storytelling.ipynb),
pertanyaan 6 di [`notebooks/02_forecasting_experiments.ipynb`](notebooks/02_forecasting_experiments.ipynb).

1. **Kualitas data**: seberapa lengkap catatan penjualan di setiap periode, dan bagaimana memisahkan hari
   libur (`0`) dari catatan yang hilang (`NaN`)?
2. **Tren**: bagaimana omzet dan laba bulanan bergerak selama 2023–2026, dan apa yang mendorongnya?
3. **Pola mingguan**: hari apa yang paling ramai dan paling sepi, sebagai acuan jadwal pengadaan stok?
4. **Musiman dan anomali**: seberapa besar dampak Ramadan/Idul Fitri dan hari-hari janggal terhadap penjualan?
5. **Margin**: seberapa stabil rasio laba terhadap omzet, dan apakah layak dipakai untuk memperkirakan laba?
6. **Peramalan**: model *time-series* mana yang paling akurat dan tahan terhadap kekosongan data untuk
   memperkirakan pendapatan mingguan dan bulanan, dan apakah ia lebih baik daripada baseline rata-rata bergerak?

---

## 2. Alur data (gathering, assessing, cleaning)

| Tahap | Isi | Di mana |
|---|---|---|
| Gathering | Foto buku catatan (68 file) dipindahkan ke Excel, dikoreksi terhadap foto, nama toko diseragamkan, lalu dibentuk dataset `v0`. Selesai awal Desember 2026. | [`docs/digitalisasi_foto.md`](docs/digitalisasi_foto.md) (arsip lokal, tidak di repo) |
| Assessing | Audit `v0`: kalender utuh, total harian dicocokkan dengan jumlah transaksi (`0` selisih pada `832` hari tercatat), status tiap hari, blok periode, dan fitur yang bocor. Penilaian pada `v1` (kelengkapan, `0` melawan `NaN`, nilai parsial, outlier) dapat dijalankan ulang. | [`notebooks/00_data_wrangling.ipynb`](notebooks/00_data_wrangling.ipynb), `scripts/prepare_dataset.py`, `dataset/audit_summary_v1.json` |
| Cleaning | Pemisahan `0` dan `NaN`, penghapusan identitas toko dan kolom bocoran, agregat mingguan dan bulanan, dan validasi dengan *assertion*. Notebook memperlihatkan nilai asli melawan nilai bersih dan membangun ulang agregat dari data harian. | [`notebooks/00_data_wrangling.ipynb`](notebooks/00_data_wrangling.ipynb), `scripts/prepare_dataset.py`, [`dataset/DATA_DICTIONARY.md`](dataset/DATA_DICTIONARY.md) |
| Analisis dan pemodelan | EDA, eksperimen peramalan, evaluasi, dan paket serah terima. | `notebooks/`, `scripts/`, `hasil/` |

Dataset `v0` memuat rincian per toko, sehingga hanya `v1` yang masuk repo. Proses dari foto sampai
`v0` dikerjakan di luar repo dan dijelaskan di `docs/digitalisasi_foto.md`. Notebook 00 bekerja pada
`v1`; hasil audit atas `v0` (per toko) hanya ditampilkan sebagai ringkasan dari
`audit_summary_v1.json`.

---

## 3. Dataset v1: aturan nilai, privasi, dan tiga blok

[`scripts/prepare_dataset.py`](scripts/prepare_dataset.py) menghasilkan dataset `v1` di folder `dataset/`
dengan aturan hasil mentoring Advisor (27 November 2026) dan ketentuan privasi repo:

- **Privasi**: data per toko (`transaksi.csv`, `toko_id`, `nama_toko`, `nama_foto`) tidak disertakan di
  `dataset/`. Skrip hanya memakai `transaksi.csv` lokal untuk audit silang total harian, tanpa menulis
  data per toko ke keluaran.
- **Tanpa kebocoran**: kolom `jumlah_toko` (`840` entri, rata-rata `3,83`, median `4`) dibuang dari
  seluruh dataset karena baru diketahui setelah hari berjalan selesai.
- **`0` dan `NaN` dipisahkan**: `832` hari `tercatat` (penjualan `> 0`), dan `25` hari bernilai nol (`8`
  `nol_tercatat` dan `17` `libur_tanpa_angka`, yang di buku hanya bertuliskan keterangan libur). Dari `25`
  hari itu, `13` jatuh pada libur nasional, cuti bersama, atau Idul Fitri, dan `12` adalah hari toko tutup
  menurut buku. Kekosongan lain (`kosong_di_buku` `60`, `tidak_lengkap` `14`, `foto_tidak_tersedia` `35`,
  `tanpa_catatan` `217`) tetap `NaN`. Nilai `omzet_raw` menyimpan angka `v0` untuk uji sensitivitas, dan
  `omzet_parsial` menyimpan nilai sebagian sebagai batas bawah. Rinciannya ada di kamus data bagian 1.

| Blok | Rentang tanggal | Hari (minggu) | Kelengkapan omzet v1 | Peran |
|---|---|---:|---:|---|
| `blok_1` | `2023-07-31` – `2025-10-12` | 805 (115) | **98,76%** (`795/805`; hanya 10 hari `kosong_di_buku`) | Data utama EDA dan pemodelan: Train `637` hari, Validation `84` hari, Test `84` hari |
| `blok_2` | `2025-10-13` – `2026-05-24` | 224 (32) | **0,00%** (`217` `tanpa_catatan` dan `7` `foto_tidak_tersedia`) | Tidak diisi dan tidak dipakai untuk pelatihan |
| `blok_3` | `2026-05-25` – `2026-10-25` | 154 (22) | **40,26%** (`62/154` omzet; `34/154` laba) | Diagnostik *out-of-time* parsial dan bukti penurunan kualitas pencatatan |

Penjelasan kolom dan panduan pemakaian untuk Full-Stack dan Next-Gen AI ada di
[`dataset/DATA_DICTIONARY.md`](dataset/DATA_DICTIONARY.md).

---

## 4. Temuan EDA dan rekomendasi

![Timeline 3 blok omzet](hasil/figures/01_timeline_3blok_omzet.png)

**Temuan**

- **Pola mingguan sangat nyata** (Kruskal-Wallis `H = 103,70`, `p = 4,23e-20` pada Blok 1, `n = 795`).
  **Sabtu** paling ramai (rata-rata **Rp 10,53 juta**, median Rp 10,70 juta), disusul **Selasa** (rata-rata
  Rp 9,31 juta). **Senin** paling sepi (rata-rata **Rp 5,66 juta**, median Rp 5,13 juta), dan `7` dari
  `10` hari `kosong_di_buku` di Blok 1 jatuh pada Senin.
- **Tren turun, laba bertahan.** Omzet bulanan berada di kisaran Rp 268–293 juta pada Agustus 2023
  sampai Agustus 2024, lalu turun ke kisaran Rp 204–251 juta pada bulan-bulan penuh sesudahnya, kecuali
  Maret 2025 yang hanya Rp 130,8 juta karena Ramadan dan Lebaran. Omzet per hari operasional turun
  **`17,6%`** (Rp 8,94 juta pada Agustus–Oktober 2023 menjadi Rp 7,37 juta pada Juli–September 2025),
  sedangkan laba per hari hanya turun `1,7%` karena margin naik dari `8,39%` menjadi `10,00%`.
- **Penurunan sejalan dengan berkurangnya toko yang membeli.** Rata-rata toko pembeli per hari turun dari
  `4,41` menjadi `3,72`. Pembelian terkonsentrasi: di Blok 1, `12` dari `36` toko aktif menyumbang `80%`
  omzet, dan pesanan sejumlah kecil mitra besar berkurang atau berhenti. Sebagian mitra besar bermargin
  rendah (sekitar `5%`). Semua ini disajikan sebagai agregat, tanpa kode maupun nilai per toko.
  Ini pola yang konsisten dengan data, bukan bukti sebab-akibat.
- **Ramadan dan Lebaran memiliki empat fase** (omzet harian relatif terhadap hari biasa, 2024 / 2025):
  awal Ramadan `55% / 63%`, jelang Lebaran (H-7) `45% / 41%`, minggu Lebaran `30% / 47%`, dan pulih pada
  minggu ke-2 sampai ke-3 setelah Lebaran `94% / 124%`. Pola ini baru teramati dua kali (2024 dan 2025).
- **Margin stabil.** Pada `804` hari dengan omzet dan laba tercatat, median margin `9,71%` (rata-rata
  `9,25%`, IQR `6,87% – 11,67%`; persentil 5–95 sekitar `4,4% – 13,3%`). Hari dengan margin terendah adalah
  `2025-09-29` (`2,44%`: omzet Rp 410.000, laba Rp 10.000). Omzet harian tertinggi Rp 21.365.000
  (`2023-08-09`).
- **Catatan buku.** Ada `2` pasang baris kembar yang memang tercatat ganda di buku (`16` dan `18`
  September 2025). Sejak `7 September 2026` (Blok 3), `6` mitra besar tidak lagi muncul di foto nota,
  sehingga data September–Oktober 2026 parsial dan tidak boleh dibaca sebagai penurunan penjualan.
- **Stasioneritas dan ACF.** Seri level Blok 1 tidak stasioner menurut KPSS (`stat = 1,5541`, `p = 0,01`),
  tetapi stasioner setelah pembedaan 1 atau pembedaan musiman 7 hari (ADF `p < 0,001`, KPSS `p = 0,10`).
  ACF memuncak pada lag `7, 14, 21, 28`.

![Pola harian dan tren bulanan](hasil/figures/02_eda_dayofweek_dan_bulanan.png)

**Rekomendasi untuk Mas Sony**

1. **Atur stok mengikuti hari.** Siapkan stok lebih banyak menjelang Sabtu dan Selasa, dan lebih sedikit
   untuk Senin. Polanya kuat pada seluruh data Blok 1 (lebih dari dua tahun).
2. **Antisipasi Ramadan dan Lebaran.** Kurangi pembelian stok pada fase puasa dan jelang Lebaran
   (omzet harian sekitar 30–63% dari hari biasa, tergantung fasenya), lalu siapkan stok untuk
   pemulihan dua sampai tiga minggu setelah Lebaran. Rujukannya baru dua musim.
3. **Pantau ketergantungan pada mitra besar.** Omzet bergantung pada segelintir toko; kehilangan satu
   mitra besar langsung terasa. Syarat diskon untuk kelompok mitra bermargin rendah layak ditinjau.
4. **Teruskan pencatatan harian secara utuh, termasuk hari libur.** Perkiraan hanya berjalan bila
   sedikitnya `14` dari `28` hari terakhir tercatat; pada Blok 2 dan Blok 3 syarat itu tidak terpenuhi.
5. **Gunakan margin sekitar 9–10% sebagai acuan awal laba.** Margin cukup stabil, dan perkalian
   perkiraan omzet dengan margin menghasilkan perkiraan laba mingguan dengan MAE sekitar Rp 0,8 juta
   pada Test (bagian 5D).

Laporan tren untuk Mas Sony (`PRD §12`) disusun terpisah oleh Ridho.

---

## 5. Eksperimen peramalan

Seluruh eksperimen berjalan secara kronologis oleh [`scripts/run_experiments.py`](scripts/run_experiments.py)
dan hanya memakai data sebelum titik prediksi:

- **Train**: `2023-07-31` – `2025-04-27` (`637` hari, `91` minggu; `7` hari `kosong_di_buku`).
- **Validation**: `2025-04-28` – `2025-07-20` (`84` hari, `12` minggu).
- **Test**: `2025-07-21` – `2025-10-12` (`84` hari, `12` minggu; `81` hari diketahui dan `9` minggu penuh).
- **Backtest bulanan**: `7` bulan penuh 2025 (Januari–Juni dan Agustus), jendela melebar (*expanding*).
- **Stage 1**: pendekatan *missing-aware* (data kosong dibiarkan) dibandingkan dengan imputasi berpola
  (Kalman Smoother, interpolasi berbasis STL, dan interpolasi linear), yang hanya mengisi `7` hari
  `kosong_di_buku` di Train. Modelnya `SARIMAX`, *state-space UC*, `Ridge`, dan `Random Forest`.
- **Stage 2**: menambahkan kalender resmi
  ([`dataset/referensi/kalender_libur.csv`](dataset/referensi/kalender_libur.csv), `118` entri sampai Juni 2027;
  [`scripts/calendar_utils.py`](scripts/calendar_utils.py)) sebagai fitur eksogen (`is_ramadhan`,
  `is_lebaran_window`), model adaptif `Stage2_Rizu_MA56_Kal4Fase_DOW` (rata-rata bergerak 56 hari
  dengan faktor hari dan empat fase Ramadan/Lebaran), dan model gabungan
  `Stage2_Hybrid_SARIMAX_MA56_Kal4Fase` (50% `Stage2_Exp1_SARIMAX011_Exog` dan 50% model adaptif).
  Evaluasi dilengkapi interval prediksi 80%, *paired block bootstrap* 95%, metrik `MdAPE`, dan ablasi
  transformasi target.
- **Baseline**: `Coverage-aware MA-7` (harian), `Weekly MA-4` (mingguan), dan `Daily MA-28` serta
  `Monthly MA-3` (bulanan).

Metrik utama adalah **MAE (Rp)**, didampingi `WAPE`, `RMSE`, `MAPE` operasional (hari bernilai nol
dikecualikan), dan `MdAPE`. MAE dipilih sebagai metrik utama karena hari libur bernilai nol dan empat hari
sepi di bawah Rp 1 juta membuat `MAPE` sulit ditafsirkan.

### A. Ablasi transformasi target (Validation, `n = 84`, `SARIMAX(1,0,1)(1,1,1,7)` dengan eksogen)

| Transformasi | MAE (Rp) | RMSE (Rp) | WAPE | MAPE Op | MdAPE Op | Catatan |
|---|---:|---:|---:|---:|---:|---|
| `Sqrt_Raw` | 2.390.844 | 3.016.690 | 33,04% | 69,69% | 28,24% | MAE terendah, selisih sangat tipis |
| `Raw_Scaled_IDR` (dipakai) | 2.398.498 | 2.985.351 | 33,15% | 74,72% | 27,08% | RMSE dan MdAPE terendah; tidak perlu koreksi retransformasi saat menjumlah beberapa hari |
| `Log1p_Median` | 2.400.348 | 3.084.147 | 33,18% | 67,44% | 27,47% | Retransformasi median cenderung meremehkan total |
| `Sqrt_BiasCorrected` | 2.494.368 | 3.062.469 | 34,47% | 76,92% | 29,56% | Koreksi varians menambah bias ke atas |
| `Log1p_SmearingMean` | 2.619.132 | 3.176.913 | 36,20% | 79,31% | 30,60% | Koreksi *smearing* Duan menghasilkan prediksi terlalu tinggi |

### B. Perbandingan harian 1-step-ahead (Validation `n = 84`, Test `n = 81`)

Diurutkan menurut MAE Test. Baris "Retrain" memakai model yang dilatih ulang pada Train+Validation.

| Model | Tahap | Val MAE (Rp) | Test MAE (Rp) | Test RMSE (Rp) | Test WAPE | Test MAPE Op | Test MdAPE |
|---|---|---:|---:|---:|---:|---:|---:|
| `Exp1_SARIMAX_MissingAware` (Retrain) | Stage 1 | 2.322.601 | 2.697.310 | 3.330.173 | 37,46% | 71,76% | 36,07% |
| `Exp2_SARIMAX_STLImp` (Val dan Test: Train-only) | Stage 1 | 2.322.076 | 2.697.574 | 3.327.896 | 37,47% | 71,42% | 36,45% |
| `Exp2_SARIMAX_KalmanImp` (Retrain) | Stage 1 | 2.326.131 | 2.698.282 | 3.327.831 | 37,48% | 71,43% | 36,03% |
| `Stage2_Exp1_SARIMAX101_011_Exog` (Retrain) | Stage 2 | 2.399.580 | 2.721.642 | 3.314.199 | 37,80% | 78,70% | 33,87% |
| `Stage2_Exp1_UC_LLT_Exog` (Retrain) | Stage 2 | 2.345.700 | 2.730.065 | 3.347.845 | 37,92% | 72,13% | 34,02% |
| `Stage2_Exp1_Ensemble_SX011_UCLLT_Exog` (Retrain) | Stage 2 | 2.347.547 | 2.730.482 | 3.346.902 | 37,92% | 73,87% | 33,58% |
| `Stage2_Exp1_SARIMAX011_Exog` (Retrain) | Stage 2 | 2.356.750 | 2.730.899 | 3.353.521 | 37,93% | 75,62% | 34,40% |
| **`Stage2_Hybrid_SARIMAX_MA56_Kal4Fase` (Retrain), model terpilih** | Stage 2 | 2.395.299 | 2.762.998 | 3.417.971 | 38,37% | 83,11% | 31,95% |
| `Exp2_SARIMAX_LinearImp` (Retrain) | Stage 1 | 2.407.927 | 2.806.593 | 3.441.511 | 38,98% | 78,36% | 35,14% |
| `Stage2_Rizu_MA56_Kal4Fase_DOW` | Stage 2 | 2.486.534 | 2.898.095 | 3.587.402 | 40,25% | 92,05% | 32,53% |
| `Stage2_Exp2_HGBR_MAE_Exog_STLImp` (Retrain) | Stage 2 | 2.380.572 | 2.987.938 | 3.651.115 | 41,50% | 104,89% | 30,89% |
| `Exp1_Baseline_Coverage_MA7` | Baseline | 2.997.379 | 3.412.475 | 4.246.347 | 47,39% | 124,00% | 36,05% |
| `Exp1_Baseline_Seasonal_Naive_7` | Baseline | 3.210.000 | 3.929.848 | 4.845.086 | 54,58% | 95,81% | 48,98% |

Cara membaca tabel ini:

- Tabel ini memuat model utama; seluruh 32 baris ada di `hasil/tables/exp_daily_test.csv`.
- Pada MAE harian, model terbaik adalah `Exp1_SARIMAX_MissingAware`; Hybrid berada di urutan ke-10 dari
  20 model (satu varian per model). Model SARIMAX terbaik menurunkan MAE sekitar `21%` (Test) dan `22,5%`
  (Validation) dibanding baseline `Coverage MA-7`.
- `MAPE` Test terangkat sampai sekitar `71%` hanya karena `4` hari dengan omzet di bawah Rp 1 juta
  (misalnya `2025-09-29`). `MdAPE`, yang tidak terpengaruh hari-hari ekstrem itu, ada di kisaran
  `30,9% – 36,1%`; yang terendah adalah `HGBR_MAE` (`30,89%`), disusul Hybrid (`31,95%`).
- Hybrid mengungguli `Coverage MA-7` secara signifikan pada Test: selisih MAE `-Rp 649.477` per hari
  (CI 95% `[-1,01 jt, -0,33 jt]`).
- Pendekatan *missing-aware*, Kalman, dan STL nyaris imbang (selisih MAE di bawah `0,1%`). Hal ini wajar
  karena hanya `7` hari yang diimputasi di Train. Interpolasi linear lebih buruk (`Rp 2,81 juta`), dan
  baseline `Coverage MA-7` paling jauh (`Rp 3,41 juta`).

### C. Target MVP: perkiraan mingguan (Test `9` minggu) dan bulanan (Backtest `7` bulan 2025)

| Horizon | Model | Tahap | MAE (Rp) | RMSE (Rp) | WAPE | MAPE Op | MdAPE |
|---|---|---|---:|---:|---:|---:|---:|
| Mingguan | `Stage2_Rizu_MA56_Kal4Fase_DOW_7dSum` | Stage 2 adaptif | 5.642.952 | 7.715.745 | 11,41% | 12,10% | 7,08% |
| Mingguan | **`Stage2_Hybrid_SARIMAX_MA56_Kal4Fase_7dSum`, model terpilih** | Stage 2 Hybrid | 5.707.790 | 7.711.081 | 11,54% | 12,24% | 7,89% |
| Mingguan | `Stage2_Exp2_SARIMAX011_Exog_STLImp_7dSum` | Stage 2 | 5.772.363 | 7.718.083 | 11,67% | 12,38% | 8,12% |
| Mingguan | `Stage2_Exp1_SARIMAX011_Exog_7dSum` | Stage 2 | 5.772.629 | 7.713.031 | 11,67% | 12,38% | 8,09% |
| Mingguan | `Stage2_Exp1_Ensemble_SX011_UCLLT_Exog_7dSum` | Stage 2 | 5.807.613 | 7.677.472 | 11,74% | 12,33% | 7,12% |
| Mingguan | `Exp1_SARIMAX_MissingAware_7dSum` | Stage 1 | 6.115.850 | 7.942.834 | 12,36% | 13,02% | 8,95% |
| Mingguan | `Baseline_Weekly_MA4` | Baseline | 6.178.639 | 8.914.854 | 12,49% | 13,51% | 6,67% |
| Mingguan | `Baseline_Coverage_MA7_x7` | Baseline | 11.442.389 | 13.594.929 | 23,13% | 23,22% | 19,59% |
| Bulanan | `Stage2_Exp1_Ensemble_SX011_UCLLT_Exog_MonthlySum` | Stage 2 | 10.318.762 | 17.139.989 | 4,95% | 6,58% | 1,60% |
| Bulanan | `Stage2_Exp1_SARIMAX011_Exog_MonthlySum` | Stage 2 | 10.398.743 | 15.475.387 | 4,99% | 6,38% | 2,93% |
| Bulanan | **`Stage2_Hybrid_SARIMAX_MA56_Kal4Fase_MonthlySum`, model terpilih** | Stage 2 Hybrid | 10.665.317 | 11.841.354 | 5,12% | 5,77% | 3,67% |
| Bulanan | `Stage2_Rizu_MA56_Kal4Fase_DOW_MonthlySum` | Stage 2 adaptif | 11.369.159 | 12.723.759 | 5,46% | 5,37% | 4,45% |
| Bulanan | `Baseline_Daily_MA28_xDays` | Baseline | 31.651.908 | 50.156.581 | 15,20% | 19,31% | 4,77% |
| Bulanan | `Exp1_StateSpace_UC_MissingAware_MonthlySum` | Stage 1 | 32.686.362 | 46.303.493 | 15,69% | 18,54% | 8,02% |
| Bulanan | `Exp1_SARIMAX_MissingAware_MonthlySum` | Stage 1 | 35.038.579 | 50.234.094 | 16,82% | 21,03% | 5,33% |
| Bulanan | `Baseline_Monthly_MA3` | Baseline | 36.466.214 | 46.945.452 | 17,51% | 21,06% | 10,02% |
| Bulanan | `Baseline_Monthly_ExpandingMean` | Baseline | 56.016.183 | 67.351.994 | 26,89% | 31,95% | 21,96% |

Cara membaca tabel ini (tabel lengkap di `hasil/tables/exp_weekly_val_test.csv` dan
`exp_monthly_backtest.csv`):

- **Mingguan.** Hybrid (`Rp 5,71 juta`) lebih baik daripada `Weekly MA-4` (`Rp 6,18 juta`) pada Test,
  tetapi selisihnya tidak signifikan secara statistik (selisih `-Rp 0,47 juta`, CI 95% `[-1,77 jt, +0,05 jt]`).
  Pada Validation `Weekly MA-4` justru yang terbaik (`Rp 5,64 juta` melawan `Rp 6,45 juta` milik Hybrid;
  lihat `hasil/tables/exp_weekly_val_test.csv`). Jadi untuk horizon mingguan bukti bahwa model lebih baik
  daripada baseline belum kuat.
- **Bulanan.** Keunggulan atas baseline besar dan signifikan terhadap `ExpandingMean` dan `Monthly MA-3`
  (bagian D), tetapi sebagian besar berasal dari satu bulan, Maret 2025 (Ramadan dan Lebaran): galat baseline
  `Daily MA-28` pada bulan itu `Rp 101,6 juta`, melawan `Rp 20,3 juta` milik Hybrid. Tanpa Maret, MAE `Daily
  MA-28` `Rp 20,0 juta` melawan Hybrid `Rp 9,05 juta`, dan `SARIMAX011_Exog` sendiri (`Rp 5,93 juta`)
  lebih akurat daripada Hybrid.
- Jumlah titik evaluasi kecil (`9` minggu dan `7` bulan), sehingga seluruh angka mingguan dan bulanan
  bersifat indikatif.

![Dampak Stage 2 Hybrid dibanding Stage 1](hasil/figures/08_stage1_vs_stage2_tuning_impact.png)

### D. Uji statistik, interval 80%, laba, sensitivitas, dan Blok 3

- **Bootstrap (*paired block*, CI 95%)**, [`exp_bootstrap_and_intervals.csv`](hasil/tables/exp_bootstrap_and_intervals.csv):
  - Harian Test: Hybrid lebih baik daripada `Coverage MA-7` (`-Rp 649.477` per hari, CI `[-1.012.023, -331.930]`).
  - Mingguan Test: Hybrid melawan `Weekly MA-4` dan melawan `SARIMAX011_Exog` tidak signifikan.
  - Bulanan 2025: Hybrid lebih baik daripada `ExpandingMean` (`-Rp 45,35 juta`, CI `[-79,84 jt, -24,96 jt]`) dan
    `Monthly MA-3` (`-Rp 25,80 juta`, CI `[-46,19 jt, -14,21 jt]`); melawan `SARIMAX011_Exog` tidak signifikan.
    `Daily MA-28`, baseline bulanan resmi di Q-05, belum diuji dengan bootstrap.
- **Interval prediksi 80%**: rasio mingguan `[0,8674; 1,1972]` dikalibrasi dari Validation dan mencakup
  `77,8%` (`7/9` minggu) pada Test. Rasio bulanan `[0,9489; 1,0965]` dikalibrasi dari backtest 2025 itu sendiri,
  dengan cakupan `71,4%` (`5/7` bulan). Angka bulanan ini tidak bebas dari data yang dipakai
  mengalibrasinya.
- **Perkiraan laba mingguan** (*true 7-day-ahead*, Test `9` minggu): omzet 7 hari dari Hybrid dikalikan
  margin rata-rata Train+Validation (`9,22%`) menghasilkan MAE `Rp 797.098` (`WAPE 16,34%`, `MdAPE 14,80%`),
  yang terbaik di antara pendekatan laba. Dengan margin median (`9,66%`), MAE `Rp 821.448`, RMSE terendah
  `Rp 1.000.224`, dan `MdAPE 10,71%`. Pembandingnya: `Laba_Weekly_Baseline_MA4` (MAE `Rp 836.472`),
  `Laba_Direct_Stage2_SARIMAX011_Exog_7dSum` (`Rp 873.427`), dan `Laba_Direct_SARIMAX_7dSum` (`Rp 1.009.747`).
  Selisih antar pendekatan ini kecil dan tidak diuji signifikansinya.
- **Sensitivitas hari libur tanpa angka**: memberi `0.0` pada `17` hari `libur_tanpa_angka` (`v1`)
  sedikit menurunkan MAE Test SARIMAX (`Rp 2.697.310` pada `v1` melawan `Rp 2.718.059` pada `v0`) dan membuat `6`
  bulan penuh di Blok 1 (Desember 2024 – Mei 2025) menjadi lengkap sehingga bisa dipakai sebagai
  titik evaluasi bulanan.
- **Diagnostik *out-of-time* Blok 3** (`62` hari teramati setelah jeda `224` hari): `Coverage_MA7` (MAE
  `Rp 2,66 juta`) dan `StateSpace_UC` (`Rp 2,78 juta`) beradaptasi lebih cepat daripada
  `Stage2_Exp1_SARIMAX011_Exog` (`Rp 2,89 juta`), `Stage2_Hybrid` (`Rp 2,91 juta`, `WAPE 48,53%`),
  `Stage2_Rizu_MA56` (`Rp 3,05 juta`), dan `ML_Ridge` (`Rp 3,21 juta`). Setelah jeda panjang dan dengan
  data terfragmentasi (`40,26%` lengkap), model yang lebih rumit tidak memberi keuntungan.

---

## 6. Model terpilih, keterbatasan, dan cara membacanya

**Model terpilih: `Stage2_Hybrid_SARIMAX_MA56_Kal4Fase`**, gabungan 50% `Stage2_Exp1_SARIMAX011_Exog`
dan 50% `MA56 Kalender 4-Fase DOW`.

- **Alasan.** Pada backtest bulanan 2025 Hybrid memiliki RMSE terendah (`Rp 11,84 juta`; MAE `Rp 10,67 juta`,
  `WAPE 5,12%`, `MAPE 5,77%`) dan memotong galat bulan Ramadan (Maret 2025) dari `28,48%` (`SARIMAX011_Exog`
  saja) menjadi `15,55%`. Pada Test mingguan Hybrid peringkat ke-2 (`MAE Rp 5,71 juta`, `WAPE 11,54%`). Ia
  juga memiliki `MdAPE` harian yang rendah (`31,95%`). Dibanding baseline bulanan, galatnya lebih rendah
  sekitar `81%` terhadap `ExpandingMean` dan sekitar `66%` terhadap `Daily MA-28`.
- **Pemilihan ini bukan pemenang mutlak.** Hybrid bukan yang terbaik pada MAE harian (peringkat ke-10),
  MAE mingguan Test (peringkat ke-2 setelah model adaptif), maupun MAE bulanan (peringkat ke-4). Ia dipilih
  sebagai kompromi: `SARIMAX011_Exog` lebih akurat di bulan biasa tetapi lemah di Ramadan, sedangkan model
  adaptif 4 fase kuat di Ramadan tetapi kurang stabil di bulan biasa. Bobot `50/50` ditetapkan tetap dan tidak disetel.
- **Pilihan dibuat setelah melihat hasil Test dan backtest.** Hybrid disusun pada Stage 2 setelah Stage 1
  dievaluasi. Karena itu angka Test dan backtest 2025 tidak sepenuhnya bebas dari pengaruh pemilihan model, dan
  kemungkinan sedikit optimistis. Orde SARIMAX Stage 1 dan level UC sendiri dipilih dari Validation.
- **Parameter** disimpan ringan di [`hasil/models/champion_params.json`](hasil/models/champion_params.json)
  (`< 4 KB`). Versi model terlatih siap pakai dalam satu file `.joblib` (`4 KB`, tanpa seri omzet harian maupun objek
  statsmodels) dibuat oleh
  [`scripts/export_model_joblib.py`](scripts/export_model_joblib.py) dan diunggah ke Google Drive (tautan di
  [README root](../README.md#model-machine-learning)); file itu tidak di-commit agar repo tetap ringan.

**Keterbatasan**

1. Model hanya memperkirakan **total omzet atau laba usaha**, bukan per varian produk atau per toko.
2. Bergantung pada pencatatan harian yang berkesinambungan. Bila hari teramati dalam `28` hari terakhir
   kurang dari `14` (seperti Blok 2 dan Blok 3), status perkiraan adalah `insufficient_data` (sesuai
   `FR-15`). Data yang ada berakhir 25 Oktober 2026, sehingga per 6 Desember 2026 perkiraan terkini
   belum bisa dibuat sampai catatan operasional baru terkumpul.
3. Data latih hanya sekitar dua tahun dengan dua musim Ramadan (2024 dan 2025). Ramadan 2026 jatuh di
   jeda data sehingga pola Ramadan belum pernah diuji pada musim ketiga.
4. Evaluasi memakai `9` minggu dan `7` bulan, sehingga selisih antarmodel yang kecil tidak bisa
   dianggap pasti.
5. Dataset adalah catatan buku. Kesalahan baca atau catat yang tidak terdeteksi pada tahap digitalisasi
   (lihat [`docs/digitalisasi_foto.md`](docs/digitalisasi_foto.md)) ikut terbawa ke model.
6. Nilai omzet adalah "biasanya setelah diskon" (konfirmasi Sony, 4 Desember 2026), sehingga mungkin
   tidak persis sama dengan penjualan bersih yang dicatat aplikasi.

---

## 7. Paket serah terima

Skrip [`scripts/generate_handoff_exports.py`](scripts/generate_handoff_exports.py) dan CLI inferensi
[`scripts/predict_forecast.py`](scripts/predict_forecast.py) menghasilkan data yang cocok dengan
`apps/api/prisma/schema.prisma` dan lolos `CHECK` constraint PostgreSQL di `migration.sql`. Panduan
lengkap untuk Full-Stack dan Next-Gen AI ada di
[`hasil/handoff/HANDOFF_GUIDE_FS_AE.md`](hasil/handoff/HANDOFF_GUIDE_FS_AE.md).

| File di `hasil/handoff/` | Isi |
|---|---|
| `historical_daily_revenue.csv` dan `.json` | `857` hari teramati (`2023-07-31` – `2026-10-25`) untuk tabel `historical_daily_revenue`: `revenue_definition = "setelah_diskon"`, `source = "sony_buku_v1"`, `is_dummy = false` |
| `revenue_forecasts.json`, `revenue_forecasts_active.csv`, `revenue_forecasts_fallback_example.csv` | **Contoh** isi tabel `revenue_forecasts`: perkiraan berstatus `available` seandainya dibuat pada akhir Blok 1 (minggu `2025-10-13..19` = `Rp 49.239.409`, bulan `2025-11` = `Rp 212.005.226`) dan contoh `insufficient_data` per `2026-10-25`. Keduanya bukan perkiraan terkini. |
| `forecast_intervals_summary.json` | Rentang 80%, estimasi laba, dan tingkat keyakinan untuk contoh di atas |
| `panduan_belanja.txt` | Contoh ringkasan bahasa sederhana untuk pemilik dan chatbot, dari contoh yang sama |

Keputusan integrasi `Q-04` dan `Q-05` (syarat data minimum, penanda `method`, jadwal pembaruan, dan cara
impor) disetujui ketua tim pada 5 Desember 2026 (`../docs/PRD.md` bagian 11). Ringkasannya ada di
panduan serah terima bagian 3, bersama tiga hal yang masih terbuka di bagian 4.

---

## 8. Pemeriksaan ketepatan dan reproduksi

- **Pengujian otomatis**: `python -m pytest tests -q` menjalankan `11` pengujian (`7` di
  `test_pipeline_and_leakage.py`, `3` di `test_dataset_v1.py`, `1` di `test_export_model_joblib.py`). Cakupannya: tidak ada kebocoran data
  masa depan pada Hybrid dan model MA kalender, kolom privasi dan jumlah baris, hari nol dan hari
  kosong, kontrak Prisma dan batas `insufficient_data`, kalender dan empat fase, JSON ketat, serta
  tidak adanya kode toko atau angka per toko di dokumen. Seluruhnya lolos pada 6 Desember 2026.
- **Reproduksi eksperimen**: pada 6 Desember 2026 eksperimen dijalankan ulang di lingkungan terpisah
  (Python 3.14.10, pustaka sesuai `requirements.txt`). MAE bergeser paling besar `1,6%` (pembanding laba
  mingguan `SARIMAX` langsung) dan selebihnya di bawah `0,4%`. Tiga model teratas pada tabel harian Test
  tidak berubah, begitu pula kesimpulan di dokumen ini.
- **Angka dalam dokumen**: nilai EDA, margin, blok, dan selisih pada tabel dicocokkan dengan
  `dataset/harian_v1.csv` dan `hasil/tables/`.
- **Belum dilakukan**: pencocokan dengan rekap pembanding dari Sony dan validasi hasil impor di
  database bersama Full-Stack.

---

## 9. Cara menjalankan ulang

```powershell
# 1. Buat dan aktifkan lingkungan virtual (Python 3.12 atau lebih baru)
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt -c requirements-lock.txt
# (lintas OS tanpa lockfile: pip install -r requirements.txt)

# 2. Jalankan pengujian (hanya butuh dataset v1 yang ada di repo)
.\.venv\Scripts\python.exe -m pytest tests -q

# 3. Jalankan eksperimen Stage 1, Stage 2, dan Hybrid; menulis ulang hasil/tables, hasil/figures, hasil/models
.\.venv\Scripts\python.exe scripts\run_experiments.py

# 4. Hasilkan paket serah terima di hasil/handoff/
.\.venv\Scripts\python.exe scripts\generate_handoff_exports.py

# 5. Perkiraan dinamis untuk data dan tanggal tertentu (--model hybrid | sarimax)
.\.venv\Scripts\python.exe scripts\predict_forecast.py --input hasil\handoff\historical_daily_revenue.csv --as-of 2025-10-12 --model hybrid

# 6. Ekspor model terpilih ke satu file .joblib (4 KB, tidak di-commit), lalu uji muat ulang
.\.venv\Scripts\python.exe scripts\export_model_joblib.py
.\.venv\Scripts\python.exe scripts\export_model_joblib.py --load hasil\models\sony_snack_forecast_hybrid.joblib
```

Membangun ulang dataset `v1` dari `v0` hanya bisa dilakukan oleh pemegang `v0` (lokal, tidak di repo):

```powershell
.\.venv\Scripts\python.exe scripts\prepare_dataset.py --raw-dir <folder berisi harian.csv dan transaksi.csv v0>
```

Langkah 3 dan 4 menimpa file di `hasil/` termasuk `updated_at` pada contoh perkiraan. Periksa dengan
`git diff` dan kabari Full-Stack bila isi serah terima berubah.

Notebook, dijalankan berurutan dari folder `notebooks/`:
[`00_data_wrangling.ipynb`](notebooks/00_data_wrangling.ipynb),
[`01_eda_storytelling.ipynb`](notebooks/01_eda_storytelling.ipynb), dan
[`02_forecasting_experiments.ipynb`](notebooks/02_forecasting_experiments.ipynb).
