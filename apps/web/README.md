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
