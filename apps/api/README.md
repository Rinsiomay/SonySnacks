# apps/api

Backend Express Sony Snack. Isi saat ini: database (tugas FS-01) berupa skema Prisma dari `docs/erd.md`, migrasi, dan seed sementara; katalog publik (FS-02); login, sesi, dan dashboard privat (FS-03); produk, foto produk, barang masuk, dan mutasi stok (FS-04); serta pilihan produk dan penyesuaian stok (FS-10). Endpoint berikutnya menyusul di FS-05 dan seterusnya.


## Kebutuhan

- Node.js 20.19 atau lebih baru (tim memakai 24).
- PostgreSQL lokal yang sudah jalan (dites dengan PostgreSQL 19). Database `sonysnacks` dibuat sendiri, atau dibuat otomatis oleh `npm run db:migrate`.

## Menyiapkan database

```bash
cd apps/api
npm install
cp .env.example .env          # lalu isi DATABASE_URL dan SEED_ADMIN_PASSWORD
npm run db:deploy             # terapkan migrasi
npm run db:generate           # buat Prisma Client
npm run db:seed               # isi data sementara
npm test                      # cek constraint, seed, katalog publik, login, produk, pilihan produk, penyesuaian stok
```

Setelah menarik perubahan yang membawa migrasi baru (misalnya FS-10), jalankan lagi `npm run db:deploy` lalu `npm run db:generate` sebelum `npm test` atau menjalankan server.

Login dashboard memakai username `admin` dan kata sandi dari `SEED_ADMIN_PASSWORD`.

**Perhatian:** `npm run db:seed` dan `npm test` mengosongkan semua tabel di database yang ditunjuk `DATABASE_URL`. Jangan arahkan ke database yang berisi data asli.

## Menjalankan server

```bash
cd apps/api
npm run start    # mode biasa: node src/server.js
npm run dev      # mode pengembangan: nodemon, restart saat file berubah
```

Server berjalan di `http://localhost:3000/api/v1` (port bisa diatur lewat `PORT` di `.env`, default 3000).

## Endpoint FS-03

| Method | Route | Keterangan |
|---|---|---|
| `POST` | `/auth/login` | Body `username`, `password`. `200` + cookie sesi; `401 INVALID_CREDENTIALS`, `403 FORBIDDEN` bila Origin asing, `429 RATE_LIMITED` setelah 5 kegagalan/15 menit. |
| `GET` | `/auth/me` | Identitas dari sesi; `401 AUTH_REQUIRED` tanpa sesi sah. |
| `POST` | `/auth/logout` | `204`, mencabut sesi dan menghapus cookie. |
| `GET` | `/dashboard/overview` | Privat. `from`/`to` opsional (default awal bulan sampai hari ini, zona Asia/Jakarta). |

Cookie sesi bernama `sonysnacks_session`, `HttpOnly`, `SameSite=Lax`, `Secure` di produksi, berlaku 24 jam. Token acak disimpan sebagai hash SHA-256 di `auth_sessions`; tidak ada JWT dan tidak ada kata sandi di cookie. Semua endpoint privat mengirim `Cache-Control: no-store`.

## Endpoint FS-04

Semua endpoint di bawah wajib sesi (`401 AUTH_REQUIRED`) kecuali `GET /uploads/products/{file}`, yang publik. Endpoint yang mengubah data menolak Origin asing (`403 FORBIDDEN`). Body divalidasi Joi; isian tidak valid mendapat `422 VALIDATION_ERROR`.

