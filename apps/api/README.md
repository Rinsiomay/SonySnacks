# apps/api

Backend Express Sony Snack. Isi saat ini: database (tugas FS-01) berupa skema Prisma dari `docs/erd.md`, migrasi, dan seed sementara; katalog publik (FS-02); serta login, sesi, dan dashboard privat (FS-03). Endpoint berikutnya menyusul di FS-04 dan seterusnya.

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
npm test                      # cek constraint, seed, katalog publik, dan login
```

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


## Skrip

| Skrip | Fungsi |
|---|---|
| `db:deploy` | Terapkan migrasi yang ada ke database. |
| `db:migrate` | Buat migrasi baru dari perubahan `schema.prisma` (hanya setelah ERD disetujui ketua tim). |
| `db:generate` | Buat ulang Prisma Client. |
| `db:seed` | Kosongkan semua tabel lalu isi data sementara. |
| `db:reset` | Hapus database, terapkan ulang migrasi, lalu seed. |
| `test` | Tes constraint database, seed, katalog publik, dan login (`node:test`). |
| `start` | Jalankan server produksi (node src/server.js). |
| `dev` | Jalankan server mode pengembangan (nodemon, restart otomatis saat file berubah). |


## Isi skema

- `prisma/schema.prisma`: 12 tabel ERD v1. Nama tabel, kolom, dan nilai enum di database sama persis dengan ERD. Di kode JavaScript, Prisma memakai camelCase (`purchase_price` jadi `purchasePrice`).
- `prisma/migrations/*_init/migration.sql`: SQL hasil Prisma, ditambah bagian manual di akhir file untuk aturan `docs/kontrak-api.md` §10 yang tidak bisa ditulis di Prisma:
  - CHECK: stok, harga, dan jumlah tidak negatif, satuan `pak`/`toples`/`bal`, field per jenis transaksi, format nomor `TRX-###`/`BM-###`, batas diskon, revisi naik tepat satu, saldo mutasi sesuai arah dan jumlah, status perkiraan.
  - Unique nama produk dan mitra tanpa beda kapital dan spasi (`lower(btrim(name))`).
  - Unique parsial: paling banyak satu mutasi awal per item.
  - Trigger: `stock_movements` hanya boleh ditambahkan.

  Saat membuat migrasi baru, Prisma tidak menghapus bagian manual ini. Jangan hapus juga secara manual.
- `prisma/seed.js`: satu admin, lima produk contoh (Basreng dan Kerupuk mengikuti fixture TRX-025, satu produk tanpa harga normal, satu produk berstok 0), dua mitra dummy beserta harga acuan, dan stok awal sebagai transaksi barang masuk `opening_stock` lengkap dengan item dan mutasinya. Tidak ada data identitas toko atau sales.
- `src/db.js`: `createPrisma()` untuk membuka koneksi Prisma.

## Yang belum ada di database dan menjadi tugas aplikasi

- Aturan antara header dan item transaksi, misalnya item barang masuk tidak punya harga jual. Aturan ini divalidasi di kode simpan transaksi, di dalam transaksi database yang sama.
- Pembuatan SKU, kode mitra, dan nomor transaksi. Seed memakai `SKU-0001`, `MTR-0001`, dan `BM-001` sebagai contoh. Format final ditentukan di FS-04 sampai FS-06.
