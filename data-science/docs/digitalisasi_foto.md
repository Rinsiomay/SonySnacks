# Asal data: dari foto buku catatan ke dataset

Dokumen ini menjelaskan bagaimana catatan penjualan Sony Snack di buku tulis diubah menjadi data
digital, dan bagaimana data itu menjadi dataset `v1` di folder `dataset/`. Isinya melengkapi tahap
*gathering*, *assessing*, dan *cleaning* pada alur data Data Science (lihat `README.md` bagian 2).
Tahap yang bisa dijalankan ulang dari repo (penilaian dan pembersihan pada `v1`) ada di
[`../notebooks/00_data_wrangling.ipynb`](../notebooks/00_data_wrangling.ipynb).

Catatan sebelum membaca:

- Repo ini hanya memuat dataset yang sudah bersih (`dataset/`, versi `v1`). Foto buku, file Excel,
  transkripsi, dan dataset `v0` memuat nama toko asli sehingga **disimpan lokal dan tidak masuk repo**
  (aturan di `AGENTS.md`). Karena itu dokumen ini menjelaskan proses dan hasilnya, bukan
  menyalin isi file-file tersebut.
- Toko sengaja tidak disebut dengan nama maupun kode. Semua angka di sini berupa jumlah atau total
  agregat.
- Arti kolom dan status data ada di [`../dataset/DATA_DICTIONARY.md`](../dataset/DATA_DICTIONARY.md).
  Dokumen ini hanya menceritakan asal-usulnya.

## 1. Sumber data

Sumbernya satu buku catatan penjualan harian milik Sony Snack, difoto halaman demi halaman.

| Hal | Keterangan |
|---|---|
| Foto | 68 file, diambil 4 November 2026. Foto ke-62 ternyata halaman yang sama dengan foto ke-63, sehingga ada 67 halaman berbeda. |
| Periode catatan | 31 Juli 2023 s.d. 25 Oktober 2026 (1.183 hari kalender) |
| Isi halaman | Per hari: daftar toko pembeli beserta nilai penjualan dan laba tiap toko, total harian, dan total mingguan beserta persentase laba |
| Cara membaca angka | Dalam ribuan rupiah (415 berarti Rp415.000). Angka dalam kurung adalah laba. |
| Perapihan foto | 3 Desember 2026: nama file diseragamkan, 4 foto diputar, 12 foto diluruskan. |

Buku ini adalah catatan operasional Sony sendiri, bukan sistem, sehingga isinya tidak selalu utuh.
Kekosongan yang ditemukan dijelaskan di bagian 6.

## 2. Alur singkat

| Tahap | Proses | Hasil |
|---|---|---|
| 1 | Memindahkan isi buku ke Google Sheets (campuran otomasi berbantuan AI dan pengetikan manual). Nama toko disesuaikan sedikit; entri tanpa angka diabaikan. | Sheet rekap harian dan rincian transaksi |
| 2 | Pemeriksaan sebagian data dengan sheet cek harian dan mingguan (total yang tertulis di buku dibandingkan dengan penjumlahan transaksi). Pada tahap ini masih banyak salah input dan selisih. | Excel awal |
| 3 | Verifikasi seluruh data terhadap foto | 620 temuan |
| 4 | Koreksi data berdasarkan temuan | Log koreksi per sel |
| 5 | Penyeragaman penulisan nama toko | 40 toko |
| 6 | Pembacaan ulang foto untuk kedua kalinya | Beberapa sel dikoreksi lagi |
| 7 | Pembentukan file utama dan dataset `v0` (tanpa imputasi, nama toko diganti kode) | `v0` |
| 8 | Audit, pemisahan nilai `0` dan kosong, penghapusan kolom identitas dan kolom bocoran, lalu pembuatan agregat mingguan dan bulanan (`scripts/prepare_dataset.py`) | `dataset/` versi `v1` (ada di repo ini) |

Tahap 1 sampai 7 dikerjakan di luar repo ini. Tahap 8 adalah bagian yang bisa diperiksa langsung di repo.

## 3. Verifikasi terhadap foto (tahap 3)

Seluruh foto ditranskripsi dengan bantuan AI, lalu transkripsi dibandingkan dengan Excel awal.
Setiap selisih dibaca ulang langsung dari foto sebelum diputuskan. Hasilnya 620 temuan:

| Kategori | Jumlah |
|---|---:|
| A. Salah input angka (keyakinan tinggi) | 48 |
| B. Angka yang perlu dikonfirmasi | 47 |
| C. Nama toko berbeda | 10 |
| D. Total di buku tidak cocok dengan penjumlahan | 67 |
| E. Nilai rekap yang tidak tertulis di buku | 47 |
| F. Kolom total harian di sheet rincian transaksi | 401 |

## 4. Koreksi data (tahap 4)

Prinsip yang dipakai:

1. Rincian transaksi menjadi acuan utama; total diturunkan dari rincian.
2. Bacaan yang meragukan diputuskan tim Data Science setelah melihat fotonya.
3. Laba yang memang tidak tertulis dibiarkan kosong, bukan diisi nol.
4. Koreksi diterapkan langsung ke file utama dan tiap perubahan sel dicatat di sheet log koreksi
   (nilai lama, nilai baru, dasar keputusan).