| Method | Route | Keterangan |
|---|---|---|
| `GET` | `/products` | Daftar produk **aktif** urut nama, plus `options.categories` dan `options.units` untuk filter dan form (tetap dikirim walau hasil kosong). Query: `q?`, `category?`, paginasi `page`/`page_size`. |
| `POST` | `/products/photo-uploads` | `multipart/form-data`, field `file` (JPEG/PNG/WebP, maksimal 5 MiB). `201 { upload_id, expires_at }`. Unggahan sementara milik sesi pengguna, berlaku 24 jam. |
| `POST` | `/products` | Header `Idempotency-Key` (UUID) wajib. Body `name`, `category`, `unit`, `opening_stock`, `purchase_price`, `normal_sale_price?`, `description?`, `photo_upload_id?`. `201 { product, opening_transaction_id }`; `opening_transaction_id` bernilai `null` bila `opening_stock` 0. `409 DUPLICATE_NAME`; `422 VALIDATION_ERROR` untuk pilihan di luar daftar/isi salah; `400 INVALID_REQUEST` tanpa key; `422 IDEMPOTENCY_KEY_REUSED`. |
| `GET` | `/products/{id}` | Detail `Product`. Produk nonaktif tetap terbaca `200` di endpoint privat. |
| `PATCH` | `/products/{id}` | Sebagian dari `name`, `category`, `description`, `purchase_price`, `normal_sale_price`, `photo_upload_id` (`null` menghapus foto). `200` dengan `Product` terbaru. `unit` dan `stock` ditolak `422`: stok hanya berubah lewat barang masuk, penjualan, atau penyesuaian. `409 DUPLICATE_NAME`. |
| `GET` | `/products/{id}/stock-movements` | Audit mutasi urut `sequence` terbaru. Tiap baris memuat `movement_id`, `sequence` (string integer), `transaction_id`, `transaction_number`, `correction_id \| null`, `direction`, `quantity`, `stock_before`, `stock_after`, `created_at`. |
| `POST` | `/stock-in` | Header `Idempotency-Key` (UUID) wajib. Body `product_id`, `quantity`, `transaction_date`, `note?`. `201` dengan `TransactionDetail` jenis `barang_masuk`, `source=pabrik`, memuat stok sebelum/sesudah yang benar-benar dibukukan. `404 NOT_FOUND` bila produk tidak ada atau nonaktif; `422` untuk tanggal di masa depan/format salah; `400 INVALID_REQUEST` tanpa key. |
| `GET` | `/uploads/products/{file}` | Publik tanpa sesi. Hanya melayani nama berkas `uuid.(jpg\|png\|webp)`; nama lain mendapat `404`. |

- `purchase_price` dan `normal_sale_price` dikirim sebagai string rupiah (`"8000"` atau `"8.000"`); server menyimpan digitnya sebagai integer.
- `category` dan `unit` harus ada di daftar pilihan tersimpan; nilai di luar daftar mendapat `422 VALIDATION_ERROR` pada `errors[]` field terkait. Kode simpan mengunci baris pilihan `FOR SHARE` di transaksi yang sama supaya tidak berbalapan dengan ubah nama atau hapus pilihan.
- `opening_stock > 0` membuat transaksi barang masuk `source=opening_stock` pada tanggal pembuatan (zona usaha) dengan satu item dan satu mutasi masuk `0 → opening_stock`, semuanya atomik bersama produk. `opening_stock = 0` tidak membuat transaksi apa pun.
- Foto disimpan di `uploads/products/` dengan metadata di `uploads/meta/`; keduanya diabaikan git lewat `apps/api/.gitignore`. `photo_url` selalu berbentuk `/api/v1/uploads/products/{file}` dan baru tampil publik setelah dipakai produk aktif.


## Endpoint FS-10

Semua endpoint di bawah wajib sesi (`401 AUTH_REQUIRED`), dan endpoint yang mengubah data menolak Origin asing (`403 FORBIDDEN`). Body divalidasi Joi; isian tidak valid mendapat `422 VALIDATION_ERROR`.

