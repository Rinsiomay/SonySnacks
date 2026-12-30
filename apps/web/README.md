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

Logo Huruf Kenyal memakai [wordmark oranye](public/brand/sony-snack.svg) di header katalog dan [versi krem](public/brand/sony-snack-krem.svg) di sidebar dashboard desktop serta header dashboard HP. Footer katalog, panel login, dan header wizard di area dashboard memakai ikon S dari [favicon SVG](src/app/icon.svg). Ikon tab juga tersedia dalam [format ICO](src/app/favicon.ico).

## Review lokal FS-02 · Katalog publik

Jalankan dari `apps/web` di PowerShell.

```powershell
$env:SONY_SNACK_CATALOG_DEMO = '1'
npm run dev -- --hostname 127.0.0.1
```

Mode ini memakai enam produk contoh saat `SONY_SNACK_API_ORIGIN` kosong. Katalog dan detail menampilkan penanda bahwa isinya contoh. Pilih produk dari katalog untuk membuka dialog. Salin URL `/produk/[id]` dan buka di tab baru untuk melihat detail langsung. Coba ID yang tidak ditemukan untuk memeriksa tautan kembali ke katalog.

Di HP, coba tautan **Lihat katalog** dari hero dan **Katalog** dari header, lalu pastikan judul katalog terlihat penuh. Coba juga masuk ke detail dengan Tab dan Enter, lalu tekan Escape untuk kembali ke kartu produk. Jika pengaturan Kurangi Gerakan aktif atau WebGL gagal, landing menampilkan satu frame basreng dari model 3D dengan akses langsung ke katalog. Tampilan statis melewati pemuatan tekstur 3D dan pemutaran lagu.

Untuk menguji lagu asli dalam demo lokal, simpan file dari arsip di `public/landing/audio/lagu-pecah.m4a` dan set `SONY_SNACK_LANDING_AUDIO_SRC` ke `/landing/audio/lagu-pecah.m4a` sebelum menjalankan server. Ketuk **Aktifkan suara** sekali, lalu scroll hingga basreng pecah. Lagu mulai dari reff di detik ke-77 dengan volume yang naik bertahap. Di bagian penutup, volume turun mengikuti animasi basreng menyatu dan lagu dijeda setelah volumenya nol. Kalau browser menahan suara saat langsung scroll, ketuk tombol yang sama untuk memulai reff. File audio demo diabaikan Git. Untuk rilis publik, set sumber audio setelah izin penggunaan dan file rilis dikonfirmasi.

Untuk menguji API, isi `SONY_SNACK_API_ORIGIN` dengan origin Express, misalnya `http://127.0.0.1:3001`, sebelum menjalankan mode pengembangan atau membuat build. Konfigurasi web meneruskan permintaan foto produk ke Express. Katalog membaca produk aktif, termasuk stok nol. WhatsApp dan Maps baru bisa dibuka setelah `GET /public/business-profile` menyediakan kontak resmi.

Produk tanpa foto memakai ilustrasi sesuai jenis camilannya: basreng, kacang, keripik, kerupuk, atau makaroni. Jenis dibaca dari nama produk di `src/lib/snack-kind.ts` karena respons publik tidak memuat kategori. Nama lain memakai gambar kemasan umum.

Dua env web melengkapi kartu **Lokasi & Kontak**. Keduanya opsional dan dibaca saat halaman diminta.

| Env | Isi | Bila kosong |
| --- | --- | --- |
| `SONY_SNACK_PUBLIC_HOURS` | Jam operasional gudang | Baris jam tidak ditampilkan |
| `SONY_SNACK_PUBLIC_CITY` | Keterangan kecil di bawah alamat | Tertulis "Alamat gudang" |

### Menyalakan katalog asli

1. Di API, isi kelima env `PUBLIC_*` pada [`.env.example`](../api/.env.example). Profil dibalas `404` selama ada satu yang kosong atau tidak sah.
2. Periksa produk aktif di database. Katalog menampilkan isi database, bukan produk contoh.
3. Di web, isi `SONY_SNACK_API_ORIGIN` dan hapus `SONY_SNACK_CATALOG_DEMO`, lalu build ulang. Origin API dibaca saat build untuk meneruskan foto dan panggilan `/api/v1`.
4. Pastikan `ALLOWED_ORIGINS` di API memuat setiap alamat web yang dipakai pengelola untuk masuk, termasuk domain khusus.