Ringkasan koreksi (3 Desember 2026):

| Langkah | Perubahan | Sel diubah |
|---|---|---:|
| A dan F | Diganti dengan nilai dari foto, termasuk nilai turunannya | 1.432 |
| C | 3 nama toko diperbaiki, 5 temuan dipertahankan | 6 |
| E | Rekap yang tidak tertulis diisi dari transaksi. Laba hanya diisi bila semua transaksi hari itu berlaba, selain itu dikosongkan | 256 |
| D (tahap pertama) | 47 temuan memakai jumlah transaksi | 1.547 |
| B | 45 temuan memakai bacaan foto; 2 temuan mempertahankan isi spreadsheet | 77 |
| D (lanjutan) | Sisa temuan memakai jumlah transaksi, kecuali satu yang memakai total harian | 650 |
| Perapihan | Beberapa total 2024–2025 dikoreksi; 37 hari tanpa data dikosongkan; label "Libur" dihapus pada 26 hari yang ternyata ada transaksi; daftar toko dan persentase dihitung ulang | 1.863 |
| Hari kosong | Hari yang kosong di buku dikosongkan, termasuk 76 hari yang sebelumnya terisi 0 | 543 |
| Pembacaan ulang | Lihat bagian 6 | 4 |
| Perapihan akhir | Catatan subtotal mingguan yang dobel dibuang, salinan total di sheet rincian dihapus | 102 |

Sumber total harian dan mingguan dicatat per baris (kolom `sumber_omzet` dan `sumber_laba` di dataset):

- `foto`: total di buku sama dengan penjumlahan transaksi, atau penjumlahan tidak mungkin lengkap
  sehingga yang dipakai tulisan buku.
- `penjumlahan`: total di buku berbeda atau tidak tertulis, sedangkan penjumlahan transaksi lengkap.
- Kosong: tidak ada data. Nol hanya dipakai bila buku memang menulis nol.

## 5. Penyeragaman nama toko (tahap 5)

Satu toko di buku sering ditulis dengan beberapa cara: awalan, gelar, sapaan, huruf besar-kecil,
ejaan, atau salah ketik. Sebanyak 100 penulisan nama pada 3.249 transaksi disatukan menjadi 40 toko.

- Penulisan yang berbeda disatukan bila jelas merujuk toko yang sama.
- Nama yang muncul bersamaan pada hari yang sama dipisahkan sebagai toko berbeda.
- Cabang yang nomornya tidak tertulis (48 baris) ditentukan per baris.
- Beberapa padanan paling lemah dicatat tersendiri di file pemetaan dan tidak dipakai sebagai dasar
  kesimpulan apa pun.

Pemetaan nama ke kode hanya ada di file lokal. Dataset di repo tidak memuat nama maupun kode toko;
penyeragaman ini hanya dipakai untuk analisis konsentrasi pembeli yang dilaporkan sebagai agregat
(lihat `README.md` bagian 4).

## 6. Pembacaan ulang kedua (tahap 6)

Sebanyak 67 foto dibaca ulang dengan bantuan AI tanpa melihat data yang sudah ada, lalu hasilnya
dibandingkan dengan 3.249 transaksi.

- Tidak ada baris yang hilang atau berlebih.
- 25 angka dan 11 nama berbeda. Sebagian besar selisih sudah terjelaskan atau sudah pernah
  diputuskan; 5 butir ditinjau ulang dan 4 sel diubah.
- Dua butir sengaja dipertahankan: nilai laba satu toko pada Desember 2024 (laba mingguan yang
  tertulis di buku berbeda Rp15.000 dari jumlah hariannya) dan satu nilai laba pada Juli 2026.

## 7. Dari file utama ke dataset

File utama berupa satu workbook Excel dengan tiga sheet: rekap harian (satu baris per tanggal),
rincian transaksi (satu baris per toko per hari), dan peta nama toko. Kolom total di sheet rekap
berupa rumus yang dihitung dari rincian.

- **`v0`**: dibangun dari workbook tanpa imputasi; nama toko diganti kode. File `v0` memuat
  rincian per toko, sehingga tidak dibagikan.
- **`v1`** (ada di repo): `scripts/prepare_dataset.py` membaca `harian.csv` dan `transaksi.csv` dari `v0`
  (folder lokal `Konteks/dataset/`, di luar repo). `transaksi.csv` hanya dipakai untuk audit silang;
  tidak ada data per toko yang ditulis ke keluaran. Skrip lalu memisahkan `0` dan kosong, memberi
  label blok, membuang kolom identitas dan kolom bocoran `jumlah_toko`, serta membangun agregat
  mingguan dan bulanan. Setiap langkah divalidasi dengan *assertion* dan ringkasannya disimpan di
  `dataset/audit_summary_v1.json`.

