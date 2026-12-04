# Kamus Data v1: Dataset Penjualan UMKM Sony Snack (Tim A26-CS134)

Versi ini (**v1**, bebas identitas toko & siap analisis/pemodelan) dibangun secara reproduktif oleh `scripts/prepare_dataset.py` dari data primer hasil digitalisasi buku catatan penjualan UMKM **Distributor Makanan Ringan Mas Sony** (`Konteks/dataset/harian.csv`).

- **Periode kalender**: `2023-07-31` s.d. `2026-10-25` (**1.183 hari** berurutan tanpa celah/duplikat).
- **Satuan moneter**: Rupiah (IDR).
- **Sumber data**: `sony_buku_v1` (arsip buku catatan penjualan & foto nota primer UMKM Mas Sony, diagregasi harian).
- **Definisi pendapatan (`FR-14` / `Q-04`)**: Nilai `omzet` dan `laba` adalah nilai sebagaimana dicatat Sony di buku/foto catatan, **biasanya setelah diskon** (berdasarkan konfirmasi langsung Sony pada 4 Desember 2026). Kata **"biasanya"** dipertahankan apa adanya sesuai penyampaian Sony; saat dipetakan ke tabel `historical_daily_revenue` di Prisma, kolom `revenue_definition` memakai enum `"setelah_diskon"` dengan catatan kualifikasi *"biasanya setelah diskon"* agar perbandingan antara seri historis dan pendapatan operasional bersih di dashboard tidak salah ditafsirkan.
- **Kebijakan privasi (Use Case Bagian L & Arahan Advisor)**: Tidak menyertakan data per-toko (`transaksi.csv`, `toko_id`, `nama_toko`, `daftar_toko`), tidak menyertakan referensi file foto (`nama_foto`), serta tidak menyertakan fitur *post-hoc leakage* (`jumlah_toko`).

---

## 1. Aturan Dasar Nilai `0` vs `NaN` (Perubahan v0 → v1)

Pemisahan tegas antara nilai **`0`** (benar-benar tidak ada transaksi/tutup) dan **`NaN`** (tidak diketahui/catatan hilang) merupakan aturan wajib dari sesi mentoring Advisor (Pak Ricky Indra Gunawan, 27 Nov 2026):

| Status Operasional (`status_omzet`) | Hari | Nilai v0 (`omzet_raw`) | Nilai v1 (`omzet`) | Penjelasan |
|---|---:|---|---|---|
| `tercatat` | 832 | > 0 | > 0 | Penjualan tercatat di buku/foto |
| `nol_tercatat` | 8 | `0.0` | `0.0` | Tercatat eksplisit nol (libur/tutup) |
| `libur_tanpa_angka` | 17 | `NaN` | **`0.0`** | Catatan menyebut libur resmi/hari raya tanpa nominal; pada **v1** ditetapkan `0.0` agar agregat mingguan/bulanan Blok 1 mencerminkan tutup operasional |
| `kosong_di_buku` | 60 | `NaN` | `NaN` | Tanggal ada namun isi kosong (tutup atau lupa catat belum terverifikasi) |
| `tidak_lengkap` | 14 | `NaN` | `NaN` | Sebagian nominal transaksi tidak tertulis; nilai parsial disimpan terpisah di `omzet_parsial` sebagai **batas bawah** |
| `foto_tidak_tersedia` | 35 | `NaN` | `NaN` | Foto catatan fisik tidak tersedia (tetap `NaN`, **bukan `0`**) |
| `tanpa_catatan` | 217 | `NaN` | `NaN` | Periode 20 Okt 2025 – 24 Mei 2026 tidak ada di arsip digitalisasi |

> **Ringkasan cakupan v1**:
> - **Omzet diketahui**: `857 / 1.183` hari (`832` positif + `25` nol).
> - **Laba diketahui**: `829 / 1.183` hari (`804` positif + `25` nol; terdapat `28` hari di Blok 3 berstatus `tidak_tertulis` di mana omzet ada namun laba tidak ditulis).

---

## 2. Struktur 3 Blok Periode (`blok`)

| Blok | Rentang Tanggal | Hari (Minggu) | Kelengkapan Omzet v1 | Fungsi dalam Analisis & Pemodelan |
|---|---|---:|---:|---|
| **`blok_1`** | `2023-07-31` – `2025-10-12` | 805 (115) | **98,76%** (`795/805`, hanya 10 `kosong_di_buku`) | **Tulang punggung EDA, training, validasi, & pengujian kronologis** |
| **`blok_2`** | `2025-10-13` – `2026-05-24` | 224 (32) | **0,00%** (`0/224`: 217 `tanpa_catatan` + 7 `foto_tidak_tersedia`) | **Dilarang diimputasi paksa untuk training** (gap terlalu panjang, >7 bulan) |
| **`blok_3`** | `2026-05-25` – `2026-10-25` | 154 (22) | **40,26%** (`62/154` omzet; `34/154` laba) | **Evaluasi diagnostik out-of-time parsial** & storytelling degradasi pencatatan |

---

## 3. Daftar File di `dataset/`