Screenshot build produksi mencakup [landing desktop](docs/fs-02/landing-1440.png), [katalog desktop](docs/fs-02/katalog-1440.png), [katalog di HP](docs/fs-02/katalog-390.png), [detail produk](docs/fs-02/detail-390.png), dan [tampilan dengan Kurangi Gerakan](docs/fs-02/kurangi-gerakan-390.png).

## Demo FS-03

1. Buka `/dashboard` di jendela privat. Halaman akan mengarahkan ke `/login`.
2. Tekan **Masuk** dengan isian kosong untuk melihat pesan validasi. Isi **Username** dan **Kata sandi** dengan nilai contoh apa pun, lalu tekan **Masuk**. Dashboard akan terbuka dan tetap terbuka setelah dimuat ulang.
3. Pada desktop, buka menu **Admin gudang** di sidebar. Pada HP, buka **Menu** di navigasi bawah. Tekan **Keluar**. Membuka `/dashboard` kembali akan mengarahkan ke `/login`.

Sesi demo dipusatkan di `src/lib/session.ts`. Identitas admin memakai `id` (UUID), `username`, `name`, dan `role` (`admin`) sesuai kontrak auth v1. Form masuk dan keluar berjalan lewat aksi server Next.js di frontend. Pengujian integrasi dari layar sampai API menunggu endpoint auth FS-03 bagian API.

Dashboard membaca ringkasan dan aktivitas dari `getDashboardOverview()` di `src/lib/dashboard.ts`. Data mock mengikuti kontrak `GET /dashboard/overview`. Periode mengikuti default kontrak, dari awal bulan sampai hari ini di zona `Asia/Jakarta`. Jumlah jenis produk memakai inventori demo yang sama dengan Produk & Stok. Pintasan **Catat penjualan** dan **Barang masuk** membuka wizard masing-masing. **Aktivitas terbaru** memuat paling banyak lima penjualan atau penerimaan, diurutkan berdasarkan waktu pencatatan. **Lihat riwayat transaksi** membuka layar FS-07. Kartu **Tren Penjualan** memakai sumber Analitik H-02. Tautan **Lihat Analitik** di kartu tersebut membawa tanggal dan pengelompokan mingguan yang sama.

Screenshot build produksi: login [1280 px](docs/fs-03/login-1280.png) dan [390 px](docs/fs-03/login-390.png), dashboard [1280 px](docs/fs-03/dashboard-1280.png) dan [390 px](docs/fs-03/dashboard-390.png).

Saat pindah antarhalaman dashboard, layar yang pernah dibuka di tab yang sama langsung menampilkan data terakhirnya sambil data baru dimuat di belakang (`src/components/shared/page-data.tsx` dan `page-data-cache.tsx`). Tulisan **Memuat …** hanya muncul pada kunjungan pertama ke sebuah layar, filter, atau periode. Di Riwayat Transaksi dan Rekap Penjualan, data lama itu hanya-baca sampai data baru tiba: isian dan tombol (termasuk **Cetak rekap**) nonaktif, supaya angka sebelum koreksi tidak ikut tercetak. Tombol **Arsipkan produk** dan **Aktifkan kembali** di Detail Produk juga nonaktif sampai data baru tiba, supaya panel konfirmasi dan pesan gagal tidak hilang saat data berganti. Ini berlaku untuk Dashboard, Produk & Stok, Mitra, Analitik, Riwayat Transaksi, dan Rekap Penjualan. Cara menguji: buka Riwayat Transaksi, pindah ke Rekap Penjualan, lalu kembali ke Riwayat. Daftar transaksi langsung tampil, bukan **Memuat riwayat transaksi**. Screenshot: kunjungan pertama Riwayat [1280 px](docs/fs-03-pindah-halaman/riwayat-pertama-1280.png) dan [390 px](docs/fs-03-pindah-halaman/riwayat-pertama-390.png), kembali ke Rekap [1280 px](docs/fs-03-pindah-halaman/rekap-kembali-1280.png) dan [390 px](docs/fs-03-pindah-halaman/rekap-kembali-390.png).

