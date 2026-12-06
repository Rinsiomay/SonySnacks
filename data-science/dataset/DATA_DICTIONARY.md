# Kamus Data v1: Dataset Penjualan UMKM Sony Snack (Tim A26-CS134)

Versi ini (**v1**, bebas identitas toko dan siap dipakai untuk analisis dan pemodelan) dibangun oleh `scripts/prepare_dataset.py` dari dataset `v0` (`harian.csv` dan `transaksi.csv`, disimpan lokal dan tidak masuk repo). `v0` sendiri adalah hasil digitalisasi buku catatan penjualan UMKM **Distributor Makanan Ringan Mas Sony**; asal-usul dan pemeriksaannya dijelaskan di [`../docs/digitalisasi_foto.md`](../docs/digitalisasi_foto.md).

- **Periode kalender**: `2023-07-31` s.d. `2026-10-25` (**1.183 hari** berurutan tanpa celah/duplikat).
- **Satuan moneter**: Rupiah (IDR).
- **Sumber data**: `sony_buku_v1` (arsip buku catatan penjualan & foto nota primer UMKM Mas Sony, diagregasi harian).
- **Definisi pendapatan (`FR-14` / `Q-04`)**: Nilai `omzet` dan `laba` adalah nilai sebagaimana dicatat Sony di buku/foto catatan, **biasanya setelah diskon** (berdasarkan konfirmasi langsung Sony pada 4 Desember 2026). Kata **"biasanya"** dipertahankan apa adanya sesuai penyampaian Sony; saat dipetakan ke tabel `historical_daily_revenue` di Prisma, kolom `revenue_definition` memakai enum `"setelah_diskon"` dengan catatan kualifikasi *"biasanya setelah diskon"* agar perbandingan antara seri historis dan pendapatan operasional bersih di dasbor tidak salah ditafsirkan.
- **Kebijakan privasi** (aturan repo di `AGENTS.md` dan arahan Advisor): dataset tidak menyertakan data per toko (`transaksi.csv`, `toko_id`, `nama_toko`, `daftar_toko`) maupun nama file foto (`nama_foto`), dan tidak menyertakan fitur bocoran *post-hoc* `jumlah_toko`.

---

## 1. Aturan Dasar Nilai `0` vs `NaN` (Perubahan v0 → v1)

Nilai **`0`** (tidak ada transaksi atau toko tutup) dan **`NaN`** (tidak diketahui atau catatan hilang) wajib dipisahkan. Aturan ini hasil sesi mentoring Advisor (Ricky Indra Gunawan, 27 Nov 2026):

| Status Operasional (`status_omzet`) | Hari | Nilai v0 (`omzet_raw`) | Nilai v1 (`omzet`) | Penjelasan |
|---|---:|---|---|---|
| `tercatat` | 832 | > 0 | > 0 | Penjualan tercatat di buku/foto |
| `nol_tercatat` | 8 | `0.0` | `0.0` | Buku menulis nol atau hari itu tutup |
| `libur_tanpa_angka` | 17 | `NaN` | **`0.0`** | Buku hanya menulis keterangan libur tanpa nominal. Pada **v1** ditetapkan `0.0` agar agregat mingguan dan bulanan Blok 1 mencerminkan toko tutup. Ini asumsi, bukan angka dari buku |
| `kosong_di_buku` | 60 | `NaN` | `NaN` | Tanggal ada namun isi kosong (tutup atau lupa catat belum terverifikasi) |
| `tidak_lengkap` | 14 | `NaN` | `NaN` | Sebagian nominal transaksi tidak tertulis; nilai parsial disimpan terpisah di `omzet_parsial` sebagai **batas bawah** |
| `foto_tidak_tersedia` | 35 | `NaN` | `NaN` | Foto halaman buku tidak ada: 7 hari di Blok 2 (13–19 Okt 2025) dan 28 hari di Blok 3 (20 Jul–2 Agu dan 17–30 Agu 2026). Tetap `NaN`, **bukan `0`** |
| `tanpa_catatan` | 217 | `NaN` | `NaN` | Periode 20 Okt 2025 – 24 Mei 2026 tidak ada di arsip digitalisasi |

