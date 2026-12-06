# Laporan Kemajuan Sub-Tim Data Science (Minggu 2, Tim A26-CS134)

**Periode laporan**: 27 November – 4 Desember 2026 (untuk Laporan Kemajuan program, 4–6 Desember 2026)  
**Diperbarui**: 6 Desember 2026  
**PIC Data Science**: Ananta Galih Mahardhika (`DS318B6Y0179`) dan Rizki Utama Fauzi (`DS200B6Y1972`)  
**Mitra UMKM**: Distributor makanan ringan Mas Sony (Cilegon)

Dokumen ini ringkasan status. Rincian metode dan angka ada di [`../README.md`](../README.md); asal data
ada di [`../docs/digitalisasi_foto.md`](../docs/digitalisasi_foto.md).

---

## 1. Ringkasan capaian

Tugas `DS-01`, `DS-02`, dan `DS-03` selesai setelah mentoring 27 November 2026 bersama Advisor
Ricky Indra Gunawan, dan sudah digabung ke `main` lewat PR #4, #5, dan #6. `DS-04` (dokumentasi asal data dan
perapian dokumen) dikerjakan di PR #17. Paket serah terima untuk `H-02` tersedia; integrasinya ke dasbor
dikerjakan Full-Stack dan Next-Gen AI. Keputusan `Q-04` dan `Q-05` disetujui ketua tim pada 5 Desember 2026.

1. **`DS-01`: dataset bersih `v1` dan kamus data (`dataset/`).**
   - [`scripts/prepare_dataset.py`](../scripts/prepare_dataset.py) memvalidasi `1.183` hari
     (`31 Jul 2023 – 25 Okt 2026`), memisahkan **`0`** (`25` hari toko tutup menurut catatan: `8`
     `nol_tercatat` dan `17` `libur_tanpa_angka`) dari **`NaN`** (catatan hilang, foto tidak ada, atau
     tidak lengkap), membuang identitas toko dan kolom bocoran `jumlah_toko`, serta menyusun
     [`dataset/DATA_DICTIONARY.md`](../dataset/DATA_DICTIONARY.md).
   - Dari `25` hari bernilai nol, `13` jatuh pada libur nasional, cuti bersama, atau Idul Fitri, dan
     `12` adalah hari toko tutup menurut buku.

2. **`DS-02`: EDA dan *data storytelling*** ([`notebooks/01_eda_storytelling.ipynb`](../notebooks/01_eda_storytelling.ipynb)).
   - Tiga blok periode: Blok 1 (`805` hari, `98,76%` lengkap), Blok 2 (`224` hari, `0%`, tidak diisi),
     Blok 3 (`154` hari, `40,26%` parsial). Ditambah catatan audit ganda `16` dan `18` September 2025 dan
     hilangnya `6` mitra besar dari foto nota sejak `7` September 2026.
   - Temuan utama: puncak **Sabtu** (rata-rata Rp 10,53 juta) dan **Selasa** (Rp 9,31 juta), hari sepi
     **Senin** (Rp 5,66 juta; Kruskal-Wallis `p = 4,23e-20`), median margin `9,71%`, dan penurunan omzet
     per hari operasional `17,6%` yang sejalan dengan berkurangnya toko pembeli (`4,41` menjadi `3,72` toko per
     hari) dan konsentrasi pembelian (`12` dari `36` toko aktif menyumbang `80%` omzet), sementara laba
     per hari hanya turun `1,7%` karena margin naik (`8,39%` menjadi `10,00%`). Semua dalam bentuk agregat.