Fungsi server web di Vercel berjalan di region `sin1` (Singapura, diatur di `vercel.json`) karena API berjalan di Google Cloud Jakarta (`asia-southeast2`), lihat `deploy/RUNBOOK-GCP.md`. Setiap halaman dashboard memanggil API beberapa kali (cek sesi lalu data), jadi region yang jauh dari API memperlambat setiap pindah halaman. Bila API pindah region, sesuaikan nilai ini.

Bila Express mati atau tidak menjawab, panggilan server ke API berhenti setelah 10 detik (`src/lib/private-api.ts`). Halaman Dashboard, Riwayat, Rekap, Catat Penjualan, dan Koreksi Transaksi lalu menampilkan **Data belum bisa dimuat** dengan tombol **Coba lagi** (`src/app/dashboard/error.tsx`), bukan layar galat bawaan Next. Produk, Mitra, dan Analitik tetap memakai pesan galatnya sendiri. Cara menguji: jalankan web dengan `SONY_SNACK_API_ORIGIN` ke port yang tidak menjawab, masuk dengan cookie sesi apa saja, lalu buka `/dashboard`. Screenshot: [1280 px](docs/fs-03-galat/dashboard-galat-1280.png) dan [390 px](docs/fs-03-galat/dashboard-galat-390.png).

## Demo FS-06 · Catat Penjualan

Jalankan Express dengan database lokal khusus demo sesuai [panduan API](../api/README.md). Terapkan migrasi dan jalankan seed di database tersebut. Atur `SONY_SNACK_API_ORIGIN` ke origin Express sebelum menjalankan atau membangun web.

1. Masuk dengan akun admin hasil seed, lalu pilih **Catat penjualan**. Untuk skenario kontrak TRX-025, pilih mitra **MTR-0001** dan tanggal hari ini. Masukkan **Basreng** 5 bal dengan harga otomatis Rp14.000 dan diskon item Rp5.000, lalu **Kerupuk** 3 bal dengan harga normal Rp10.000.
2. Di **Periksa & simpan**, pasang diskon transaksi 10%. Pratinjau dari API menampilkan penjualan bersih **Rp85.500**, modal **Rp76.000**, dan laba **Rp9.500**.
3. Simpan dan buka **Lihat transaksi** untuk memeriksa detail yang tersimpan. Ikuti nomor dari server, misalnya `TRX-001` pada database seed baru. Cocokkan nomor itu di **Aktivitas terbaru** Dashboard dan periksa stok Basreng **50 → 45** serta Kerupuk **40 → 37**.
4. Jika respons simpan putus, gunakan **Coba simpan ulang** di wizard. Web mengirim payload dan kunci yang sama agar Express dapat mengembalikan hasil simpan awal.
5. Dari **Detail Produk**, tekan **Catat penjualan**. Wizard tetap mulai dari **Mitra & tanggal**, dan produk itu sudah ada di **Item penjualan**. **Kembali** pada langkah pertama membuka lagi Detail Produk dengan pencarian dan halaman daftar yang sama. Dari daftar **Produk & Stok**, tombol yang sama kembali ke daftar itu dengan pencarian, tab, dan halaman yang sama. Tombol nonaktif untuk produk yang tidak aktif. Screenshot: Detail Produk [1280 px](docs/fs-06-catat-penjualan/detail-produk-1280.png), item terpilih [1280 px](docs/fs-06-catat-penjualan/dari-detail-produk-1280.png) dan [390 px](docs/fs-06-catat-penjualan/dari-detail-produk-390.png).

**Lihat transaksi** di konfirmasi membuka detail penjualan di Riwayat. Penjualan tersimpan juga tersedia di riwayat Detail Produk dan Rekap pada tanggal transaksi.

Jalankan `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test tests/*.test.mjs` dari `apps/web` untuk memeriksa payload, angka dari pratinjau, dan kunci pengiriman ulang. Referensi tampilan wizard tersedia di [1280 px](docs/fs-06-catat-penjualan/periksa-1280.png) dan [390 px](docs/fs-06-catat-penjualan/periksa-390.png).

## Demo FS-04