> **Catatan hari libur**: dari `25` hari bernilai nol (`nol_tercatat` + `libur_tanpa_angka`), `13` jatuh pada libur nasional, cuti bersama, atau Idul Fitri menurut `referensi/kalender_libur.csv`. `12` sisanya adalah hari toko tutup menurut tulisan di buku, sebagian besar sekitar Ramadan 2025. Jadi `is_libur` berarti "toko tutup menurut catatan", bukan selalu libur resmi.
>
> **28 hari Blok 3** berstatus `foto_tidak_tersedia`. Pada rekap awal hari-hari ini terisi `0` atau "libur" padahal seharusnya kosong, dan telah dikembalikan menjadi `NaN` (tugas `DS-01` di PRD §14).
>
> **Ringkasan cakupan v1**:
> - **Omzet diketahui**: `857 / 1.183` hari (`832` positif + `25` nol).
> - **Laba diketahui**: `829 / 1.183` hari (`804` positif + `25` nol; terdapat `28` hari di Blok 3 berstatus `tidak_tertulis` di mana omzet ada namun laba tidak ditulis).

---

## 2. Struktur 3 Blok Periode (`blok`)

| Blok | Rentang Tanggal | Hari (Minggu) | Kelengkapan Omzet v1 | Fungsi dalam Analisis & Pemodelan |
|---|---|---:|---:|---|
| **`blok_1`** | `2023-07-31` – `2025-10-12` | 805 (115) | **98,76%** (`795/805`, hanya 10 `kosong_di_buku`) | **Tulang punggung EDA, pelatihan, validasi, dan pengujian kronologis** |
| **`blok_2`** | `2025-10-13` – `2026-05-24` | 224 (32) | **0,00%** (`0/224`: 217 `tanpa_catatan` + 7 `foto_tidak_tersedia`) | **Tidak diimputasi dan tidak dipakai untuk pelatihan** (jeda terlalu panjang, lebih dari 7 bulan) |
| **`blok_3`** | `2026-05-25` – `2026-10-25` | 154 (22) | **40,26%** (`62/154` omzet; `34/154` laba) | **Diagnostik *out-of-time* parsial** dan bukti menurunnya kualitas pencatatan |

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
- `status_omzet` / `status_laba`: alasan nilai ada atau kosong. `status_laba` memakai nilai yang sama dengan tabel di bagian 1, ditambah `tidak_tertulis` (omzet ada tetapi laba tidak ditulis di buku; `28` hari di Blok 3).
- `is_libur`: `1` untuk `nol_tercatat` dan `libur_tanpa_angka` (toko tutup menurut catatan), `0` selainnya.
- `is_missing_non_libur`: `1` untuk `kosong_di_buku`, `tidak_lengkap`, `foto_tidak_tersedia`, `tanpa_catatan` (target kandidat imputasi pada Eksperimen 2 *hanya* di `blok_1` Train).
- `sumber_omzet` / `sumber_laba`: asal total harian. `foto` berarti total mengikuti tulisan di buku; `penjumlahan` berarti total dihitung dari penjumlahan transaksi karena total buku berbeda atau tidak tertulis; kosong berarti tidak ada nilai.
- `catatan`: keterangan singkat dari buku (nama hari libur, sumber, dan sebagainya). Tidak memuat identitas toko.
- `omzet_parsial` / `laba_parsial`: Jumlah sebagian pada status `tidak_lengkap` (14 hari di Sep–Okt 2026; `2026-09-09` dan `2026-09-18` tetap `NaN` karena nominal tidak terbaca). **Jangan diperlakukan sebagai total harian.**

