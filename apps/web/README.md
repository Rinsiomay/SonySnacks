# Web Sony Snack

Jalankan perintah berikut dari root repo. Tim memakai Node.js 24.

```sh
cd apps/web
npm ci
npm run dev
```

Buka [localhost:3000](http://localhost:3000) untuk melihat halaman awal Next.js. Halaman awal ini bisa dijalankan tanpa API atau database.

```sh
npm run lint
npm run build
```

## Demo FS-03

1. Buka `/dashboard` di jendela privat. Halaman akan mengarahkan ke `/login`.
2. Tekan **Masuk** dengan isian kosong untuk melihat pesan validasi. Isi **Username** dan **Kata sandi** dengan nilai contoh apa pun, lalu tekan **Masuk**. Dashboard akan terbuka dan tetap terbuka setelah dimuat ulang.
3. Pada desktop, buka menu **Admin gudang** di sidebar. Pada HP, buka **Menu** di navigasi bawah. Tekan **Keluar**. Membuka `/dashboard` kembali akan mengarahkan ke `/login`.

Sesi demo dipusatkan di `src/lib/session.ts`. Identitas admin memakai `id` (UUID), `username`, `name`, dan `role` (`admin`) sesuai kontrak auth v1. Form masuk dan keluar berjalan lewat aksi server Next.js di frontend. Pengujian integrasi dari layar sampai API menunggu endpoint auth FS-03 bagian API.

Dashboard membaca ringkasan dan aktivitas dari `getDashboardOverview()` di `src/lib/dashboard.ts`. Data mock mengikuti kontrak `GET /dashboard/overview` dengan angka nol dan daftar transaksi kosong. Periode mengikuti default kontrak, dari awal bulan sampai hari ini di zona `Asia/Jakarta`. Pintasan Catat penjualan, Barang masuk, dan Tambah produk serta tautan Analitik dan Riwayat tampil dalam keadaan nonaktif sampai halaman tujuan tersedia. Saat endpoint siap, ganti isi fungsi di modul ini untuk mengambil data asli.

Screenshot build produksi: login [1280 px](docs/fs-03/login-1280.png) dan [390 px](docs/fs-03/login-390.png), dashboard [1280 px](docs/fs-03/dashboard-1280.png) dan [390 px](docs/fs-03/dashboard-390.png).

## Demo FS-04

1. Masuk dengan sesi demo, lalu pilih **Produk & Stok** di sidebar desktop atau **Stok** di navigasi HP.
2. Cari `pisang` atau pilih kategori **Keripik** untuk menyaring daftar. Gunakan kata kunci `keripik mangga` untuk melihat hasil kosong. **Hapus pencarian** mengosongkan kata kunci dan mempertahankan kategori.
3. Gunakan `/dashboard/produk?page_size=2` untuk memeriksa paginasi dengan tiga produk demo. Coba **Sebelumnya**, **Berikutnya**, dan tombol nomor di desktop. Buka **Ke halaman** di desktop atau **Halaman 1 dari 2** di HP, lalu masukkan **2** dan pilih **Buka**. Angka di luar rentang memunculkan pesan pada kolom nomor halaman.
4. Buka Detail **Keripik Pisang**. Penjualan `TRX-024` tampil sebagai satu baris `−4 pak` setelah koreksi jumlah dari 5 menjadi 4. Buka **Kacang Bawang** untuk melihat stok nol dan riwayat kosong. Tautan **Produk & Stok** di Detail mengembalikan pencarian, kategori, dan halaman sebelumnya.

`src/lib/products.ts` menyediakan mock daftar produk dan opsi, Detail Produk, riwayat transaksi per produk, dan mutasi stok. Daftar dan Detail menampilkan foto produk bila tersedia. Tombol **Tambah produk** membuka wizard. Edit, barang masuk, penjualan, dan detail transaksi menunggu layar tujuan masing-masing. Akses ke mutasi stok menunggu keputusan Q-06.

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