1. Masuk dengan sesi demo, lalu pilih **Produk & Stok** di sidebar desktop atau **Stok** di navigasi HP.
2. Cari `pisang` untuk menyaring daftar berdasarkan nama. Gunakan kata kunci `keripik mangga` untuk melihat hasil kosong, lalu **Hapus pencarian** untuk mengosongkan kata kunci.
3. Gunakan `/dashboard/produk?page_size=2` untuk memeriksa paginasi dengan produk demo. Coba **Sebelumnya**, **Berikutnya**, dan tombol nomor di desktop. Buka **Ke halaman** di desktop atau gunakan tombol halaman aktif di HP, lalu masukkan **2** dan pilih **Buka**. Angka di luar rentang memunculkan pesan pada kolom nomor halaman.
4. Periksa ringkasan **Total nilai stok** dan **Stok tersedia** di atas daftar: keduanya dihitung dari seluruh produk aktif lintas paginasi, stok dirinci per satuan, dan angkanya tidak berubah saat mencari nama atau berpindah ke tab **Arsip**. Nilai stok tiap baris adalah stok dikali harga beli per satuan. Tautan lama berparameter `category` harus membuka daftar tanpa penyaringan kategori.
5. Klik baris **Keripik Pisang** untuk membuka Detailnya. Penjualan `TRX-024` tampil sebagai satu baris `−4 pak` setelah koreksi jumlah dari 5 menjadi 4. Buka **Kacang Bawang** untuk melihat stok nol dan riwayat kosong. Tautan **Produk & Stok** di Detail mengembalikan pencarian dan halaman sebelumnya.

`src/lib/products.ts` menyediakan mock daftar produk dan opsi, Detail Produk, dan mutasi stok. Detail Produk membaca riwayat lewat `src/lib/transactions.ts`. Daftar dan Detail menampilkan foto produk bila tersedia. Tombol **Tambah produk** dan **Barang masuk** membuka wizard masing-masing. **Detail transaksi** membuka transaksi lengkap di Riwayat. Akses ke mutasi stok menunggu keputusan Q-06.

Daftar memuat 20 produk per halaman secara bawaan. Paginasi muncul bila jumlah hasil pencarian dan filter melebihi ukuran halaman. Jika ruang desktop terbatas, daftar nomor menampilkan halaman pertama, terakhir, dan nomor di sekitar halaman aktif. Nomor yang dilewati ditandai dengan elipsis dan tetap bisa dibuka lewat **Ke halaman**. Pencarian baru kembali ke halaman pertama.

| Referensi tampilan | Desktop | HP |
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

1. Masuk dengan sesi demo. Dari **Produk & Stok**, pilih **Tambah produk**. Tautan **Kembali** pada langkah pertama memulihkan pencarian dan halaman daftar sebelumnya.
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

1. Di **Produk & Stok**, isi pencarian nama. Klik baris produk (desktop) atau ketuk kartu produk (HP) untuk membuka **Detail Produk**, lalu pilih **Edit produk**. **Batal** dari sini kembali ke detail, dan kembali ke daftar memulihkan pencarian dan halaman sebelumnya. Daftar tidak lagi menampilkan kategori, filter kategori, atau kolom Aksi; kategori tetap tampil di Detail dan terpakai di formulir Edit.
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

### Arsip produk

Alur ini memerlukan `apps/api` (`SONY_SNACK_API_ORIGIN`). Produk tidak pernah dihapus permanen, arsip hanya menyembunyikannya.

1. Di **Produk & Stok**, pilih tab **Arsip**. Tab ini memakai `GET /products?status=archived` dengan pencarian nama yang sama, tanpa filter kategori. Alamatnya memuat `status=archived`, sehingga tab tetap sama setelah muat ulang dan saat kembali dari Detail atau Edit.
2. Buka Detail produk aktif, lalu pilih **Arsipkan produk**. Panel peringatan muncul di bawah tombol. **Batal** menutupnya tanpa perubahan. Konfirmasi memanggil `POST /products/{id}/archive`, lalu membuka tab **Arsip**. Baris sisa stok hanya tampil bila stok lebih dari 0.
3. Buka produk itu dari tab **Arsip**. Detail diberi penanda **Arsip** dan hanya menawarkan **Aktifkan kembali** dan **Edit produk**. Foto diganti gambar pengganti, karena API tidak menyajikan foto produk arsip.
4. **Aktifkan kembali** langsung memanggil `POST /products/{id}/restore` dan tetap di Detail. Stok, harga, foto, dan riwayat tampil seperti sebelum diarsipkan.