Aturan nilai `0` dan kosong ada di `DATA_DICTIONARY.md` bagian 1. Satu keputusan perlu dicatat di
sini: 17 hari yang di buku hanya bertuliskan keterangan libur tanpa angka diberi nilai `0` pada `v1`
(nilai asli tetap ada di kolom `omzet_raw`). Tidak semua hari itu libur nasional: dari 25 hari
bernilai nol (8 yang tercatat nol di buku ditambah 17 hari tersebut), 13 jatuh pada libur nasional,
cuti bersama, atau Idul Fitri menurut `dataset/referensi/kalender_libur.csv`. Sisanya, 12 hari,
adalah hari toko tutup menurut tulisan di buku (8 di antaranya pada akhir Februari sampai Maret
2025, sekitar Ramadan). Dampak keputusan ini terhadap model kecil (`README.md` bagian 5D).

## 8. Pemeriksaan ketepatan data

| Pemeriksaan | Hasil |
|---|---|
| Foto dibandingkan dengan Excel awal | 620 temuan, sudah diputuskan satu per satu |
| Pembacaan ulang foto kedua | Tidak ada baris hilang atau berlebih; 4 sel diubah |
| Total harian dibandingkan dengan penjumlahan transaksi (`v0`, 832 hari tercatat) | 0 selisih (`audit_summary_v1.json`) |
| Kalender `v1` | 1.183 hari berurutan, tanpa celah dan tanpa tanggal ganda |
| Pengujian otomatis (`tests/`) | Privasi kolom, jumlah baris, hari nol, dan hari kosong lolos |

Yang belum terverifikasi:

- Total dari temuan kategori E cocok karena dihitung dari transaksi, bukan karena sudah dicocokkan
  dengan tulisan di buku.
- Persentase laba mingguan di buku tidak dicocokkan.
- Rekap lain milik Sony sebagai pembanding independen belum ada. PRD meminta pencocokan ini bila
  pembanding tersedia, jadi perlu ditanyakan ke Sony.
- Angka tulisan tangan yang mudah tertukar: 7 dengan 9, 5 dengan 6, 4 dengan 9. Risiko salah baca
  tetap ada pada angka yang tidak pernah dicek silang.
- 6 temuan sengaja tidak diubah: 5 perbedaan nama toko dan satu selisih total mingguan (buku
  Rp53.004.000, jumlah harian Rp53.034.000, minggu 18 September 2023).

## 9. Batas mutu data

Bagian ini merangkum kekosongan data yang diwariskan ke dataset. Rinciannya ada di
`DATA_DICTIONARY.md`.

- Tidak ada foto untuk 13–19 Oktober 2025, 20 Juli–2 Agustus 2026, dan 17–30 Agustus 2026
  (35 hari, status `foto_tidak_tersedia`).
- Tidak ada baris catatan sama sekali dari 20 Oktober 2025 sampai 24 Mei 2026 (217 hari,
  status `tanpa_catatan`).
- 14 hari bernominal tidak lengkap (September–Oktober 2026). Nilai sebagiannya disimpan terpisah
  sebagai batas bawah, bukan total hari.
- Ada 28 hari di 2026 yang omzetnya tercatat tetapi labanya tidak ditulis (`status_laba` =
  `tidak_tertulis`). Pada 4 minggu (dua di Juni dan dua di Oktober 2026) tidak ada satu pun laba harian
  yang tercatat. Ini data hilang, bukan nol.
- Sejak 7 September 2026 sejumlah mitra besar tidak tercatat lagi di foto nota, sehingga data
  September–Oktober 2026 tidak boleh dibaca sebagai penurunan penjualan tanpa konfirmasi Sony.

## 10. Bila ada foto baru atau koreksi data

Dataset `v1` sudah dibekukan. Perubahan hanya atas keputusan tim Data Science dan **tidak menimpa**
versi yang sudah dibagikan.

Alat yang dipakai (skrip pemotongan dan perbesaran foto, pencocokan transkripsi, serta pencatatan
koreksi ke log) tidak ada di repo ini. Alat itu dan seluruh arsip lokal (foto, Excel, transkripsi,
log koreksi) dipegang Rizki Utama Fauzi. Langkahnya:

1. Beri nama foto baru secara berurutan dan putar bila perlu supaya tulisan terbaca tegak (halaman
   buku difoto lanskap).
2. Transkripsikan dengan bantuan AI, lalu cek jumlah entri per halaman terhadap total yang tertulis.
3. Bandingkan dengan file utama dan baca ulang setiap selisih langsung dari foto.
4. Putuskan koreksinya bersama tim Data Science dan catat di log koreksi.
5. Toko baru perlu nama baku dan kode; tanggal baru perlu baris di sheet cek.
6. Bangun dataset versi baru (misalnya `v2`) dan tulis perbedaannya dari versi sebelumnya di
   kamus datanya. Jangan menimpa `v1`.
7. Jalankan ulang eksperimen bila angkanya berubah, perbarui `README.md`, lalu kabari Full-Stack karena
   file serah terima di `hasil/handoff/` ikut berubah (lihat `hasil/handoff/HANDOFF_GUIDE_FS_AE.md`).

Tutup Excel sebelum menjalankan skrip apa pun yang menulis ke file tersebut.