| File | Baris | Kolom Utama | Kegunaan |
|---|---:|---|---|
| `harian_v1.csv` | 1.183 | `tanggal, hari, blok, omzet, laba, omzet_raw, laba_raw, status_omzet, status_laba, is_libur, is_missing_non_libur, omzet_parsial, laba_parsial, sumber_omzet, sumber_laba, catatan` | EDA utama, audit, sensitivitas libur, dasbor |
| `omzet_harian_univariat_v1.csv` | 1.183 | `tanggal, omzet` | Input model time-series univariat omzet |
| `laba_harian_univariat_v1.csv` | 1.183 | `tanggal, laba` | Input model time-series univariat laba |
| `mingguan_v1.csv` | 169 | `minggu_mulai, blok, hari_kalender, hari_omzet_diketahui, hari_laba_diketahui, kelengkapan_omzet_pct, omzet, laba, omzet_teramati, laba_teramati` | Target & evaluasi agregat mingguan (Senin–Minggu) |
| `bulanan_v1.csv` | 40 | `bulan_mulai, blok, hari_kalender, hari_omzet_diketahui, hari_laba_diketahui, kelengkapan_omzet_pct, omzet, laba, omzet_teramati, laba_teramati` | Target & evaluasi agregat bulanan |
| `audit_summary_v1.json` | - | Metadata JSON | Bukti audit integritas v0 → v1 & catatan anomali |

---

## 4. Penjelasan Kolom Penting

### `harian_v1.csv`
- `tanggal`: Format `YYYY-MM-DD`, urut harian kontinu tanpa celah.
- `hari`: Nama hari Indonesia (`Senin` … `Minggu`).
- `blok`: `blok_1`, `blok_2`, atau `blok_3`.
- `omzet` / `laba`: Nilai bersih v1 (`17` hari `libur_tanpa_angka` = `0.0`; kekosongan non-libur = `NaN`).
- `omzet_raw` / `laba_raw`: Nilai asli v0 sebelum keputusan `libur_tanpa_angka -> 0.0` (memungkinkan uji sensitivitas `0` vs `NaN`).
- `is_libur`: `1` untuk `nol_tercatat` dan `libur_tanpa_angka`, `0` selainnya.
- `is_missing_non_libur`: `1` untuk `kosong_di_buku`, `tidak_lengkap`, `foto_tidak_tersedia`, `tanpa_catatan` (target kandidat imputasi pada Eksperimen 2 *hanya* di `blok_1` Train).
- `omzet_parsial` / `laba_parsial`: Jumlah sebagian pada status `tidak_lengkap` (14 hari di Sep–Okt 2026; `2026-09-09` & `2026-09-18` tetap `NaN` karena nominal tidak terbaca). **Jangan pernah diperlakukan sebagai total harian.**

### `mingguan_v1.csv` & `bulanan_v1.csv`
- `omzet` & `laba`: Total periode, **hanya terisi jika seluruh hari kalender diketahui** (`107 / 169` minggu, di mana `105` berada di `blok_1` dan `2` di `blok_3`; serta `18 / 40` bulan, seluruhnya di `blok_1`).
- `omzet_teramati` & `laba_teramati`: Penjumlahan dari hari yang diketahui saja (bernilai `NaN` bila `hari_omzet_diketahui == 0`). **Wajib membaca `kelengkapan_omzet_pct` sebelum membandingkan antarperiode.**

---

## 5. Catatan Audit Anomali v0

1. **Cross-check `transaksi.csv` (`2023-10-31`)**: Penjumlahan `omzet` harian di `harian.csv` sama persis dengan `transaksi.csv` pada seluruh 832 hari `tercatat` (`0` selisih). Namun pada `transaksi.csv`, baris terakhir (indeks `3248`, `2023-10-31`, `urutan=7`, `omzet=1251000`, `laba=NaN`) tidak berurutan tanggal (muncul di akhir file setelah `2026-10-25`). Pada `harian.csv`, `omzet` tercatat `17.387.000` (`sumber_omzet=penjumlahan` 7 baris) dan `laba` tercatat `1.259.500` (`sumber_laba=foto`, sama dengan jumlah 6 baris pertama).
2. **Penghapusan fitur leakage `jumlah_toko`**: Pada `harian.csv` v0 terdapat `840` entri `jumlah_toko` (min `0`, median `4`, rata-rata `3,83`, maks `10`). Kolom ini sengaja dibuang dari seluruh file `v1` karena baru diketahui setelah transaksi hari tersebut selesai.

---

## 6. Panduan Pemakaian untuk Tim Full-Stack (FS) & Next-Gen AI (AE)

1. **Dasbor Analitik Web (Tim FS, Minggu 3)**:
   - Gunakan `harian_v1.csv`, `mingguan_v1.csv`, dan `bulanan_v1.csv` sebagai seed/referensi analitik historis.
   - Jangan menampilkan baris dengan `omzet = NaN` sebagai angka `0` di grafik! Tampilkan sebagai *gap* atau beri penanda status `"Data Belum Lengkap / Tidak Tersedia"` (terutama pada periode Okt 2025 – Okt 2026).
   - Pada grafik mingguan/bulanan, bedakan jelas periode **lengkap** (`omzet` terisi) vs **parsial** (`omzet_teramati` dengan informasi `kelengkapan_omzet_pct`).
   - Pastikan **margin & laba bersih** hanya tampil di **Dasbor Admin (terautentikasi)**, bukan di katalog publik (Use Case & Project Plan).
2. **Integrasi Model Prediksi (Tim AE & FS, Minggu 3)**:
   - Target prediksi utama di aplikasi adalah **agregat total pendapatan mingguan dan bulanan** (bukan per varian produk dan bukan per toko).
   - Jangan meminta input `jumlah_toko` atau `toko_id` ke model forecasting.
   - Jika suatu periode historis tidak memenuhi cakupan minimum untuk model, sistem harus menampilkan *fallback* rata-rata historis beserta catatan keterbatasannya (sesuai rencana mitigasi risiko Project Plan).