### `mingguan_v1.csv` & `bulanan_v1.csv`
- `omzet` & `laba`: Total periode, **hanya terisi jika seluruh hari kalender diketahui** (`107 / 169` minggu, di mana `105` berada di `blok_1` dan `2` di `blok_3`; serta `18 / 40` bulan, seluruhnya di `blok_1`).
- `omzet_teramati` & `laba_teramati`: Penjumlahan dari hari yang diketahui saja (bernilai `NaN` bila `hari_omzet_diketahui == 0`). **Wajib membaca `kelengkapan_omzet_pct` sebelum membandingkan antarperiode.**

---

## 5. Catatan Audit Anomali v0

1. **Cross-check `transaksi.csv` (`2023-10-31`)**: Penjumlahan `omzet` harian di `harian.csv` sama persis dengan `transaksi.csv` pada seluruh 832 hari `tercatat` (`0` selisih). Namun pada `transaksi.csv`, baris terakhir (indeks `3248`, `2023-10-31`, `urutan=7`, `omzet=1251000`, `laba=NaN`) tidak berurutan tanggal (muncul di akhir file setelah `2026-10-25`). Pada `harian.csv`, `omzet` tercatat `17.387.000` (`sumber_omzet=penjumlahan` 7 baris) dan `laba` tercatat `1.259.500` (`sumber_laba=foto`, sama dengan jumlah 6 baris pertama).
2. **Penghapusan fitur leakage `jumlah_toko`**: Pada `harian.csv` v0 terdapat `840` entri `jumlah_toko` (min `0`, median `4`, rata-rata `3,83`, maks `10`). Kolom ini sengaja dibuang dari seluruh file `v1` karena baru diketahui setelah transaksi hari tersebut selesai.

---

## 6. Panduan Pemakaian untuk Tim Full-Stack (FS) & Next-Gen AI (AE)

1. **Dasbor analitik web (Full-Stack)**:
   - Seri historis untuk database memakai `hasil/handoff/historical_daily_revenue.csv`, yang sudah berbentuk tabel `historical_daily_revenue` (hari `NaN` tidak diekspor). Gunakan `harian_v1.csv`, `mingguan_v1.csv`, dan `bulanan_v1.csv` sebagai referensi cakupan dan agregat.
   - Jangan menampilkan `omzet = NaN` sebagai angka `0` di grafik. Tampilkan sebagai celah (*gap*) atau beri penanda "Data belum lengkap / tidak tersedia", terutama pada periode Okt 2025 – Okt 2026.
   - Pada grafik mingguan dan bulanan, bedakan periode **lengkap** (`omzet` terisi) dari periode **parsial** (`omzet_teramati`, dengan `kelengkapan_omzet_pct`).
   - Margin dan laba bersih hanya boleh tampil di dasbor admin (terautentikasi), bukan di katalog publik (lihat PRD).
2. **Integrasi model prediksi (Full-Stack dan Next-Gen AI)**:
   - Target perkiraan di aplikasi adalah **total pendapatan mingguan dan bulanan**, bukan per varian produk dan bukan per toko.
   - Jangan memberi `jumlah_toko` atau `toko_id` sebagai input model peramalan.
   - Syarat data minimum, status `insufficient_data`, dan *Perkiraan Awal* (keputusan `Q-05`) dijelaskan di `hasil/handoff/HANDOFF_GUIDE_FS_AE.md` bagian 3.

---

## 7. Membaca dataset

```python
import pandas as pd

harian = pd.read_csv("dataset/harian_v1.csv", parse_dates=["tanggal"], index_col="tanggal")
harian["omzet"].isna().sum()            # hari tanpa nilai (bukan nol)
harian.query("blok == 'blok_1'")["omzet"]  # seri utama untuk analisis dan pemodelan
```

Ingat bahwa nilai kosong berarti tidak diketahui. Jangan mengisinya dengan `0` sebelum menghitung rata-rata,
total, atau metrik.