| Method | Route | Keterangan |
|---|---|---|
| `GET` | `/product-categories` | Daftar `{ name, product_count }` urut nama, format daftar kontrak §1: `{ data, page, page_size, total }` (`page` default 1, `page_size` default 20, maks 100). |
| `POST` | `/product-categories` | Body `name` (1–50 karakter, di-trim). `201 { name }`; `409 DUPLICATE_NAME` bila sama setelah trim tanpa beda kapital. |
| `PATCH` | `/product-categories/{name}` | Body `name` baru. `200 { name }`; `404 NOT_FOUND`; `409 OPTION_IN_USE` bila dipakai produk; `409 DUPLICATE_NAME`. |
| `DELETE` | `/product-categories/{name}` | `204`; `404 NOT_FOUND`; `409 OPTION_IN_USE` bila dipakai produk. |
| `GET` | `/product-units` | Sama seperti kategori. |
| `POST` | `/product-units` | Body `name` (1–10 karakter). Sama seperti kategori. |
| `PATCH` | `/product-units/{name}` | Sama seperti kategori. |
| `DELETE` | `/product-units/{name}` | Sama seperti kategori. |
| `POST` | `/products/{id}/stock-adjustments` | Header `Idempotency-Key` (UUID) wajib. Body `counted_stock`, `reason`, `expected_stock_before`, `note?`. `201` dengan `TransactionDetail` jenis `penyesuaian_stok`; `400 INVALID_REQUEST` tanpa key; `404 NOT_FOUND` bila produk tidak ada atau nonaktif; `409 PREVIEW_CHANGED`; `422 NO_CHANGES`; `422 IDEMPOTENCY_KEY_REUSED`. |

- `{name}` di path adalah nama tersimpan persis (di-encode URL, misalnya `Biskuit%20Kering`). `product_count` menghitung semua produk, aktif maupun arsip, yang memakai nama itu setelah trim tanpa beda kapital. Selama `product_count > 0`, pilihan tidak bisa diubah namanya atau dihapus.
- `reason` bernilai `selisih_hitung_fisik`, `pecah_kemasan`, `rusak`, atau `kedaluwarsa`. Server menyimpan satu transaksi bernomor `PS-###` berurutan, satu item sebesar selisih mutlak, dan satu mutasi (`in` bila stok naik, `out` bila turun). Stok produk menjadi `counted_stock`. Transaksi lama tidak diubah.
- Produk nonaktif (`active = false`) diperlakukan sama seperti produk tidak ada: ditolak `404 NOT_FOUND` tanpa menulis apa pun.
- Bila stok tercatat sudah berbeda dari `expected_stock_before`, simpan ditolak `409 PREVIEW_CHANGED` tanpa menulis apa pun. Stok terbaru ada di `errors[0].current_stock`. Pengelola memeriksa ulang lalu menyimpan dengan key baru.
- Key dan isian yang sama dalam 24 jam mengulang respons sukses yang tersimpan, tanpa membuat transaksi kedua. Key yang sama dengan isian lain mendapat `422 IDEMPOTENCY_KEY_REUSED`.


## Skrip

| Skrip | Fungsi |
|---|---|
| `db:deploy` | Terapkan migrasi yang ada ke database. |
| `db:migrate` | Buat migrasi baru dari perubahan `schema.prisma` (hanya setelah ERD disetujui ketua tim). |
| `db:generate` | Buat ulang Prisma Client. |
| `db:seed` | Kosongkan semua tabel lalu isi data sementara. |
| `db:reset` | Hapus database, terapkan ulang migrasi, lalu seed. |
| `test` | Tes constraint database, seed, katalog publik, login, produk, pilihan produk, dan penyesuaian stok (`node:test`). |
| `start` | Jalankan server produksi (node src/server.js). |
| `dev` | Jalankan server mode pengembangan (nodemon, restart otomatis saat file berubah). |


## Isi skema

- `prisma/schema.prisma`: 14 tabel ERD (12 tabel awal ditambah `product_categories` dan `product_units` dari FS-10). Nama tabel, kolom, dan nilai enum di database sama persis dengan ERD. Di kode JavaScript, Prisma memakai camelCase (`purchase_price` jadi `purchasePrice`).
- `prisma/migrations/*_init/migration.sql`: SQL hasil Prisma, ditambah bagian manual di akhir file untuk aturan `docs/kontrak-api.md` §10 yang tidak bisa ditulis di Prisma:
  - CHECK: stok, harga, dan jumlah tidak negatif, field per jenis transaksi, format nomor `TRX-###`/`BM-###`, batas diskon, revisi naik tepat satu, saldo mutasi sesuai arah dan jumlah, status perkiraan.
  - Unique nama produk dan mitra tanpa beda kapital dan spasi (`lower(btrim(name))`).
  - Unique parsial: paling banyak satu mutasi awal per item.
  - Trigger: `stock_movements` hanya boleh ditambahkan.

