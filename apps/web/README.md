# Web Sony Snack

Jalankan perintah berikut dari root repo. Tim memakai Node.js 24.

```sh
cd apps/web
npm ci
npm run dev
```

Buka [localhost:3000](http://localhost:3000) untuk melihat landing Sony Snack. Katalog publik membaca data dari API. Gunakan mode review FS-02 di bawah untuk melihat katalog contoh tanpa backend.

```sh
npm run lint
npm run build
```

## Logo web

Logo Huruf Kenyal memakai [wordmark oranye](public/brand/sony-snack.svg) di header katalog dan [versi krem](public/brand/sony-snack-krem.svg) di sidebar dashboard desktop serta header dashboard HP. Favicon memakai huruf S dalam [format ICO](src/app/favicon.ico) dan [SVG](src/app/icon.svg).

## Review lokal FS-02 · Katalog publik

Jalankan dari `apps/web` di PowerShell.

```powershell
$env:SONY_SNACK_CATALOG_DEMO = '1'
npm run dev -- --hostname 127.0.0.1
```

Mode ini memakai enam produk contoh saat `SONY_SNACK_API_ORIGIN` kosong. Pilih produk dari katalog untuk membuka dialog. Salin URL `/produk/[id]` dan buka di tab baru untuk melihat detail langsung. Coba ID yang tidak ditemukan untuk memeriksa tautan kembali ke katalog.

Di HP, coba tautan **Lihat katalog** dari hero dan **Katalog** dari header, lalu pastikan judul katalog terlihat penuh. Coba juga masuk ke detail dengan Tab dan Enter, lalu tekan Escape untuk kembali ke kartu produk. Jika pengaturan Kurangi Gerakan aktif atau WebGL gagal, landing menampilkan satu frame basreng dari model 3D dengan akses langsung ke katalog. Tampilan statis melewati pemuatan tekstur 3D dan pemutaran lagu.

Untuk menguji lagu asli dalam demo lokal, simpan file dari arsip di `public/landing/audio/lagu-pecah.m4a` dan set `SONY_SNACK_LANDING_AUDIO_SRC` ke `/landing/audio/lagu-pecah.m4a` sebelum menjalankan server. Ketuk **Aktifkan suara** sekali, lalu scroll hingga basreng pecah. Lagu mulai dari reff di detik ke-77 dengan volume yang naik bertahap. Di bagian penutup, volume turun mengikuti animasi basreng menyatu dan lagu dijeda setelah volumenya nol. Kalau browser menahan suara saat langsung scroll, ketuk tombol yang sama untuk memulai reff. File audio demo diabaikan Git. Untuk rilis publik, set sumber audio setelah izin penggunaan dan file rilis dikonfirmasi.

Untuk menguji API, isi `SONY_SNACK_API_ORIGIN` dengan origin Express, misalnya `http://127.0.0.1:3001`, sebelum menjalankan mode pengembangan atau membuat build. Konfigurasi web meneruskan permintaan foto produk ke Express. Katalog membaca produk aktif, termasuk stok nol. WhatsApp dan Maps baru bisa dibuka setelah `GET /public/business-profile` menyediakan kontak resmi.

Screenshot build produksi mencakup [landing desktop](docs/fs-02/landing-1440.png), [katalog di HP](docs/fs-02/katalog-390.png), dan [tampilan dengan Kurangi Gerakan](docs/fs-02/kurangi-gerakan-390.png).

## Demo FS-03

1. Buka `/dashboard` di jendela privat. Halaman akan mengarahkan ke `/login`.
2. Tekan **Masuk** dengan isian kosong untuk melihat pesan validasi. Isi **Username** dan **Kata sandi** dengan nilai contoh apa pun, lalu tekan **Masuk**. Dashboard akan terbuka dan tetap terbuka setelah dimuat ulang.
3. Pada desktop, buka menu **Admin gudang** di sidebar. Pada HP, buka **Menu** di navigasi bawah. Tekan **Keluar**. Membuka `/dashboard` kembali akan mengarahkan ke `/login`.

Sesi demo dipusatkan di `src/lib/session.ts`. Identitas admin memakai `id` (UUID), `username`, `name`, dan `role` (`admin`) sesuai kontrak auth v1. Form masuk dan keluar berjalan lewat aksi server Next.js di frontend. Pengujian integrasi dari layar sampai API menunggu endpoint auth FS-03 bagian API.

Dashboard membaca ringkasan dan aktivitas dari `getDashboardOverview()` di `src/lib/dashboard.ts`. Data mock mengikuti kontrak `GET /dashboard/overview`. Periode mengikuti default kontrak, dari awal bulan sampai hari ini di zona `Asia/Jakarta`. Jumlah jenis produk memakai inventori demo yang sama dengan Produk & Stok. Pintasan **Catat penjualan** dan **Barang masuk** membuka wizard masing-masing. **Aktivitas terbaru** memuat paling banyak lima penjualan atau penerimaan, diurutkan berdasarkan waktu pencatatan. **Lihat riwayat transaksi** membuka layar FS-07. Kartu **Tren Penjualan** memakai sumber Analitik H-02. Tautan **Lihat Analitik** di kartu tersebut membawa tanggal dan pengelompokan mingguan yang sama.

Screenshot build produksi: login [1280 px](docs/fs-03/login-1280.png) dan [390 px](docs/fs-03/login-390.png), dashboard [1280 px](docs/fs-03/dashboard-1280.png) dan [390 px](docs/fs-03/dashboard-390.png).

## Demo FS-06 · Catat Penjualan

Masuk dengan sesi demo dan pilih **Catat penjualan** di Dashboard. **Kembali** pada langkah awal membatalkan wizard. Tautan **Dashboard** juga tersedia di konfirmasi, dan **Lihat transaksi** membuka detail penjualan yang baru disimpan.

Untuk mengulang contoh TRX-025 dari kontrak §6, gunakan proses demo bersih. Jalankan dari `apps/web` di PowerShell.

```powershell
npm run build
$env:SONY_SNACK_SALES_QA = 'trx025'
npm run start
```

1. Pilih **Toko A** dan tanggal **30 Juni 2026**. Masukkan **Basreng** 5 bal dalam mode otomatis dengan diskon item **Rp5.000**, lalu **Kerupuk** 3 bal dengan opsi **Pakai harga normal**.
2. Di **Periksa & simpan**, pilih persen. Coba **110%** untuk melihat kesalahan di editor, lalu ganti dengan **10%**. Cocokkan penjualan bersih **Rp85.500**, modal **Rp76.000**, dan laba **Rp9.500**.
3. Simpan. Konfirmasi menampilkan **TRX-025**, stok Basreng **12 → 7** dan Kerupuk **8 → 5**. Buka **Lihat transaksi**. Cocokkan nomor tersebut di Riwayat, Rekap untuk 30 Juni 2026, dan Riwayat transaksi kedua produk. Aktivitas Dashboard mengurutkan berdasarkan waktu pencatatan.
4. Untuk mencoba pembeli langsung, pilih **Tanpa mitra**, kosongkan nama, lalu gunakan harga manual Rp0 pada produk yang masih tersedia. Langkah Periksa menampilkan peringatan jual rugi dan penjualan nol. Untuk menguji stok, di dua jendela privat tinjau penjualan semua stok produk yang sama. Simpan dari satu jendela, lalu simpan dari jendela kedua dan periksa batas stok pada item.

Mode fixture mengganti saldo dan harga contoh Basreng serta Kerupuk, lalu menyediakan nomor TRX-025 untuk penjualan pertama. Penjualan, stok, mutasi, dan hasil percobaan ulang tersimpan selama satu proses demo berjalan. Hentikan server dan jalankan `Remove-Item Env:SONY_SNACK_SALES_QA` untuk kembali ke data demo biasa. Analitik membaca penjualan dari catatan yang sama pada hari operasional dengan cakupan terverifikasi sesuai H-02.

Uji modul dengan `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test tests/*.test.mjs`. Uji FS-06 mencakup laba **20 bal × Rp15.000**, pembagian diskon, dua sesi yang berebut stok, dan pengiriman ulang setelah respons hilang serta token awal kedaluwarsa.

Screenshot Chrome build produksi di [folder bukti FS-06](docs/fs-06-catat-penjualan/). Alur utama tersedia di [1280 px](docs/fs-06-catat-penjualan/periksa-1280.png) dan [390 px](docs/fs-06-catat-penjualan/periksa-390.png).

## Demo FS-04

1. Masuk dengan sesi demo, lalu pilih **Produk & Stok** di sidebar desktop atau **Stok** di navigasi HP.
2. Cari `pisang` atau pilih kategori **Keripik** untuk menyaring daftar. Gunakan kata kunci `keripik mangga` untuk melihat hasil kosong. **Hapus pencarian** mengosongkan kata kunci dan mempertahankan kategori.
3. Gunakan `/dashboard/produk?page_size=2` untuk memeriksa paginasi dengan produk demo. Coba **Sebelumnya**, **Berikutnya**, dan tombol nomor di desktop. Buka **Ke halaman** di desktop atau gunakan tombol halaman aktif di HP, lalu masukkan **2** dan pilih **Buka**. Angka di luar rentang memunculkan pesan pada kolom nomor halaman.
4. Buka Detail **Keripik Pisang**. Penjualan `TRX-024` tampil sebagai satu baris `−4 pak` setelah koreksi jumlah dari 5 menjadi 4. Buka **Kacang Bawang** untuk melihat stok nol dan riwayat kosong. Tautan **Produk & Stok** di Detail mengembalikan pencarian, kategori, dan halaman sebelumnya.

`src/lib/products.ts` menyediakan mock daftar produk dan opsi, Detail Produk, dan mutasi stok. Detail Produk membaca riwayat lewat `src/lib/transactions.ts`. Daftar dan Detail menampilkan foto produk bila tersedia. Tombol **Tambah produk** dan **Barang masuk** membuka wizard masing-masing. **Detail transaksi** membuka transaksi lengkap di Riwayat. Akses ke mutasi stok menunggu keputusan Q-06.

Daftar memuat 20 produk per halaman secara bawaan. Paginasi muncul bila jumlah hasil pencarian dan filter melebihi ukuran halaman. Jika ruang desktop terbatas, daftar nomor menampilkan halaman pertama, terakhir, dan nomor di sekitar halaman aktif. Nomor yang dilewati ditandai dengan elipsis dan tetap bisa dibuka lewat **Ke halaman**. Pencarian atau filter baru kembali ke halaman pertama.

| Keadaan build produksi | Desktop | HP |
| --- | --- | --- |
| Daftar terisi | [1280 px](docs/fs-04/daftar-terisi-1280.png) | [390 px](docs/fs-04/daftar-terisi-390.png) |
| Hasil kosong | [1280 px](docs/fs-04/hasil-kosong-1280.png) | [390 px](docs/fs-04/hasil-kosong-390.png) |
| Daftar berpaginasi | [1280 px](docs/fs-04/daftar-berpaginasi-1280.png) | [390 px](docs/fs-04/daftar-berpaginasi-390.png) |
| Formulir lompat halaman | [1280 px](docs/fs-04/lompat-halaman-1280.png) | [390 px](docs/fs-04/lompat-halaman-390.png) |
| Detail terisi | [1280 px](docs/fs-04/detail-terisi-1280.png) | [390 px](docs/fs-04/detail-terisi-390.png) |
| Riwayat kosong | [1280 px](docs/fs-04/riwayat-kosong-1280.png) | [390 px](docs/fs-04/riwayat-kosong-390.png) |

[Contoh 14 nomor halaman pada 1280 px](docs/fs-04/paginasi-14-halaman-1280.png) diambil dari build dengan fixture uji tambahan.

### Wizard Tambah Produk

Jalankan `npm run build` dan `npm run start` dari `apps/web` untuk mencoba alur ini di build produksi. Demo berjalan tanpa backend.

1. Masuk dengan sesi demo. Dari **Produk & Stok**, pilih **Tambah produk**. Tautan **Kembali** pada langkah pertama memulihkan pencarian, kategori, dan halaman daftar sebelumnya.
2. Isi nama dan kategori. Deskripsi dan foto boleh dikosongkan. Foto bisa berupa JPEG, PNG, atau WebP hingga 5 MiB.
3. Di **Stok dan modal**, pilih satuan, isi stok awal dan harga beli per satuan. Stok awal boleh 0 dan harga jual normal opsional. Coba `2,5` pada stok awal untuk melihat validasi bilangan bulat.
4. Di **Periksa & simpan**, gunakan **Ubah** untuk kembali ke bagian yang ingin diperbaiki. **Simpan produk** menolak nama duplikat, termasuk jika kapital atau spasi di tepinya berbeda.
5. Pilih **Lihat produk** pada layar berhasil. Stok awal positif menambah satu baris barang masuk berlabel **Stok awal** di riwayat Detail Produk. Stok awal 0 menghasilkan riwayat kosong. Kembali ke **Produk & Stok**, cari nama baru, lalu muat ulang untuk memeriksa hasilnya.

Produk baru dan foto yang sudah tersimpan memakai inventori akun demo di memori proses Next.js melalui `src/lib/products.ts`. Data bertahan setelah refresh dan login ulang. Restart server mengembalikan data contoh. Unggahan foto yang belum disimpan tetap mengikuti sesi yang mengunggahnya.

| Keadaan build produksi | Desktop | HP |
| --- | --- | --- |
| Informasi produk | [1280 px](docs/fs-04-tambah-produk/informasi-1280.png) | [390 px](docs/fs-04-tambah-produk/informasi-390.png) |
| Stok dan modal | [1280 px](docs/fs-04-tambah-produk/stok-1280.png) | [390 px](docs/fs-04-tambah-produk/stok-390.png) |
| Validasi stok dan harga | [1280 px](docs/fs-04-tambah-produk/stok-invalid-1280.png) | [390 px](docs/fs-04-tambah-produk/stok-invalid-390.png) |
| Periksa & simpan | [1280 px](docs/fs-04-tambah-produk/periksa-1280.png) | [390 px](docs/fs-04-tambah-produk/periksa-390.png) |
| Produk berhasil disimpan | [1280 px](docs/fs-04-tambah-produk/berhasil-1280.png) | [390 px](docs/fs-04-tambah-produk/berhasil-390.png) |
| Detail produk baru | [1280 px](docs/fs-04-tambah-produk/detail-1280.png) | [390 px](docs/fs-04-tambah-produk/detail-390.png) |
| Produk baru di daftar | [1280 px](docs/fs-04-tambah-produk/daftar-1280.png) | [390 px](docs/fs-04-tambah-produk/daftar-390.png) |

### Wizard Edit Produk

Jalankan `npm run build` dan `npm run start` dari `apps/web`, lalu masuk dengan akun demo.

1. Di **Produk & Stok**, isi pencarian dan filter kategori. Buka **Edit** dari daftar, lalu coba **Batal** untuk memeriksa bahwa filter dan halaman dipulihkan. Buka **Detail Produk** dan pilih **Edit produk**. **Batal** dari sini kembali ke detail.
2. Ubah nama, kategori, deskripsi, atau harga dalam satu formulir. SKU, satuan, dan stok hanya ditampilkan. Coba harga beli negatif atau nama yang sudah dipakai. Harga beli `0` valid dan mengosongkan harga jual normal akan menghapus nilai sebelumnya.
3. Coba unggah, ganti, atau hapus foto opsional. Foto lama dipertahankan jika unggahan pengganti ditolak. **Simpan perubahan** membuka **Detail Produk** dengan pemberitahuan. Setelah muat ulang, perubahan tetap tampil dan harga pada transaksi lama tetap sama.
4. Untuk menguji kategori yang hilang, buat kategori baru tanpa produk melalui **Kelola pilihan produk**. Pilih kategori itu di formulir Edit. Hapus kategorinya dari sesi lain, lalu simpan formulir pertama. Formulir meminta kategori lain dan mempertahankan isian, sementara data produk tetap sama sampai simpan berhasil.

Perubahan dan foto yang tersimpan memakai inventori akun demo di `src/lib/products.ts`. Data bertahan setelah muat ulang dan login ulang selama proses Next.js yang sama. Unggahan sementara mengikuti sesi. `PATCH /products/{id}` dan `POST /products/photo-uploads` sudah tercantum dalam kontrak §3 dan belum ada di Express.

| Keadaan build produksi | Desktop | HP |
| --- | --- | --- |
| Formulir dengan slot foto opsional | [1280 px](docs/fs-04-edit-produk/formulir-1280.png) | [390 px](docs/fs-04-edit-produk/formulir-390.png) |
| Validasi harga beli | [1280 px](docs/fs-04-edit-produk/validasi-1280.png) | [390 px](docs/fs-04-edit-produk/validasi-390.png) |
| Gagal memastikan penyimpanan | [1280 px](docs/fs-04-edit-produk/gagal-simpan-1280.png) | [390 px](docs/fs-04-edit-produk/gagal-simpan-390.png) |
| Detail setelah simpan | [1280 px](docs/fs-04-edit-produk/detail-1280.png) | [390 px](docs/fs-04-edit-produk/detail-390.png) |

### Wizard Barang Masuk

Jalankan `npm run build` dan `npm run start` dari `apps/web`.

1. Buka `/dashboard/produk/barang-masuk` di jendela privat, lalu masuk melalui layar Login. Dari Dashboard atau daftar **Produk & Stok**, pilih **Barang masuk**. Keduanya membuka **Pilih produk**. Dari Detail Produk, tombol yang sama membuka **Jumlah & tanggal** dengan produk sudah terpilih. Gunakan **Kembali** pada langkah pertama untuk kembali ke asal. Pencarian, kategori, dan halaman daftar ikut dipulihkan.
2. Masukkan jumlah `2,5` untuk melihat validasi, lalu ganti dengan bilangan bulat positif. Tanggal penerimaan memakai zona WIB dan maksimal hari ini. Catatan opsional.
3. Periksa jumlah, tanggal, dan perkiraan stok. Gunakan **Ubah** untuk kembali ke produk atau penerimaan. Simpan dan cek nomor transaksi, stok sebelumnya, dan stok terbaru. **Lihat produk** membuka detail dengan stok terkini dan penerimaan berlabel **Pabrik** di riwayatnya.
4. Kembali ke Dashboard. Cocokkan nomor transaksi dan jumlah di **Aktivitas terbaru**. Data bertahan setelah refresh dan login ulang pada proses Next.js yang sama. Bila belum ada produk aktif, wizard menawarkan **Tambah produk**.

Penerimaan, stok, dan mutasi dicatat bersama di inventori akun demo dalam `src/lib/products.ts`. Pengiriman ulang permintaan yang sama memakai kunci idempotensi dan menghasilkan satu transaksi. Nomor `BM-…` adalah konvensi tampilan mock dan memakai penghitung bersama stok awal. `POST /stock-in` sudah didefinisikan dalam kontrak §5 dan belum ada di Express.

| Keadaan build produksi | Desktop | HP |
| --- | --- | --- |
| Pilih produk | [1280 px](docs/fs-04-barang-masuk/pilih-1280.png) | [390 px](docs/fs-04-barang-masuk/pilih-390.png) |
| Jumlah & tanggal dari Detail | [1280 px](docs/fs-04-barang-masuk/dari-detail-1280.png) | [390 px](docs/fs-04-barang-masuk/dari-detail-390.png) |
| Jumlah tidak valid | [1280 px](docs/fs-04-barang-masuk/validasi-1280.png) | [390 px](docs/fs-04-barang-masuk/validasi-390.png) |
| Periksa & simpan | [1280 px](docs/fs-04-barang-masuk/periksa-1280.png) | [390 px](docs/fs-04-barang-masuk/periksa-390.png) |
| Berhasil | [1280 px](docs/fs-04-barang-masuk/berhasil-1280.png) | [390 px](docs/fs-04-barang-masuk/berhasil-390.png) |
| Detail dengan riwayat penerimaan | [1280 px](docs/fs-04-barang-masuk/riwayat-1280.png) | [390 px](docs/fs-04-barang-masuk/riwayat-390.png) |
| Dashboard dengan aktivitas penerimaan | [1280 px](docs/fs-04-barang-masuk/dashboard-1280.png) | [390 px](docs/fs-04-barang-masuk/dashboard-390.png) |
| Tanpa produk aktif (fixture uji) | [1280 px](docs/fs-04-barang-masuk/kosong-1280.png) | [390 px](docs/fs-04-barang-masuk/kosong-390.png) |

## Demo FS-07 · Riwayat & Detail Transaksi

1. Buka `/dashboard/riwayat` dari jendela privat untuk mengecek penjaga sesi. Setelah masuk, buka **Riwayat Transaksi** di sidebar desktop, **Riwayat** di navigasi HP, atau **Lihat riwayat transaksi** dari Dashboard.
2. Buka rentang **28–30 Juni 2026** dan pilih **Penjualan**. Kedua tanggal batas ikut tampil. Filter **Basreng** atau **Kerupuk**. `TRX-025` muncul sekali dan detailnya tetap memuat kedua item. Cocokkan penjualan bersih **Rp85.500**, modal **Rp76.000**, dan laba **Rp9.500**. `TRX-024` menampilkan revisi terkini dengan **4 pak** dan nilai **Rp66.000**.
3. Masukkan `tOkO a` di **Cari nama mitra** untuk memeriksa kecocokan snapshot. Masukkan `Pembeli langsung` untuk melihat **0 hasil**, lalu pilih **Reset filter**. Untuk menguji paginasi, buka `/dashboard/riwayat?page_size=2`, pindah halaman, buka detail, dan gunakan tautan kembali. Halaman dan filter dipulihkan.
4. Dari Detail Produk **Basreng**, catat **Barang masuk** sebanyak **20 bal** dengan tanggal **30 Juni 2026**. Pada inventori awal, stok berubah dari **51 ke 71 bal**. Dari Detail Produk **Keripik Pisang**, catat penyesuaian dari **48 ke 45 pak** dengan alasan **Selisih hitung fisik**. Cocokkan nomor, jumlah, dan saldo di hasil wizard, Detail Produk, dan Riwayat. Buka lagi setelah masuk dari sesi lain pada proses demo yang sama.

`src/lib/transactions.ts` menyediakan daftar dan detail sesuai kontrak §7. Produk memakai pembaca yang sama dengan filter `product_id`. Penjualan wizard masuk ke catatan inventori demo bersama fixture, barang masuk, stok awal, dan penyesuaian. **Koreksi transaksi** membuka wizard pada penjualan dan barang masuk. Pemilih foto opsional di Detail Barang Masuk hanya menyimpan pilihan file di kontrol browser selama detail terbuka.

Verifikasi dari `apps/web` dengan `npm run lint`, `npm run build`, dan `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test tests/*.test.mjs`. Jalankan `npm run start` untuk mencoba alur di build produksi.

| Keadaan build produksi | Desktop | HP |
| --- | --- | --- |
| Daftar terisi | [1280 px](docs/fs-07-riwayat-detail/daftar-1280.png) | [390 px](docs/fs-07-riwayat-detail/daftar-390.png) |
| Filter tanpa hasil | [1280 px](docs/fs-07-riwayat-detail/filter-kosong-1280.png) | [390 px](docs/fs-07-riwayat-detail/filter-kosong-390.png) |
| Penjualan berdiskon | [1280 px](docs/fs-07-riwayat-detail/penjualan-1280.png) | [390 px](docs/fs-07-riwayat-detail/penjualan-390.png) |
| Barang masuk dari wizard | [1280 px](docs/fs-07-riwayat-detail/barang-masuk-1280.png) | [390 px](docs/fs-07-riwayat-detail/barang-masuk-390.png) |
| Penyesuaian stok turun dari wizard | [1280 px](docs/fs-07-riwayat-detail/penyesuaian-1280.png) | [390 px](docs/fs-07-riwayat-detail/penyesuaian-390.png) |

## Demo FS-07 · Koreksi Transaksi

1. Dari Riwayat, buka `TRX-025`, tekan **Koreksi transaksi**, lalu ubah Basreng dari **5** menjadi **4 bal**. Pada **Periksa perubahan**, cocokkan penjualan bersih **Rp85.500 → Rp72.900**, modal **Rp76.000 → Rp65.000**, dan laba **Rp9.500 → Rp7.900**. Setelah **Simpan koreksi**, tekan **Lihat transaksi**. Nomor tetap `TRX-025` dan riwayat di Detail Produk Basreng menampilkan **−4 bal**. Pada inventori awal stok Basreng berubah **51 → 52 bal**.
2. Buka `BM-018` dan ubah penerimaan Keripik Pisang dari **20** menjadi **18 pak**. Jika stok masih **48 pak**, setelah koreksi stok menjadi **46 pak**. Untuk menguji penolakan, biarkan langkah **Periksa dampak** terbuka. Pada tab lain, sesuaikan stok Keripik Pisang menjadi **1 pak** dari Detail Produk, lalu coba simpan koreksi. `BM-018` masih menampilkan penerimaan **20 pak**.
3. Buka `TRX-026` dari daftar tanpa filter mitra dan ubah Basreng **5 → 4 bal**. Periksa perubahan untuk membuka potongan item. Masukkan **50.000**, lalu periksa lagi untuk membuka potongan transaksi. Masukkan **0** dan periksa kembali. Penjualan bersih menjadi **Rp36.000**.
4. Coba jumlah **0** dan jumlah tanpa perubahan. Keduanya ditolak. Buka transaksi yang sama di dua tab dan siapkan dua draf, lalu simpan tab kedua. Tab pertama menunjukkan revisi terbaru dan mempertahankan jumlah yang sedang diedit. **Batal** mengembalikan detail beserta filter dan halaman asal.

Pratinjau demo berlaku **10 menit**. `src/lib/transaction-corrections.ts` menerapkan kontrak §8 sebagai mock di server Next.js. Revisi, stok, dan ledger tersedia pada proses demo yang sama. Restart server mengembalikan data contoh. Uji modul memeriksa mutasi awal, mutasi selisih, percobaan ulang simpan, dan data yang tetap saat koreksi ditolak.

| Bukti build produksi | Desktop 1280 px | HP 390 px |
| --- | --- | --- |
| Penjualan | [Ubah](docs/fs-07-koreksi-transaksi/penjualan-ubah-1280.png), [Periksa](docs/fs-07-koreksi-transaksi/penjualan-periksa-1280.png), [Selesai](docs/fs-07-koreksi-transaksi/penjualan-selesai-1280.png) | [Ubah](docs/fs-07-koreksi-transaksi/penjualan-ubah-390.png), [Periksa](docs/fs-07-koreksi-transaksi/penjualan-periksa-390.png), [Selesai](docs/fs-07-koreksi-transaksi/penjualan-selesai-390.png) |
| Barang masuk | [Ubah](docs/fs-07-koreksi-transaksi/barang-masuk-ubah-1280.png), [Periksa](docs/fs-07-koreksi-transaksi/barang-masuk-periksa-1280.png), [Selesai](docs/fs-07-koreksi-transaksi/barang-masuk-selesai-1280.png) | [Ubah](docs/fs-07-koreksi-transaksi/barang-masuk-ubah-390.png), [Periksa](docs/fs-07-koreksi-transaksi/barang-masuk-periksa-390.png), [Selesai](docs/fs-07-koreksi-transaksi/barang-masuk-selesai-390.png) |
| Potongan nominal | [Item](docs/fs-07-koreksi-transaksi/potongan-item-1280.png), [Transaksi](docs/fs-07-koreksi-transaksi/potongan-transaksi-1280.png) | [Item](docs/fs-07-koreksi-transaksi/potongan-item-390.png), [Transaksi](docs/fs-07-koreksi-transaksi/potongan-transaksi-390.png) |
| Validasi dan pemulihan | [Jumlah](docs/fs-07-koreksi-transaksi/jumlah-tidak-valid-1280.png), [Stok](docs/fs-07-koreksi-transaksi/stok-tidak-cukup-1280.png), [Periksa ulang](docs/fs-07-koreksi-transaksi/periksa-ulang-1280.png), [Revisi](docs/fs-07-koreksi-transaksi/revisi-berubah-1280.png) | [Jumlah](docs/fs-07-koreksi-transaksi/jumlah-tidak-valid-390.png), [Stok](docs/fs-07-koreksi-transaksi/stok-tidak-cukup-390.png), [Periksa ulang](docs/fs-07-koreksi-transaksi/periksa-ulang-390.png), [Revisi](docs/fs-07-koreksi-transaksi/revisi-berubah-390.png) |

## Demo FS-07 · Rekap & Cetak

1. Jalankan `npm run build` dan `npm run start` dari `apps/web`, lalu masuk dengan sesi demo. Buka **Rekap Penjualan** dari sidebar desktop atau **Menu** di HP. Periode awal berjalan dari tanggal 1 bulan ini hingga hari ini di zona `Asia/Jakarta`.
2. Pilih **29–30 Juni 2026**. Sebelum koreksi, rekap memuat **1 transaksi**, penjualan **Rp85.500**, modal **Rp76.000**, dan laba **Rp9.500**. Rincian **Basreng** (Rp58.500) dan **Kerupuk** (Rp27.000) berjumlah Rp85.500.
3. Pilih **26 Juni 2026** pada kedua kolom tanggal. Penerimaan `BM-018` berada di luar perhitungan penjualan. Periksa **0 transaksi**, tiga nilai **Rp0**, dan rincian kosong. **Cetak rekap** tetap tersedia. Kosongkan salah satu tanggal atau isi tanggal akhir sebelum tanggal awal untuk menguji validasi dan status kedua tombol aksi.
4. Pilih **30 Juni 2026** pada kedua kolom dan tekan **Lihat transaksi**. Riwayat menerima `from=2026-06-30&to=2026-06-30&type=penjualan`. Pada `TRX-025`, ubah Basreng dari **5** menjadi **4 bal**, simpan, lalu buka Detail Transaksi. Buka lagi rekap untuk tanggal yang sama. Hasilnya **1 transaksi**, penjualan **Rp72.900**, modal **Rp65.000**, dan laba **Rp7.900**. Rincian berjumlah **Rp45.900 + Rp27.000 = Rp72.900**.
5. Buka **Cetak rekap** dan pilih **Cetak** untuk menyimpan sebagai PDF. Periksa nama **Sony Snack**, periode, tanggal cetak WIB, ringkasan, rincian produk, dan nomor halaman. **Kembali** memulihkan periode yang dipilih. Pada laporan panjang, kepala tabel berulang dan toolbar disembunyikan saat cetak.

Mock `src/lib/reports.ts` membentuk jawaban kontrak §9 dari catatan penjualan yang sama dengan Riwayat dan Detail, termasuk revisi terbaru. Pratinjau mempertahankan hasil rekap dan tanggal cetak saat dibuka. Untuk mengulang angka awal setelah menyimpan koreksi, mulai ulang proses server demo.

| Bukti build produksi | Desktop 1280 px | HP 390 px |
| --- | --- | --- |
| Rentang terisi | [Rekap](docs/fs-07-rekap-cetak/rekap-terisi-1280.png) | [Rekap](docs/fs-07-rekap-cetak/rekap-terisi-390.png) |
| Rentang kosong | [Rekap](docs/fs-07-rekap-cetak/rekap-kosong-1280.png) | [Rekap](docs/fs-07-rekap-cetak/rekap-kosong-390.png), [Pratinjau](docs/fs-07-rekap-cetak/pratinjau-kosong-390.png) |
| Pratinjau A4 | [Terisi](docs/fs-07-rekap-cetak/pratinjau-1280.png), [Banyak halaman](docs/fs-07-rekap-cetak/pratinjau-panjang-1280.png) | [Terisi](docs/fs-07-rekap-cetak/pratinjau-390.png) |
| Hasil koreksi `TRX-025` | [Rekap](docs/fs-07-rekap-cetak/rekap-setelah-koreksi-1280.png) | |

Contoh laporan panjang memakai 84 baris data uji untuk menghasilkan empat halaman A4. Paginasi menjaga setiap baris tetap utuh sehingga satu baris harus muat dalam area tabel satu halaman. [PDF hasil verifikasi](docs/fs-07-rekap-cetak/rekap-panjang-a4.pdf)

## Demo FS-10

1. Jalankan `npm run build` dan `npm run start` dari `apps/web`. Masuk ke dashboard, buka **Produk & Stok** lalu **Kelola pilihan produk**.
2. Tambah kategori **Biskuit** dan satuan **dus**. Coba tambah ` DUS ` untuk melihat validasi nama duplikat. Ubah nama dan hapus pilihan dengan 0 produk. Pilihan yang sedang dipakai memiliki ikon gembok dan aksi nonaktif.
3. Keluar lalu masuk lagi. Pilih **Biskuit** di filter daftar. Buka **Tambah produk** dan pilih kategori serta satuan baru. Setelah produk disimpan, kedua pilihan terkunci.
4. Dari Detail Produk, pilih **Sesuaikan stok**. Coba hasil hitung desimal atau sama dengan stok tercatat. Isi jumlah bulat yang berbeda, pilih alasan, lalu tekan **Periksa** dan **Simpan penyesuaian**. Di Detail Produk, cek nomor `PS-…`, selisih, dan stok sebelum serta sesudah dalam riwayat.
5. Untuk menguji stok berubah, buka wizard produk yang sama di dua sesi. Sampai di **Periksa** pada masing-masing sesi, lalu simpan sesi kedua lebih dulu. Simpan di sesi pertama menampilkan stok terbaru dan meminta hitung ulang. Isi hasil hitung, periksa lagi, dan simpan.

Uji modul mock di Node.js 24 dengan `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test tests/products.test.mjs`.

| Keadaan build produksi | Desktop | HP |
| --- | --- | --- |
| Kelola pilihan dengan opsi terkunci | [1280 px](docs/fs-10/kelola-terkunci-1280.png) | [390 px](docs/fs-10/kelola-terkunci-390.png) |
| Pilihan duplikat | [1280 px](docs/fs-10/kelola-duplikat-1280.png) | [390 px](docs/fs-10/kelola-duplikat-390.png) |
| Konfirmasi hapus | [1280 px](docs/fs-10/kelola-konfirmasi-hapus-1280.png) | [390 px](docs/fs-10/kelola-konfirmasi-hapus-390.png) |
| Isi penyesuaian | [1280 px](docs/fs-10/isi-1280.png) | [390 px](docs/fs-10/isi-390.png) |
| Validasi hasil hitung | [1280 px](docs/fs-10/validasi-1280.png) | [390 px](docs/fs-10/validasi-390.png) |
| Periksa penyesuaian | [1280 px](docs/fs-10/periksa-1280.png) | [390 px](docs/fs-10/periksa-390.png) |
| Stok berubah | [1280 px](docs/fs-10/stok-berubah-1280.png) | [390 px](docs/fs-10/stok-berubah-390.png) |
| Penyesuaian berhasil | [1280 px](docs/fs-10/berhasil-1280.png) | [390 px](docs/fs-10/berhasil-390.png) |
| Detail dengan riwayat penyesuaian | [1280 px](docs/fs-10/detail-riwayat-1280.png) | [390 px](docs/fs-10/detail-riwayat-390.png) |

## Demo FS-05

1. Masuk dengan akun demo. Buka **Mitra** dari sidebar desktop atau **Menu** di HP. Daftar berisi toko dan sales fiktif, termasuk satu mitra tanpa kontak.
2. Cari nama mitra dan ganti filter **Semua**, **Toko**, atau **Sales**. Untuk hasil tanpa kecocokan, cari `tidak ditemukan 99`, lalu pilih **Hapus kriteria**. Buka `/dashboard/mitra?page_size=2` untuk mencoba paginasi. Pencarian atau filter baru kembali ke halaman pertama.
3. Buka `/dashboard/mitra?demo=empty` untuk mulai dari daftar kosong. Pilih **Tambah mitra**, isi nama dan jenis, lalu simpan. Detail menampilkan kode yang dibuat otomatis. Edit profil, kosongkan kontak, dan muat ulang untuk memeriksa hasilnya. Nama yang sama setelah trim dan pencocokan tanpa beda kapital ditolak.
4. Buka **Toko A**, pilih **Kelola harga acuan**, lalu ubah harga **Keripik Pisang** dan tambahkan **Kacang Bawang**. Produk pada baris lama terkunci dan satuan produk baru muncul otomatis. Kosongkan harga di baris baru lalu simpan untuk melihat pesan pada baris terkait. Jika dibatalkan, detail tetap menampilkan harga awal. Ulangi dengan harga yang valid, termasuk `0`, dan periksa kedua perubahan tersimpan sekaligus. **Toko B** menunjukkan detail tanpa harga acuan.

Layar memakai mock `src/lib/partners.ts` untuk profil dan harga acuan. Editor membaca produk dan satuan dari `src/lib/products.ts`. Dataset kosong terpisah dari data contoh utama. Perubahan bertahan selama proses web berjalan dan kembali ke data awal setelah proses dimulai ulang.

Jalankan `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test tests/*.test.mjs` dari `apps/web` untuk memeriksa bentuk respons, validasi profil, dan penyimpanan batch bersama uji inventaris.

| Keadaan build produksi | Desktop | HP |
| --- | --- | --- |
| Daftar terisi | [1280 px](docs/fs-05/daftar-terisi-1280.png) | [390 px](docs/fs-05/daftar-terisi-390.png) |
| Daftar kosong | [1280 px](docs/fs-05/daftar-kosong-1280.png) | [390 px](docs/fs-05/daftar-kosong-390.png) |
| Hasil filter tanpa kecocokan | [1280 px](docs/fs-05/hasil-filter-kosong-1280.png) | [390 px](docs/fs-05/hasil-filter-kosong-390.png) |
| Paginasi | [1280 px](docs/fs-05/paginasi-1280.png) | [390 px](docs/fs-05/paginasi-390.png) |
| Detail mitra | [1280 px](docs/fs-05/detail-mitra-1280.png) | [390 px](docs/fs-05/detail-mitra-390.png) |
| Detail tanpa harga acuan | [1280 px](docs/fs-05/harga-acuan-kosong-1280.png) | [390 px](docs/fs-05/harga-acuan-kosong-390.png) |
| Form Tambah Mitra | [1280 px](docs/fs-05/tambah-mitra-1280.png) | [390 px](docs/fs-05/tambah-mitra-390.png) |
| Form Edit Mitra | [1280 px](docs/fs-05/edit-mitra-1280.png) | [390 px](docs/fs-05/edit-mitra-390.png) |
| Validasi profil | [1280 px](docs/fs-05/profil-error-1280.png) | [390 px](docs/fs-05/profil-error-390.png) |
| Editor tanpa harga acuan | [1280 px](docs/fs-05/editor-kosong-1280.png) | [390 px](docs/fs-05/editor-kosong-390.png) |
| Editor batch | [1280 px](docs/fs-05/editor-batch-1280.png) | [390 px](docs/fs-05/editor-batch-390.png) |
| Editor dengan kesalahan baris | [1280 px](docs/fs-05/editor-error-1280.png) | [390 px](docs/fs-05/editor-error-390.png) |

## Demo H-02 · Analitik dan perkiraan pendapatan

1. Jalankan `npm run build` dan `npm run start` dari `apps/web`, lalu masuk dengan akun demo. Di **Tren Penjualan**, periksa rentang bulan berjalan dalam WIB. Klik **Lihat Analitik** dan cocokkan periode serta kelompok mingguan. Buka **Analitik** juga melalui sidebar atau **Menu** di HP.
2. Pilih 5–7 Agustus 2023 dan **Mingguan**. Kelompok 5–6 Agustus menampilkan Rp25.693.000 dan 7 Agustus Rp1.726.000. Total rentang Rp27.419.000. Ubah ke **Harian** dan **Bulanan** untuk mencocokkan grafik, tabel, dan total. Untuk rentang yang menghasilkan lebih dari 366 kelompok, pilih kelompok yang lebih besar atau pendekkan rentang. Kartu perkiraan mempertahankan periode minggu dan bulan berikutnya di zona WIB.
3. Pilih 25–26 Oktober 2026 dan **Harian**. Tanggal 26 Oktober ditampilkan sebagai celah dan total rentang menjadi **Belum tersedia**. Pemisah histori dan transaksi dalam mock adalah `2026-12-01`, asumsi hari pertama bulan go-live Q-04. Hari operasional menunggu cakupan terverifikasi. Fixture transaksi yang ada berada sebelum pemisah tersebut.
4. Untuk melihat **Data simulasi**, mulai ulang server dengan `SONY_SNACK_ANALYTICS_DEMO` berisi satu nilai di bawah. Pada PowerShell, jalankan `$env:SONY_SNACK_ANALYTICS_DEMO = 'gap'` sebelum `npm run start`. Periksa perbedaan **Rp0** dan **Belum tersedia** pada grafik Dashboard dan tabel Analitik. Hapus variabel dengan `Remove-Item Env:SONY_SNACK_ANALYTICS_DEMO` untuk kembali ke mode biasa.

| Skenario demo | Tren bawaan 1–28 Juni 2026 | Perkiraan |
| --- | --- | --- |
| `available` | Empat minggu terisi dengan total Rp12.300.000 | Mingguan **Perkiraan Awal** Rp3.600.000 dan bulanan **Model Hybrid** Rp15.200.000 |
| `gap` | Minggu kedua berjeda, minggu ketiga Rp0, total **Belum tersedia** | Dua kartu tersedia seperti skenario `available` |
| `missing` | Seluruh kelompok dan total **Belum tersedia** | Mingguan **Data belum cukup** dan bulanan **Belum dikonfigurasi** |

`src/lib/analytics.ts` memasok bentuk `GET /analytics/trends-forecast` ke Analitik dan kartu Dashboard. Histori adalah snapshot 857 hari teramati dari `historical_daily_revenue.csv` pada folder serah terima Data Science, dengan sumber `sony_buku_v1`, definisi setelah diskon, dan total Rp6.774.060.500. Seri operasional membaca `net_sales` dari revisi transaksi Riwayat yang berlaku. Pada mode biasa, periode perkiraan saat ini memakai status **Data belum cukup** dari mock. Perkiraan simulasi mengikuti bentuk baris hasil tersimpan Data Science dan memakai tanggal usaha demo 28 Juni 2026. Pengingat estimasi tampil pada kedua layar saat setidaknya satu perkiraan memiliki nominal.

| Build produksi | Desktop | HP |
| --- | --- | --- |
| Analitik terisi | [1280 px](docs/h-02/analitik-terisi-1280.png) | [390 px](docs/h-02/analitik-terisi-390.png) |
| Analitik berjeda | [1280 px](docs/h-02/analitik-berjeda-1280.png) | [390 px](docs/h-02/analitik-berjeda-390.png) |
| Analitik belum tersedia | [1280 px](docs/h-02/analitik-belum-tersedia-1280.png) | [390 px](docs/h-02/analitik-belum-tersedia-390.png) |
| Tren dan Perkiraan Dashboard terisi | [1280 px](docs/h-02/dashboard-perkiraan-1280.png) | [390 px](docs/h-02/dashboard-perkiraan-390.png) |
| Tren Dashboard berjeda | [1280 px](docs/h-02/dashboard-tren-berjeda-1280.png) | [390 px](docs/h-02/dashboard-tren-berjeda-390.png) |
| Tren Dashboard belum tersedia, mode biasa | [1280 px](docs/h-02/dashboard-tren-belum-tersedia-1280.png) | [390 px](docs/h-02/dashboard-tren-belum-tersedia-390.png) |

Verifikasi dengan `npm run lint`, `npm run build`, dan `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test tests/*.test.mjs`.
