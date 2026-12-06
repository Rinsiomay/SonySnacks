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

`src/lib/products.ts` menyediakan mock daftar produk dan opsi, Detail Produk, riwayat transaksi per produk, dan mutasi stok. Detail menyediakan tempat untuk foto opsional. Tombol tambah, edit, barang masuk, penjualan, dan detail transaksi menunggu layar tujuan masing-masing. Akses ke mutasi stok menunggu keputusan Q-06.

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