- Migrasi FS-10 terdiri dari dua file. `*_fs10_enum_penyesuaian_stok` hanya menambah nilai enum `penyesuaian_stok` dan enum `adjustment_reason`, karena PostgreSQL menolak memakai nilai enum baru di transaksi yang sama dengan penambahannya. `*_fs10_pilihan_produk_penyesuaian_stok` berisi sisanya, ditambah bagian manual:
  - CHECK satuan tetap `products_unit_check` dan `transaction_items_unit_check` dilepas. Daftar satuan dan kategori kini tersimpan di `product_units` dan `product_categories`, dijaga API (tanpa FK).
  - Nama pilihan tidak boleh kosong dan unik tanpa beda kapital dan spasi.
  - `transactions_number_check` dan `transactions_type_fields_check` ditulis ulang: jenis `penyesuaian_stok` wajib bernomor `PS-###` dan punya `adjustment_reason`, tanpa asal barang, pembeli, atau diskon. Jenis lain wajib `adjustment_reason` kosong.
  - Isi awal: satuan `pak`, `toples`, `bal`, ditambah satuan dan kategori yang sudah dipakai produk saat migrasi berjalan, supaya produk lama tetap valid. Database baru mulai dengan daftar kategori kosong; seed mengisinya.

  Saat membuat migrasi baru, Prisma tidak menghapus bagian manual di migrasi awal maupun migrasi FS-10. Jangan hapus juga secara manual.
- `prisma/seed.js`: satu admin, lima produk contoh (Basreng dan Kerupuk mengikuti fixture TRX-025, satu produk tanpa harga normal, satu produk berstok 0), dua mitra dummy beserta harga acuan, stok awal sebagai transaksi barang masuk `opening_stock` lengkap dengan item dan mutasinya, serta daftar pilihan produk (satuan `pak`/`toples`/`bal` dan kategori yang dipakai produk contoh). Tidak ada data identitas toko atau sales.
- `src/db.js`: `createPrisma()` untuk membuka koneksi Prisma.

## Yang belum ada di database dan menjadi tugas aplikasi

- Aturan antara header dan item transaksi, misalnya item barang masuk tidak punya harga jual. Aturan ini divalidasi di kode simpan transaksi, di dalam transaksi database yang sama.
- Pembuatan SKU, kode mitra, dan nomor transaksi. Seed memakai `SKU-0001`, `MTR-0001`, dan `BM-001` sebagai contoh. Format final ditentukan di FS-04 sampai FS-06. Nomor penyesuaian stok sudah final: `PS-###` berurutan (FS-10).
- Validasi `category` dan `unit` terhadap daftar pilihan saat `POST/PATCH /products` (FS-04). Kode simpan produk perlu mengunci baris pilihan `FOR SHARE` di transaksi yang sama supaya tidak berbalapan dengan ubah nama atau hapus pilihan.
- Riwayat penyesuaian per produk (`GET /transactions?product_id`, `GET /products/{id}/stock-movements`) datang bersama FS-04/FS-07. Untuk sekarang penyesuaian sudah tampil di `recent_transactions` pada `GET /dashboard/overview`.
- Pembuatan kode mitra. Seed memakai `MTR-0001` sebagai contoh. Nomor produk `SKU-####` dan barang masuk `BM-###` sudah final dan dibuat server (FS-04); nomor penyesuaian stok `PS-###` berurutan (FS-10). Nomor transaksi penjualan menyusul di FS-06.
- Riwayat transaksi per produk (`GET /transactions?product_id`) datang bersama FS-07. Ledger per mutasi sudah tersedia lewat `GET /products/{id}/stock-movements` (FS-04), dan penyesuaian sudah tampil di `recent_transactions` pada `GET /dashboard/overview`.