Kedua panggilan aman diulang. Bila gagal, pesan tampil di tempat yang sama dan tombolnya bisa ditekan lagi.

| Keadaan build produksi | Desktop | HP |
| --- | --- | --- |
| Tab Aktif | [1280 px](docs/fs-04-arsip/tab-aktif-1280.png) | [390 px](docs/fs-04-arsip/tab-aktif-390.png) |
| Tab Arsip terisi | [1280 px](docs/fs-04-arsip/arsip-terisi-1280.png) | [390 px](docs/fs-04-arsip/arsip-terisi-390.png) |
| Tab Arsip kosong | [1280 px](docs/fs-04-arsip/arsip-kosong-1280.png) | [390 px](docs/fs-04-arsip/arsip-kosong-390.png) |
| Pencarian Arsip tanpa hasil | [1280 px](docs/fs-04-arsip/arsip-cari-kosong-1280.png) | [390 px](docs/fs-04-arsip/arsip-cari-kosong-390.png) |
| Detail dengan tombol Arsipkan produk | [1280 px](docs/fs-04-arsip/detail-aktif-1280.png) | [390 px](docs/fs-04-arsip/detail-aktif-390.png) |
| Konfirmasi arsipkan | [1280 px](docs/fs-04-arsip/konfirmasi-1280.png) | [390 px](docs/fs-04-arsip/konfirmasi-390.png) |
| Konfirmasi sedang memproses | [1280 px](docs/fs-04-arsip/konfirmasi-memproses-1280.png) | [390 px](docs/fs-04-arsip/konfirmasi-memproses-390.png) |
| Gagal mengarsipkan | [1280 px](docs/fs-04-arsip/konfirmasi-gagal-1280.png) | [390 px](docs/fs-04-arsip/konfirmasi-gagal-390.png) |
| Detail produk arsip | [1280 px](docs/fs-04-arsip/detail-arsip-1280.png) | [390 px](docs/fs-04-arsip/detail-arsip-390.png) |
| Gagal mengaktifkan | [1280 px](docs/fs-04-arsip/detail-arsip-gagal-1280.png) | [390 px](docs/fs-04-arsip/detail-arsip-gagal-390.png) |
| Edit produk arsip | [1280 px](docs/fs-04-arsip/edit-arsip-1280.png) | [390 px](docs/fs-04-arsip/edit-arsip-390.png) |

### Wizard Barang Masuk

Jalankan `npm run build` dan `npm run start` dari `apps/web`.

1. Buka `/dashboard/produk/barang-masuk` di jendela privat, lalu masuk melalui layar Login. Dari Dashboard atau daftar **Produk & Stok**, pilih **Barang masuk**. Keduanya membuka **Produk & jumlah** dengan satu baris kosong. Dari Detail Produk, baris pertama sudah terisi produk itu dan masih bisa diganti. Gunakan **Kembali** pada langkah pertama untuk kembali ke asal. Pencarian dan halaman daftar ikut dipulihkan.
2. Pilih produk dan isi jumlahnya. **Tambah produk lain** menambah baris, **Hapus** membuang baris. Baris terakhir tidak dapat dihapus, dan produk yang sudah dipilih tidak ditawarkan di baris lain. Jumlah `2,5` atau `0` ditolak di barisnya.
3. Isi **Tanggal & catatan**. Keduanya berlaku untuk seluruh penerimaan. Tanggal memakai zona WIB dan maksimal hari ini. Catatan opsional.
4. Periksa semua produk beserta stok sebelum dan sesudahnya. Gunakan **Ubah** untuk kembali ke produk atau penerimaan. Simpan sekali, lalu cek nomor transaksi dan stok terbaru tiap produk. **Lihat transaksi** membuka rinciannya di Riwayat.
5. Arsipkan salah satu produk dari tab lain sebelum menyimpan. Wizard kembali ke baris produk itu dengan penjelasannya, isian lain tetap ada, dan tidak ada stok yang berubah.
6. Kembali ke Dashboard. Cocokkan nomor transaksi dan jumlah di **Aktivitas terbaru**. Bila belum ada produk aktif, wizard menawarkan **Tambah produk**.