3. **`DS-03`: eksperimen peramalan** ([`scripts/run_experiments.py`](../scripts/run_experiments.py),
   [`notebooks/02_forecasting_experiments.ipynb`](../notebooks/02_forecasting_experiments.ipynb)).
   - **Stage 1**: *missing-aware* melawan imputasi berpola (Kalman, STL, linear) pada Train.
   - **Stage 2**: kalender resmi SKB 3 Menteri ([`dataset/referensi/kalender_libur.csv`](../dataset/referensi/kalender_libur.csv)),
     model adaptif `Stage2_Rizu_MA56_Kal4Fase_DOW`, dan model terpilih `Stage2_Hybrid_SARIMAX_MA56_Kal4Fase`
     (50% `Stage2 SARIMAX011_Exog` dan 50% model adaptif). Evaluasi dilengkapi interval 80%, bootstrap
     95%, `MdAPE`, dan ablasi transformasi.
   - **10 pengujian `pytest`** (7 di `test_pipeline_and_leakage.py`, 3 di `test_dataset_v1.py`) lolos pada
     6 Desember 2026. Eksperimen juga dijalankan ulang di salinan terpisah dan hasilnya sama dengan yang
     tercatat (selisih MAE di bawah `1,6%`, umumnya di bawah `0,4%`).

| Horizon | Model | MAE (Rp) | WAPE | MAPE / MdAPE | Dibanding baseline |
|---|---|---:|---:|---|---|
| Harian Validation (`n=84`) | `Exp2_SARIMAX_STLImp` dan `Exp1_SARIMAX_MissingAware` (terbaik) | `2.322.076` / `2.322.601` | `32,09%` / `32,10%` | `62,4%` / `27,1%` | MAE turun sekitar `22,5%` dari `Coverage_MA7` (`2.997.379`) |
| Harian Test (`n=81`) | `Exp1_SARIMAX_MissingAware` (MAE terbaik) dan `Stage2_Hybrid` | `2.697.310` / `2.762.998` | `37,46%` / `38,37%` | `71,76%` / `36,07%` dan `83,11%` / `31,95%` | Hybrid lebih baik daripada `Coverage_MA7` secara signifikan (`-Rp 649.477` per hari, bootstrap 95%). `MdAPE` terendah: `HGBR_MAE` (`30,89%`) |
| Mingguan Test (`9` minggu) | `Stage2_Hybrid_..._7dSum` (terpilih) | `5.707.790` | `11,54%` | `12,24%` / `7,89%` | Lebih baik daripada `Stage2 SARIMAX` (`5,77 jt`), Stage 1 (`6,12 jt`), dan `Weekly_MA4` (`6,18 jt`; selisih ini **tidak signifikan**). Model adaptif sedikit lebih rendah (`5,64 jt`). Pada Validation, `Weekly_MA4` lebih baik (`5,64 jt` melawan `6,45 jt`) |
| Bulanan (`7` bulan 2025) | `Stage2_Hybrid_..._MonthlySum` (terpilih) | `10.665.317` | `5,12%` | `5,77%` / `3,67%` | RMSE terendah (`Rp 11,84 jt`). Signifikan lebih baik daripada `ExpandingMean` (`56,02 jt`, turun `81%`) dan `Monthly_MA3`; keunggulan sebagian besar berasal dari Maret 2025 (Ramadan) |
| Laba mingguan (`9` minggu, *7-day-ahead*) | `Stage2_Hybrid7d × margin rata-rata (9,22%)` | `797.098` | `16,34%` | `16,35%` / `14,80%` | Terbaik di antara pendekatan laba; `Weekly_MA4` `836.472`, `Direct_Stage2` `873.427` |

4. **Paket serah terima untuk `H-02` dan CLI inferensi** (`hasil/handoff/`, [`scripts/predict_forecast.py`](../scripts/predict_forecast.py)).
   - [`historical_daily_revenue.csv`](handoff/historical_daily_revenue.csv) (`857` baris,
     `revenue_definition = "setelah_diskon"`) siap diimpor.
   - Berkas perkiraan (`revenue_forecasts.json`, `forecast_intervals_summary.json`, `panduan_belanja.txt`)
     adalah **contoh** seolah-olah dibuat pada 12 Oktober 2025, bukan perkiraan terkini. Panduan lengkap:
     [`HANDOFF_GUIDE_FS_AE.md`](handoff/HANDOFF_GUIDE_FS_AE.md).
   - Parameter model disimpan ringan di [`hasil/models/champion_params.json`](models/champion_params.json)
     (menggantikan `.joblib` `91,5 MB`).