Wizard menyimpan lewat `POST /stock-in` (`src/lib/product-writes.ts`) dengan `items[]` dan satu `Idempotency-Key`. Pengiriman ulang permintaan yang sama menghasilkan satu transaksi. `saveStockReceipt` mengembalikan galat per item sebagai `{ item, field, message }`, dengan `item` berisi indeks baris. Aturan baris (validasi, pilihan produk, dan pemetaan galat) ada di `src/lib/stock-receipt-rows.ts`. Bila jawaban server tidak diterima, isian dikunci dan simpan ulang memakai `Idempotency-Key` yang sama.

Tampilan multi-baris (PRD FR-05, 18 Desember 2026) disusun dari komponen yang sudah ada karena frame Pencil-nya belum ada. Sesuaikan bila desainnya keluar. Penerimaan batch dari bot atau API sudah tampil lengkap di Riwayat, Detail Transaksi, Koreksi Transaksi, dan Aktivitas terbaru: tiap produk memakai blok yang sama dengan penerimaan satu produk.

| Keadaan build produksi | Desktop | HP |
| --- | --- | --- |
| Produk & jumlah, beberapa baris | [1280 px](docs/fs-04-barang-masuk/pilih-1280.png) | [390 px](docs/fs-04-barang-masuk/pilih-390.png) |
| Dari Detail Produk | [1280 px](docs/fs-04-barang-masuk/dari-detail-1280.png) | [390 px](docs/fs-04-barang-masuk/dari-detail-390.png) |
| Jumlah tidak valid | [1280 px](docs/fs-04-barang-masuk/validasi-1280.png) | [390 px](docs/fs-04-barang-masuk/validasi-390.png) |
| Produk diarsipkan saat mengisi | [1280 px](docs/fs-04-barang-masuk/galat-item-1280.png) | [390 px](docs/fs-04-barang-masuk/galat-item-390.png) |
| Tanggal & catatan | [1280 px](docs/fs-04-barang-masuk/tanggal-1280.png) | [390 px](docs/fs-04-barang-masuk/tanggal-390.png) |
| Periksa & simpan | [1280 px](docs/fs-04-barang-masuk/periksa-1280.png) | [390 px](docs/fs-04-barang-masuk/periksa-390.png) |
| Berhasil | [1280 px](docs/fs-04-barang-masuk/berhasil-1280.png) | [390 px](docs/fs-04-barang-masuk/berhasil-390.png) |
| Detail dengan riwayat penerimaan | [1280 px](docs/fs-04-barang-masuk/riwayat-1280.png) | [390 px](docs/fs-04-barang-masuk/riwayat-390.png) |
| Dashboard dengan aktivitas penerimaan | [1280 px](docs/fs-04-barang-masuk/dashboard-1280.png) | [390 px](docs/fs-04-barang-masuk/dashboard-390.png) |
| Tanpa produk aktif (fixture uji) | [1280 px](docs/fs-04-barang-masuk/kosong-1280.png) | [390 px](docs/fs-04-barang-masuk/kosong-390.png) |

## Demo FS-07 · Riwayat & Detail Transaksi

Siapkan Express dan database lokal dengan seed seperti pada demo FS-06. Simpan skenario TRX-025 untuk hari ini dan pakai nomor yang diberikan server.

1. Buka **Riwayat Transaksi** dari Dashboard. Filter **Penjualan**, tanggal transaksi, dan produk **Basreng**. Penjualan muncul sekali. Detail menampilkan Basreng dan Kerupuk, bersih **Rp85.500**, modal **Rp76.000**, dan laba **Rp9.500**.
2. Cari nama mitra dengan kapitalisasi yang berbeda untuk menguji snapshot. Coba hasil kosong dan **Reset filter**. Buka `/dashboard/riwayat?page_size=1` untuk menguji paginasi.
3. Buka **Detail Produk** Basreng. Riwayat memakai `GET /transactions?product_id=…` dan menampilkan perubahan stok dari `matched_quantity`. Tombol **Detail transaksi** tetap membuka semua item. Saldo sebelum dan sesudah untuk Barang Masuk serta Penyesuaian Stok berasal dari ledger produk.

Verifikasi dari `apps/web` dengan `npm run lint`, `npm run build`, dan `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test tests/*.test.mjs`.

| Keadaan build produksi | Desktop | HP |
| --- | --- | --- |
| Daftar terisi | [1280 px](docs/fs-07-riwayat-detail/daftar-1280.png) | [390 px](docs/fs-07-riwayat-detail/daftar-390.png) |
| Filter tanpa hasil | [1280 px](docs/fs-07-riwayat-detail/filter-kosong-1280.png) | [390 px](docs/fs-07-riwayat-detail/filter-kosong-390.png) |
| Penjualan berdiskon | [1280 px](docs/fs-07-riwayat-detail/penjualan-1280.png) | [390 px](docs/fs-07-riwayat-detail/penjualan-390.png) |
| Barang masuk dari wizard | [1280 px](docs/fs-07-riwayat-detail/barang-masuk-1280.png) | [390 px](docs/fs-07-riwayat-detail/barang-masuk-390.png) |
| Penyesuaian stok turun dari wizard | [1280 px](docs/fs-07-riwayat-detail/penyesuaian-1280.png) | [390 px](docs/fs-07-riwayat-detail/penyesuaian-390.png) |

## Demo FS-07 · Koreksi Transaksi

1. Dari detail penjualan tadi, pilih **Koreksi transaksi** dan ubah Basreng dari **5** ke **4 bal**. Pratinjau menampilkan bersih **Rp85.500 → Rp72.900**, modal **Rp76.000 → Rp65.000**, dan laba **Rp9.500 → Rp7.900**. Sesudah simpan, nomor transaksi tetap, stok bertambah 1, dan Riwayat Detail Produk menampilkan **−4 bal**.
2. Catat Barang Masuk **20** untuk produk lain, lalu koreksi ke **18**. Stok berkurang 2. Untuk menguji penolakan, siapkan koreksi yang mengurangi 2, turunkan stok ke 1 dari tab lain, lalu coba simpan. Revisi dan jumlah tersimpan tetap.
3. Siapkan koreksi transaksi yang sama di dua tab. Setelah satu tab berhasil, tab lain perlu memeriksa revisi terbaru. Jika respons simpan putus, gunakan **Simpan koreksi** lagi untuk mengirim payload dan kunci yang sama.
4. Untuk menguji penyesuaian potongan, catat penjualan langsung berisi 5 bal Basreng dan 3 bal Kerupuk dengan harga normal hasil seed. Beri Basreng potongan Rp60.000 dan transaksi potongan Rp39.000. Koreksi Basreng ke 4 bal. Express mengembalikan `422 DISCOUNT_EXCEEDS_BASE` pada `/items/0/discount`, dan wizard menampilkan batas Rp56.000 di isian Basreng. Ubah potongan Basreng ke Rp50.000 dan periksa lagi. Respons 422 pada `/discount` membuka isian potongan transaksi dengan batas Rp36.000. Ubah potongan transaksi ke Rp30.000, periksa, lalu simpan. Detail transaksi menampilkan kedua potongan baru dan bersih Rp6.000. Stok Basreng bertambah satu dalam satu mutasi koreksi.

| Referensi tampilan | Desktop 1280 px | HP 390 px |
| --- | --- | --- |
| Penjualan | [Ubah](docs/fs-07-koreksi-transaksi/penjualan-ubah-1280.png), [Periksa](docs/fs-07-koreksi-transaksi/penjualan-periksa-1280.png), [Selesai](docs/fs-07-koreksi-transaksi/penjualan-selesai-1280.png) | [Ubah](docs/fs-07-koreksi-transaksi/penjualan-ubah-390.png), [Periksa](docs/fs-07-koreksi-transaksi/penjualan-periksa-390.png), [Selesai](docs/fs-07-koreksi-transaksi/penjualan-selesai-390.png) |
| Barang masuk | [Ubah](docs/fs-07-koreksi-transaksi/barang-masuk-ubah-1280.png), [Periksa](docs/fs-07-koreksi-transaksi/barang-masuk-periksa-1280.png), [Selesai](docs/fs-07-koreksi-transaksi/barang-masuk-selesai-1280.png) | [Ubah](docs/fs-07-koreksi-transaksi/barang-masuk-ubah-390.png), [Periksa](docs/fs-07-koreksi-transaksi/barang-masuk-periksa-390.png), [Selesai](docs/fs-07-koreksi-transaksi/barang-masuk-selesai-390.png) |
| Potongan nominal | [Item](docs/fs-07-koreksi-transaksi/potongan-item-1280.png), [Transaksi](docs/fs-07-koreksi-transaksi/potongan-transaksi-1280.png) | [Item](docs/fs-07-koreksi-transaksi/potongan-item-390.png), [Transaksi](docs/fs-07-koreksi-transaksi/potongan-transaksi-390.png) |
| Validasi dan pemulihan | [Jumlah](docs/fs-07-koreksi-transaksi/jumlah-tidak-valid-1280.png), [Stok](docs/fs-07-koreksi-transaksi/stok-tidak-cukup-1280.png), [Periksa ulang](docs/fs-07-koreksi-transaksi/periksa-ulang-1280.png), [Revisi](docs/fs-07-koreksi-transaksi/revisi-berubah-1280.png) | [Jumlah](docs/fs-07-koreksi-transaksi/jumlah-tidak-valid-390.png), [Stok](docs/fs-07-koreksi-transaksi/stok-tidak-cukup-390.png), [Periksa ulang](docs/fs-07-koreksi-transaksi/periksa-ulang-390.png), [Revisi](docs/fs-07-koreksi-transaksi/revisi-berubah-390.png) |