---

## 2. Status checklist Tech Stack (Data Science)

### A. Main Quest

- [x] **#1** Mengidentifikasi masalah UMKM bersama tim dan menjelaskan peran data (`README.md` bagian 1, PRD).
- [x] **#2** Merumuskan pertanyaan bisnis: 6 pertanyaan (`README.md` bagian 1).
- [x] **#3** Data *wrangling*: *gathering* ([`docs/digitalisasi_foto.md`](../docs/digitalisasi_foto.md)), *assessing* dan *cleaning*
  ([`notebooks/00_data_wrangling.ipynb`](../notebooks/00_data_wrangling.ipynb), `prepare_dataset.py`, `audit_summary_v1.json`,
  aturan `0` melawan `NaN`, penghapusan kolom bocoran). Audit atas `v0` (per toko) hanya tampil sebagai ringkasan.
- [x] **#4** Mengolah dan menganalisis data beserta penjelasan proses dan hasil (notebook 01 dan 02).
- [x] **#5** Temuan dan rekomendasi: `README.md` bagian 4. Laporan tren untuk Mas Sony disusun Ridho (PRD §12).
- [x] **#6** Data dan hasil dalam bentuk yang bisa dipakai tim lain, dengan cara pemakaian
  (`DATA_DICTIONARY.md`, `hasil/handoff/`).
- [ ] **#7** Memeriksa ketepatan data dan hasil analisis. **Sebagian selesai** pada 6 Desember 2026: verifikasi
  foto terhadap Excel (620 temuan) dan pembacaan ulang kedua, audit total harian melawan transaksi (`0`
  selisih), 10 pengujian otomatis, eksperimen dijalankan ulang, dan angka dokumen diperiksa ulang
  terhadap data. **Belum**: pencocokan dengan rekap Sony sebagai pembanding independen, dan validasi
  hasil impor di database serta dasbor bersama Full-Stack.

### B. Side Quest (hanya yang relevan)

- **Penyediaan data untuk AI**: kamus data, split kronologis tanpa kebocoran, dan rekayasa fitur
  kalender sudah ada. Data dummy tidak dipakai, karena data primer Blok 1 lengkap `98,76%`. Bot v1 tidak
  menjawab pertanyaan omzet dan perkiraan (Q-AI-1 di `apps/ai-service/AGENTS.md`), jadi kebutuhan data
  dengan tim AI saat ini terbatas pada panduan serah terima.
- **Model prediksi**: model *forecasting* dengan rekayasa fitur (kalender, fase Ramadan), pengujian pada
  data yang tidak dilatih, dan perbandingan model beserta keterbatasannya sudah ada.
  *Integrasi hasil ke aplikasi web belum*: kartu perkiraan (`H-02`) menunggu Full-Stack.
- **Dasbor pemantau bisnis**: belum dibuat di folder ini. Dasbor analitik dikerjakan Full-Stack di
  `apps/web`. Item Streamlit, filter, dan unggah file tidak dipaksakan.

---

## 3. Tindak lanjut

- **Perlu keputusan ketua tim** (rincian di `hasil/handoff/HANDOFF_GUIDE_FS_AE.md` bagian 4): siapa yang
  menjalankan pembaruan mingguan dan menulis ke `revenue_forecasts` (aturan repo: hanya `apps/api` yang menulis
  ke database), dan apakah perkiraan mingguan ditampilkan sebagai model atau sebagai *Perkiraan Awal*.
- **Dengan Full-Stack dan AI (`H-02`)**: impor `historical_daily_revenue.csv` lewat seed/upsert, lalu validasi
  jumlah baris (`857`), total, dan tampilan grafik.
- **Dengan Mas Sony**: tanyakan rekap pembanding untuk mencocokkan total harian, dan tanyakan alasan 6 mitra besar tidak
  tercatat sejak 7 September 2026.
- **Administrasi**: pastikan seluruh anggota DS sudah mengisi feedback mentoring Advisor di platform Dicoding.