## Demo FS-07 · Rekap & Cetak

1. Buka **Rekap Penjualan** dan pilih tanggal penjualan. Sebelum koreksi, hasilnya **1 transaksi**, penjualan bersih **Rp85.500**, modal **Rp76.000**, dan laba **Rp9.500**. **Lihat transaksi** membawa periode yang sama dan filter Penjualan ke Riwayat.
2. Setelah koreksi **5 → 4**, muat ulang periode yang sama. Rekap dari `GET /reports/sales-summary` menampilkan **1 transaksi**, penjualan **Rp72.900**, modal **Rp65.000**, dan laba **Rp7.900**. Nilai produk **Rp45.900 + Rp27.000** sesuai dengan total.
3. Pilih **Cetak rekap**. Pratinjau A4 memakai periode dan angka yang sedang ditinjau. Pilih **Cetak** untuk membuka dialog sistem atau menyimpan PDF. Di rentang tanpa penjualan, rekap menampilkan **0 transaksi** dan **Rp0**. Pratinjau tetap dapat dicetak.

| Referensi tampilan | Desktop 1280 px | HP 390 px |
| --- | --- | --- |
| Rentang terisi | [Rekap](docs/fs-07-rekap-cetak/rekap-terisi-1280.png) | [Rekap](docs/fs-07-rekap-cetak/rekap-terisi-390.png) |
| Rentang kosong | [Rekap](docs/fs-07-rekap-cetak/rekap-kosong-1280.png) | [Rekap](docs/fs-07-rekap-cetak/rekap-kosong-390.png), [Pratinjau](docs/fs-07-rekap-cetak/pratinjau-kosong-390.png) |
| Pratinjau A4 | [Terisi](docs/fs-07-rekap-cetak/pratinjau-1280.png), [Banyak halaman](docs/fs-07-rekap-cetak/pratinjau-panjang-1280.png) | [Terisi](docs/fs-07-rekap-cetak/pratinjau-390.png) |
| Hasil koreksi `TRX-025` | [Rekap](docs/fs-07-rekap-cetak/rekap-setelah-koreksi-1280.png) | |

Contoh laporan panjang memakai 84 baris data uji untuk menghasilkan empat halaman A4. Paginasi menjaga setiap baris tetap utuh sehingga satu baris harus muat dalam area tabel satu halaman. [PDF hasil verifikasi](docs/fs-07-rekap-cetak/rekap-panjang-a4.pdf)

## Demo FS-10

1. Jalankan `npm run build` dan `npm run start` dari `apps/web`. Masuk ke dashboard, buka **Produk & Stok** lalu **Kelola pilihan produk**.
2. Tambah kategori **Biskuit** dan satuan **dus**. Coba tambah ` DUS ` untuk melihat validasi nama duplikat. Ubah nama dan hapus pilihan dengan 0 produk. Pilihan yang sedang dipakai memiliki ikon gembok dan aksi nonaktif.
3. Keluar lalu masuk lagi. Buka **Tambah produk** dan pilih kategori **Biskuit** serta satuan baru. Setelah produk disimpan, kedua pilihan terkunci.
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
