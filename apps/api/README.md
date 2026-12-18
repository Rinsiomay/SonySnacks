# apps/api

Backend Express Sony Snack. Isi saat ini: database (tugas FS-01) berupa skema Prisma dari `docs/erd.md`, migrasi, dan seed sementara; katalog publik dan profil usaha publik (FS-02); login, sesi, dan dashboard privat (FS-03); produk, arsip produk, foto produk, barang masuk, dan mutasi stok (FS-04); mitra dan harga acuan (FS-05); pilihan produk dan penyesuaian stok (FS-10); skrip impor histori dan perkiraan dari Data Science dan endpoint tren-perkiraan `GET /analytics/trends-forecast` (FS-11); serta gerbang webhook bot WhatsApp (FS-08; Kapso resmi dinyatakan tidak dapat dipakai pada 15 Desember 2026, WAHA jalur produksi lewat POST /webhooks/waha, tugas H-05) dengan penjualan dan barang masuk lewat bot; catat penjualan dengan diskon dua tingkat dan laba (FS-06); serta riwayat transaksi, koreksi jumlah, dan rekap penjualan (FS-07).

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
npm test                      # cek constraint, seed, katalog publik, login, produk, pilihan produk, penyesuaian stok, impor, tren dan perkiraan, zona sesi database, webhook WhatsApp
```

Setelah menarik perubahan yang membawa migrasi baru (misalnya FS-10), jalankan lagi `npm run db:deploy` lalu `npm run db:generate` sebelum `npm test` atau menjalankan server.

Login dashboard memakai username `admin` dan kata sandi dari `SEED_ADMIN_PASSWORD`.

**Perhatian:** `npm run db:seed` dan `npm test` mengosongkan semua tabel di database yang ditunjuk `DATABASE_URL`, termasuk `historical_daily_revenue` dan `revenue_forecasts`. Jangan arahkan ke database yang berisi data asli. Setelah seed atau tes, jalankan lagi impor di bawah bila data histori dan perkiraan dibutuhkan.

### Zona waktu sesi database

`createPrisma()` di `src/db.js` membuka setiap koneksi dengan zona sesi `UTC` (`-c TimeZone=UTC`). Aturan ini berlaku untuk seluruh apps/api: server, seed, skrip impor, dan tes (keputusan ketua tim 10 Des 2026). Alasannya, adapter Prisma untuk pg mengirim dan membaca `timestamptz` tanpa offset. Di server berzona lain, misalnya PostgreSQL lokal yang zonanya Asia/Bangkok, nilai yang ditulis Prisma akan terbaca bergeser oleh psql atau ai-service. Dengan sesi UTC, nilai yang ditulis dan dibaca lewat Prisma sama dengan yang dibaca di luar Prisma.

- Tanggal usaha tidak bergantung setelan ini. Kode menghitungnya eksplisit di zona `Asia/Jakarta`.
- Jangan menaruh parameter `options` di `DATABASE_URL`, karena nilai dari URL menimpa setelan zona sesi ini.

## Database bersama (Supabase)

Database bersama tim ada di Supabase region Singapura dan dipakai untuk integrasi antardivisi. Keputusan ketua tim 15 Desember 2026: database tetap Supabase, tidak pindah ke Cloud SQL; hosting produksi frontend di Vercel dan backend/bot/ai-service/WAHA di Google Cloud (tugas deploy H-05). Data API Supabase dimatikan, jadi akses hanya lewat koneksi PostgreSQL. Pemegangnya Ridho. README ini sengaja tidak memuat kata sandi, host, atau connection string.

| Pemakai | User database | Hak akses |
|---|---|---|
| `apps/api` | `api_app` | Baca dan tulis data, tanpa hak mengubah skema. |
| `apps/ai-service` dan tim data | `ai_readonly` | Hanya `SELECT`, tanpa akses ke `users`, `auth_sessions`, dan `idempotency_requests`. |
| `apps/web` | tidak ada | Web hanya memanggil `apps/api`, jadi tidak butuh akses database. |

Aturan main:

- Connection string diminta ke Ridho lewat DM. Jangan simpan di `.env`, di repo, atau di grup chat.
- Set `DATABASE_URL` hanya untuk satu sesi terminal, lalu hapus sesudah selesai (`Remove-Item Env:DATABASE_URL`). `dotenv` tidak menimpa variabel yang sudah diset.
- Jangan pernah menjalankan `npm test`, `npm run db:seed`, `npm run db:reset`, atau `prisma migrate dev` (`npm run db:migrate`) ke database bersama. Perintah itu mengosongkan tabel.
- Migrasi ke database bersama hanya lewat `npm run db:deploy` dari `main` yang sudah di-merge, dan dijalankan oleh Ridho.
- Tabel operasional berisi data dummy sampai go-live. Tabel `historical_daily_revenue` boleh berisi histori serahan Data Science.
- Impor ke database bersama wajib memakai `--allow-remote` (lihat [Ke database bersama](#ke-database-bersama-supabase)).

## Impor data Data Science (FS-11)

Dua skrip ini terpisah dari seed dan hanya menulis ke tabelnya sendiri. Keduanya memvalidasi seluruh berkas dulu: satu baris salah berarti tidak ada yang ditulis, dan kesalahannya dicetak dengan nomor baris (CSV) atau indeks `forecasts[i]` (JSON). Keduanya menolak `DATABASE_URL` yang bukan `localhost`/`127.0.0.1`/`::1`, kecuali diberi `--allow-remote`. Path `--file` relatif terhadap `apps/api`.

### Histori harian ke `historical_daily_revenue`

```bash
cd apps/api
npm run db:import-history                          # default: ../../data-science/hasil/handoff/historical_daily_revenue.csv
npm run db:import-history -- --file <berkas.csv>   # berkas lain dengan header yang sama
```

- Header wajib `date,revenue,source,revenue_definition,is_dummy`. `is_dummy` boleh `False`/`false`/`True`/`true` (CSV serahan DS memakai `False`). Sel kosong ditolak, karena semua kolom wajib terisi.
- Sumber aktif diatur `HISTORICAL_ACTIVE_SOURCE` di `.env`, default `sony_buku_v1`. Semua baris berkas wajib memakai label itu.
- Pola ganti sumber (Q-04, ditambah 9 Des 2026): dalam satu transaksi, baris label lain dihapus, lalu baris berkas di-upsert pada unik `(date, source)`. Tanggal label aktif yang tidak ada di berkas ikut dihapus. Hasilnya tabel sama persis dengan berkas dan satu sumber per hari. Aman dijalankan ulang.
- Saat DS menerbitkan versi baru (misalnya `sony_buku_v2`), ubah `HISTORICAL_ACTIVE_SOURCE`, lalu jalankan impor dengan `--file` berkas versi baru.
- Sebelum commit transaksi, skrip mencocokkan jumlah baris, total pendapatan, dan tanggal awal/akhir di tabel dengan berkas. Untuk serahan `sony_buku_v1` hasilnya 857 baris, total 6774060500, 2023-07-31 s.d. 2026-10-25. Bila tidak cocok, transaksi dibatalkan.

### Perkiraan ke `revenue_forecasts`

```bash
cd apps/api
npm run db:import-forecast -- --file <perkiraan.json>
```

- Berkas adalah keluaran `data-science/scripts/predict_forecast.py --as-of <hari ini> --output perkiraan.json`: `{ as_of_date, forecasts: [ { horizon, period_from, period_to, revenue, status, method, reason, updated_at } ] }`. Jadwal impornya mengikuti Q-05: tiap Minggu 23:30 WIB dan akhir bulan.
- `period_from`/`period_to` wajib minggu kalender (Senin–Minggu) dan bulan kalender sesudah `as_of_date`. `as_of_date` tidak boleh di masa depan dan paling lama 7 hari sebelum hari ini (Asia/Jakarta). Akibatnya contoh perkiraan di `data-science/hasil/handoff/` selalu tertolak; jangan impor contoh itu ke database bersama.
- `status` hanya `available` (wajib `revenue` >= 0 dan `method`) atau `insufficient_data` (wajib `revenue` dan `method` `null`, `reason` terisi). `not_configured` tidak disimpan, karena API menjawab `not_configured` bila belum ada baris. `method`/`reason` berupa string kosong disimpan sebagai `null`. `updated_at` diambil dari berkas.
- Tabel tidak punya unique key. Dalam satu transaksi, baris lama dengan `(horizon, period_from)` yang sama dihapus lalu diganti, jadi impor ulang tidak membuat baris ganda. Perkiraan periode lain tetap tersimpan.
- `--today YYYY-MM-DD` menggeser "hari ini" untuk tes lokal saja dan tidak bisa digabung dengan `--allow-remote`.

### Ke database bersama (Supabase)

Hanya setelah ketua tim setuju dan migrasi sudah diterapkan di sana (`db:deploy`). Ikuti aturan di [Database bersama (Supabase)](#database-bersama-supabase): `DATABASE_URL` hanya untuk satu sesi terminal, dan jangan pernah menjalankan `db:seed`, `db:reset`, atau `npm test` ke database bersama.

```powershell
cd apps/api
$env:DATABASE_URL = "<URL database bersama>"
npm run db:import-history -- --allow-remote
npm run db:import-forecast -- --file <perkiraan.json> --allow-remote
Remove-Item Env:DATABASE_URL
```

## Menjalankan server

```bash
cd apps/api
npm run start    # mode biasa: node src/server.js
npm run dev      # mode pengembangan: nodemon, restart saat file berubah
```

Server berjalan di `http://localhost:3000/api/v1` (port bisa diatur lewat `PORT` di `.env`, default 3000).

### Dokumentasi API (Swagger)

Buka `http://localhost:3000/api/v1/docs` untuk mencoba semua endpoint langsung dari browser. Spesifikasi
OpenAPI 3.1 mentahnya ada di `/api/v1/openapi.json`.

- Spesifikasi **dibangkitkan dari router dan validasi Joi yang dipasang** (`src/docs/openapi.js`). Path, method,
  parameter, body, auth, dan header `Idempotency-Key` selalu sama dengan kode. Yang ditulis tangan hanya
  ringkasan per route (`ROUTE_META`). `test/openapi.test.js` gagal bila ada route baru tanpa ringkasan.
- **Route privat:** jalankan `POST /auth/login` dari halaman Swagger lebih dulu. Cookie sesi lalu dipakai
  otomatis. Bila `ALLOWED_ORIGINS` diisi, tambahkan asal server ini (misalnya `http://localhost:3000`)
  supaya permintaan yang mengubah data tidak ditolak `403`.
- Bentuk respons lengkap tetap mengacu ke `docs/kontrak-api.md`.
- `API_DOCS` mengatur akses: `off` = tidak dipasang (404), `admin` = hanya sesi admin yang sah (401 tanpa sesi), `open` = terbuka. Kosong = `admin` bila `NODE_ENV=production`, selain itu `open`. Dibuktikan `test/docs-protection.test.js`.
- Layanan AI (FastAPI) punya Swagger sendiri di `/docs` milik `apps/ai-service`.

## Endpoint FS-02 (katalog publik)

Tanpa sesi. Hanya data publik: harga, stok, dan data mitra tidak pernah ikut (kontrak §2).

| Method | Route | Keterangan |
|---|---|---|
| `GET` | `/public/business-profile` | `name`, `address`, `maps_url`, `contact_name`, `whatsapp_number` dari env `PUBLIC_BUSINESS_NAME`, `PUBLIC_BUSINESS_ADDRESS`, `PUBLIC_BUSINESS_MAPS_URL`, `PUBLIC_CONTACT_NAME`, `PUBLIC_WHATSAPP_NUMBER`. `404 NOT_FOUND` bila salah satu kosong atau tidak sah (Maps wajib `https:`, nomor 8-15 digit tanpa awalan 0; spasi, `+`, dan strip dibuang). Web lalu menonaktifkan tombol WhatsApp dan Maps. |
| `GET` | `/public/products` | `PublicProduct[]` aktif urut nama, paginasi. |
| `GET` | `/public/products/{id}` | `PublicProduct` aktif, atau `404 NOT_FOUND`. |

Nilai alamat, URL Maps, dan nomor kontak yang sah masih menunggu Q-07 (PRD). Selama itu isi env dengan data uji yang ditandai, atau biarkan kosong.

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
| `GET` | `/products` | Daftar produk sesuai `status` urut nama: `active` (default) hanya produk aktif, `archived` hanya produk arsip, nilai lain `422 VALIDATION_ERROR`. Ditambah `options.categories` dan `options.units` untuk filter dan form (tetap dikirim walau hasil kosong). Query: `q?`, `category?`, `status?`, paginasi `page`/`page_size`. |
| `POST` | `/products/photo-uploads` | `multipart/form-data`, field `file` (JPEG/PNG/WebP, maksimal 5 MiB). `201 { upload_id, expires_at }`. Unggahan sementara milik sesi pengguna, berlaku 24 jam. |
| `POST` | `/products` | Header `Idempotency-Key` (UUID) wajib. Body `name`, `category`, `unit`, `opening_stock`, `purchase_price`, `normal_sale_price?`, `description?`, `photo_upload_id?`. `201 { product, opening_transaction_id }`; `opening_transaction_id` bernilai `null` bila `opening_stock` 0. `409 DUPLICATE_NAME`; `422 VALIDATION_ERROR` untuk pilihan di luar daftar/isi salah; `400 INVALID_REQUEST` tanpa key; `422 IDEMPOTENCY_KEY_REUSED`. |
| `GET` | `/products/{id}` | Detail `Product`. Produk arsip tetap terbaca `200` di endpoint privat. |
| `PATCH` | `/products/{id}` | Sebagian dari `name`, `category`, `description`, `purchase_price`, `normal_sale_price`, `photo_upload_id` (`null` menghapus foto). `200` dengan `Product` terbaru. `unit` dan `stock` ditolak `422`: stok hanya berubah lewat barang masuk, penjualan, atau penyesuaian. `409 DUPLICATE_NAME`. |
| `POST` | `/products/{id}/archive` | Tanpa body dan tanpa `Idempotency-Key`. Mengarsipkan produk: `200` dengan `Product` terbaru (`active: false`). Produk yang sudah arsip tetap `200` tanpa menulis apa pun. `404 NOT_FOUND` bila produk tidak ada. |
| `POST` | `/products/{id}/restore` | Tanpa body dan tanpa `Idempotency-Key`. Mengaktifkan kembali produk arsip: `200` dengan `Product` terbaru (`active: true`). Produk yang sudah aktif tetap `200` tanpa menulis apa pun. `404 NOT_FOUND` bila produk tidak ada. |
| `GET` | `/products/{id}/stock-movements` | Audit mutasi urut `sequence` terbaru. Tiap baris memuat `movement_id`, `sequence` (string integer), `transaction_id`, `transaction_number`, `correction_id \| null`, `direction`, `quantity`, `stock_before`, `stock_after`, `created_at`. |
| `POST` | `/stock-in` | Header `Idempotency-Key` (UUID) wajib. Body `items: [{ product_id, quantity }]` (minimal satu, produk unik), `transaction_date`, `note?`. Bentuk lama dengan `product_id` dan `quantity` di luar `items` ditolak. Seluruh item dibukukan sebagai satu transaksi atau tidak ada yang berubah. `201` dengan `TransactionDetail` jenis `barang_masuk`, `source=pabrik`, `item_count`, dan `items[]` berisi stok sebelum/sesudah yang benar-benar dibukukan. Produk dobel, tidak dikenal, atau arsip, jumlah yang tidak valid, dan stok yang melewati batas dibalas `422 VALIDATION_ERROR` dengan path `/items/{i}/product_id` atau `/items/{i}/quantity`; tanggal di masa depan dengan `/transaction_date`. `400 INVALID_REQUEST` tanpa key. |
| `GET` | `/uploads/products/{file}` | Publik tanpa sesi. Hanya melayani nama berkas `uuid.(jpg\|png\|webp)`; nama lain dan foto produk arsip mendapat `404`. |

- `purchase_price` dan `normal_sale_price` dikirim sebagai string rupiah (`"8000"` atau `"8.000"`); server menyimpan digitnya sebagai integer.
- `category` dan `unit` harus ada di daftar pilihan tersimpan; nilai di luar daftar mendapat `422 VALIDATION_ERROR` pada `errors[]` field terkait. Kode simpan mengunci baris pilihan `FOR SHARE` di transaksi yang sama supaya tidak berbalapan dengan ubah nama atau hapus pilihan.
- `opening_stock > 0` membuat transaksi barang masuk `source=opening_stock` pada tanggal pembuatan (zona usaha) dengan satu item dan satu mutasi masuk `0 → opening_stock`, semuanya atomik bersama produk. `opening_stock = 0` tidak membuat transaksi apa pun.
- Foto disimpan di `uploads/products/` dengan metadata di `uploads/meta/`; keduanya diabaikan git lewat `apps/api/.gitignore`. `photo_url` selalu berbentuk `/api/v1/uploads/products/{file}` dan hanya tampil publik selama dipakai produk aktif.
- Produk tidak pernah dihapus permanen; tidak ada `DELETE /products/{id}`. Arsip dan aktifkan kembali hanya mengubah `active` (dan `updated_at`): stok, SKU, foto, harga, harga acuan mitra, transaksi, dan mutasi tidak berubah. Nama produk arsip tetap ikut keunikan nama (`409 DUPLICATE_NAME`).


## Endpoint FS-05

Semua endpoint di bawah wajib sesi (`401 AUTH_REQUIRED`), dan endpoint yang mengubah data menolak Origin asing (`403 FORBIDDEN`). Body divalidasi Joi; isian tidak valid mendapat `422 VALIDATION_ERROR`.

| Method | Route | Keterangan |
|---|---|---|
| `GET` | `/partners` | Daftar mitra **aktif** urut nama (+ `id` pemecah seri). Query: `q?`, `type?` (`toko`/`sales`), paginasi `page`/`page_size`. |
| `POST` | `/partners` | Body `name`, `type` (`toko`/`sales`), `contact?`, `terms_note?`. Kode `MTR-####` dibuat server secara berurutan. `201` dengan `Partner`; `409 DUPLICATE_NAME` untuk nama kembar ternormalisasi. |
| `GET` | `/partners/{id}` | Detail `Partner` aktif; `404 NOT_FOUND` bila tidak ada atau nonaktif. |
| `PATCH` | `/partners/{id}` | Sebagian dari `name`, `type`, `contact`, `terms_note`. `200` dengan `Partner` terbaru; `""` atau `null` pada `contact`/`terms_note` menyimpannya sebagai `null`. `409 DUPLICATE_NAME`. |
| `GET` | `/partners/{id}/price-references` | Daftar harga acuan mitra urut nama produk (`product_id`, `name`, `unit`, `sale_price`, `updated_at`). Query: `product_id?`, paginasi. |
| `PATCH` | `/partners/{id}/price-references` | Body `{ items: [{ product_id, sale_price }] }`. Menyimpan batch secara atomik (`upsert`) dan mengembalikan `200 { items: [...] }`; acuan lain yang tidak dikirim tetap berlaku. Duplikat `product_id` dalam batch atau produk tidak tersedia mendapat `422 VALIDATION_ERROR`. |

Simpan harga acuan mengunci baris produk terkait (`FOR UPDATE`, urutan ID tetap) sesudah mitra, sama dengan simpan penjualan FS-06, supaya harga stabil selama penjualan disimpan (kontrak §6).

## Endpoint FS-06

Keduanya wajib sesi dan menolak Origin asing. Body `SaleDraft` (kontrak §6) divalidasi Joi: `transaction_date` sampai hari ini (WIB), `buyer` `{ type: "partner", partner_id }` atau `{ type: "direct", name? }`, `items[]` (`product_id`, `quantity`, `price_mode` `auto`/`normal`/`manual`, `sale_price` hanya untuk `manual`, `discount?`), `discount?`, `note?`. Potongan `{ type: "rp" | "persen", value }`; persen dikanonikkan (`"02.50"` → `"2.5"`).

| Method | Route | Keterangan |
|---|---|---|
| `POST` | `/sales/calculate-preview` | `200` dengan `preview_token`, `expires_at`, `buyer`, `transaction_date`, `items[]` (tanpa `id`/`original_stock_change`, `stock_change` proyeksi), `totals`, `warnings[]` (`NEGATIVE_PROFIT`, `ZERO_NET_SALES`). Tidak mengubah atau memesan stok. |
| `POST` | `/sales` | Field `SaleDraft` + `preview_token`, wajib `Idempotency-Key`. `201` dengan `TransactionDetail` jenis `penjualan` (kontrak §7), nomor `TRX-###`. |

- Urutan hitung (`src/utils/sale-calculation.js`): jumlah × harga jual → diskon item → diskon transaksi dari subtotal sesudah diskon item. Persen dibulatkan ke rupiah terdekat, setengah ke atas. Potongan transaksi dibagi proporsional ke subtotal item: bulat ke bawah, sisa rupiah ke pecahan terbesar, seri diurutkan `product_id`; basis nol berarti alokasi nol. `cost_of_goods` = jumlah × modal snapshot, `profit` = `net_sales − cost_of_goods`.
- Harga: `auto` memakai acuan mitra lalu harga normal, `normal` harga normal, `manual` memakai `sale_price`. Tanpa harga → `422 PRICE_REQUIRED` di `/items/{i}/sale_price`. Potongan melebihi basis atau persen > 100 → `422 DISCOUNT_EXCEEDS_BASE` di `/items/{i}/discount` atau `/discount` dengan `max_discount`. Produk dobel, produk tidak aktif, atau mitra tidak aktif → `422 VALIDATION_ERROR`. Stok kurang → `409 STOCK_INSUFFICIENT` dengan `available_quantity` (pratinjau dan simpan).
- Asumsi sementara Q-02 (kontrak §11): diskon diterima untuk pembeli mitra maupun langsung sampai 100%; bersih Rp0 atau laba negatif hanya menjadi peringatan.
- Token pratinjau berlaku 10 menit dan terikat admin, hash draft ternormalisasi, dan hash angka/proyeksi yang ditampilkan. Token disimpan di memori proses API (`src/utils/sale-preview.js`) karena ERD tidak punya tabel pratinjau. Restart proses atau lebih dari satu instance membuat token tidak dikenal; klien mendapat `409 PREVIEW_EXPIRED` lalu memeriksa ulang. Token dihapus setelah simpan berhasil.
- Simpan (`bookSale` di `src/controllers/sales.js`) berjalan dalam satu transaksi database: kunci idempotensi, ulang hasil tersimpan bila key + isian sama (walau token sudah kedaluwarsa), cek token (`409 PREVIEW_EXPIRED`), draft harus sama dengan pratinjau, kunci mitra (`FOR SHARE`) lalu produk (`FOR UPDATE`, urutan ID), hitung ulang dan bandingkan dengan pratinjau (`409 PREVIEW_CHANGED` untuk perubahan harga, stok, status aktif, atau draft; stok kurang tetap `409 STOCK_INSUFFICIENT`), nomor `TRX-###` di bawah advisory lock, transaksi + item + satu mutasi `out` per item, stok baru, dan hasil idempotensi.
- Dipakai ulang: `previewSale`/`bookSale` untuk bot (FS-08, `channel: "whatsapp"`, operasi `sales:whatsapp`, `requestKey` UUIDv5); fungsi murni `calculateSaleLine`, `calculateSale`, `allocateTransactionDiscount`, `discountAmount`, `discountError`, `saleWarnings` untuk koreksi (FS-07). Operasi idempotensi dashboard: `sales`.

## Endpoint FS-07

Semua endpoint di bawah wajib sesi (`401 AUTH_REQUIRED`), dan endpoint yang mengubah data (`POST`) menolak Origin asing (`403 FORBIDDEN`).

| Method | Route | Keterangan |
|---|---|---|
| `GET` | `/transactions` | Daftar `TransactionRow` dengan filter `from`, `to`, `type`, `product_id`, `partner_name`, paginasi (`page`, `page_size`), dan `matched_quantity` (kontrak §7). |
| `GET` | `/transactions/{id}` | `TransactionDetail` lengkap dengan mutasi stok awal & terbaru, diskon, total, dan `adjustment_reason` (kontrak §7). |
| `POST` | `/transactions/{id}/corrections/dry-run` | Pratinjau koreksi jumlah/diskon, validasi revisi & stok, dan terbitkan `preview_token` (kontrak §8). |
| `POST` | `/transactions/{id}/corrections/commit` | Wajib `Idempotency-Key` dan `preview_token`. Simpan koreksi secara atomik, buat `correction_logs` & `stock_movements`, naikkan `revision` (kontrak §8). |
| `GET` | `/reports/sales-summary` | Rekap `transaction_count`, `net_sales`, `cost_of_goods`, `profit`, dan `products[]` berdasarkan `from` dan `to` (kontrak §9). |

- Controller membaca hasil validasi Joi (`req.validatedBody`, `req.validatedParams`, `req.validatedQuery`), bukan `req.body` mentah. Jadi `revision`/`quantity` berbentuk string angka diterima, dan nominal diskon dengan titik ribuan (`"50.000"`) tersimpan Rp50.000.
- Commit koreksi mengunci `Idempotency-Key` lalu memeriksa hasil tersimpan di dalam transaksi database yang sama, seperti `POST /sales`. Kiriman ulang yang datang bersamaan dengan key dan body sama semuanya menerima `201` identik, bukan `409 REVISION_CONFLICT`.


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
| `POST` | `/products/{id}/stock-adjustments` | Header `Idempotency-Key` (UUID) wajib. Body `counted_stock`, `reason`, `expected_stock_before`, `note?`. `201` dengan `TransactionDetail` jenis `penyesuaian_stok`; `400 INVALID_REQUEST` tanpa key; `404 NOT_FOUND` bila produk tidak ada atau arsip; `409 PREVIEW_CHANGED`; `422 NO_CHANGES`; `422 IDEMPOTENCY_KEY_REUSED`. |

- `{name}` di path adalah nama tersimpan persis (di-encode URL, misalnya `Biskuit%20Kering`). `product_count` menghitung semua produk, aktif maupun arsip, yang memakai nama itu setelah trim tanpa beda kapital. Selama `product_count > 0`, pilihan tidak bisa diubah namanya atau dihapus.
- `reason` bernilai `selisih_hitung_fisik`, `pecah_kemasan`, `rusak`, atau `kedaluwarsa`. Server menyimpan satu transaksi bernomor `PS-###` berurutan, satu item sebesar selisih mutlak, dan satu mutasi (`in` bila stok naik, `out` bila turun). Stok produk menjadi `counted_stock`. Transaksi lama tidak diubah.
- Produk arsip (`active = false`) diperlakukan sama seperti produk tidak ada: ditolak `404 NOT_FOUND` tanpa menulis apa pun. Kiriman ulang penyesuaian yang sudah tersimpan sebelum produk diarsipkan tetap mengulang hasil semula.
- Bila stok tercatat sudah berbeda dari `expected_stock_before`, simpan ditolak `409 PREVIEW_CHANGED` tanpa menulis apa pun. Stok terbaru ada di `errors[0].current_stock`. Pengelola memeriksa ulang lalu menyimpan dengan key baru.
- Key dan isian yang sama dalam 24 jam mengulang respons sukses yang tersimpan, tanpa membuat transaksi kedua. Key yang sama dengan isian lain mendapat `422 IDEMPOTENCY_KEY_REUSED`.

## Endpoint FS-11

| Method | Route | Keterangan |
|---|---|---|
| `GET` | `/analytics/trends-forecast` | Privat (`401 AUTH_REQUIRED`, `Cache-Control: no-store`). Query wajib `from`, `to` (YYYY-MM-DD, inklusif) dan `group_by` = `day`/`week`/`month`. Respons `{ period, as_of, group_by, revenue, data_mode, series[], forecasts[] }` sesuai kontrak §9. |

- Validasi: parameter hilang, tanggal yang tidak ada, `group_by` lain, `from` sesudah `to` (path `/from`), atau lebih dari 366 kelompok (path `/to`) mendapat `422 VALIDATION_ERROR`. `to` boleh sesudah hari ini; hari yang belum terjadi tampil sebagai jeda.
- `as_of` adalah tanggal usaha hari ini (Asia/Jakarta). Kelompok `week` mulai Senin, `month` mulai tanggal 1, dan kelompok pertama/terakhir dipotong ke rentang.
- Satu sumber per hari:
  - hari sesudah `as_of`: tanpa cakupan;
  - mulai `OPERATIONAL_START_DATE`: penjualan bersih sesudah diskon item dan transaksi, sebelum modal, dari transaksi `penjualan` revisi berlaku; hari tanpa penjualan bernilai 0, kecuali tanggal di `OPERATIONAL_UNVERIFIED_DATES` yang tidak punya cakupan;
  - sebelumnya: baris `historical_daily_revenue` dengan `source = HISTORICAL_ACTIVE_SOURCE`, `is_dummy = false`, dan `revenue_definition = setelah_diskon`. Tanggal tanpa baris tidak punya cakupan.
- `series[].source` bernilai `historical`, `operational`, `combined` (kelompok berisi keduanya), `dummy`, atau `missing`. Satu hari tanpa cakupan membuat `revenue` kelompoknya `null` dengan `source = missing`, dan `revenue` rentang juga `null`.
- `forecasts[]` selalu berisi `week` lalu `month`. Nilainya dibaca dari `revenue_forecasts` (hasil `db:import-forecast`), tidak pernah dihitung saat diminta. Aturan pilih per horizon (kontrak §9, keputusan ketua tim 10 Des 2026):
  - Yang tampil adalah baris yang periodenya belum berakhir (`period_to` >= `as_of`), dipilih yang periodenya paling awal. Biasanya itu perkiraan minggu dan bulan berjalan dari impor terakhir. `from`/`to` mengikuti periode baris itu, dan baris `available` maupun `insufficient_data` dikembalikan apa adanya.
  - Bila beberapa baris punya periode yang sama, yang dipakai baris dengan `updated_at` terbaru, lalu `id` terbesar.
  - Bila tidak ada baris yang memenuhi, `from`/`to` adalah minggu dan bulan kalender sesudah `as_of` (periode yang akan diisi impor berikutnya). Statusnya mengikuti baris tersimpan terakhir horizon itu, yaitu periode paling akhir lalu `updated_at` terbaru. Bila baris itu `insufficient_data`, status tetap `insufficient_data` dengan `reason` dan `updated_at` baris itu. Selain itu, termasuk bila tabel kosong, status `not_configured` dengan `revenue`, `method`, `updated_at` `null` dan `reason` terisi.
- Rupiah berupa string angka desimal atau `null`. `updated_at` RFC 3339 UTC (`2026-12-13T16:30:00.000Z`).
- Batas: paling banyak 366 kelompok per permintaan, dan berkas perkiraan yang diimpor paling lama 7 hari dari `as_of_date` (lihat [Perkiraan ke `revenue_forecasts`](#perkiraan-ke-revenue_forecasts)).

Konfigurasi di `.env`, dibaca setiap permintaan:

| Variabel | Isi |
|---|---|
| `OPERATIONAL_START_DATE` | Tanggal go-live pencatatan web, `YYYY-MM-DD` (WIB, inklusif). Kosong = belum go-live: semua tanggal memakai histori dan tanggal sesudah histori tampil sebagai jeda (Q-04). |
| `ANALYTICS_DATA_MODE` | `actual` (default) atau `dummy`. `dummy` hanya untuk lingkungan demo: seri memakai baris histori `is_dummy = true` dari sumber aktif, transaksi operasional diabaikan, dan semua kelompok berlabel `dummy`. |
| `HISTORICAL_ACTIVE_SOURCE` | Label sumber histori yang sama dengan `db:import-history`, default `sony_buku_v1`. |
| `OPERATIONAL_UNVERIFIED_DATES` | Hari operasional yang cakupannya tidak terverifikasi, misalnya hari ketika web mati. Formatnya tanggal `YYYY-MM-DD` (WIB) dipisah koma, contoh `2027-01-05,2027-01-06`. Spasi di sekitar tanggal dan entri kosong diabaikan. Default kosong. Tanggal di daftar diperlakukan sebagai data absen, bukan 0: harinya `missing`, kelompoknya `null`, dan total rentang `null`. Semua tanggal wajib pada atau sesudah `OPERATIONAL_START_DATE`. Tanggal sebelumnya, atau daftar terisi saat `OPERATIONAL_START_DATE` kosong, dianggap konfigurasi tidak sah, karena hari sebelum go-live memakai histori. |

Nilai `OPERATIONAL_START_DATE`, `ANALYTICS_DATA_MODE`, atau `OPERATIONAL_UNVERIFIED_DATES` yang tidak sah membuat endpoint menjawab `500 INTERNAL_ERROR` dan penyebabnya dicatat di log server.

## Webhook WhatsApp (FS-08)

### WAHA (jalur produksi)

Sejak Kapso resmi dinyatakan tidak dapat dipakai (15 Desember 2026), WhatsApp produksi lewat WAHA. Telegram adalah fallback terakhir. Alamat lengkapnya `POST /api/v1/webhooks/waha` (format di kontrak §12 "Format WAHA"). Endpoint ini tidak memakai sesi atau pemeriksaan Origin karena kliennya WAHA, bukan browser. Percakapan, konfirmasi YA, dan pembukuan memakai inti yang sama dengan kanal lain (`src/bot/conversation.js`). Urutan pemeriksaan:

1. `X-Webhook-Hmac` harus sama dengan HMAC-SHA512 heksadesimal (128 karakter) atas body mentah memakai `WAHA_WEBHOOK_HMAC_KEY`, dibandingkan constant-time. Header hilang, tanda tangan salah bentuk atau salah, atau kunci belum diisi: `403 FORBIDDEN`, tidak diteruskan ke mana pun. Body yang bukan JSON sah ditolak `400` oleh parser sebelum sampai ke gerbang ini.
2. Hanya event `message` dari orang lain dan event `poll.vote` (lihat "Polling konfirmasi" di bawah) dengan `session` yang cocok dengan `WAHA_SESSION` yang diproses. Sesi hilang atau berbeda, event lain, `fromMe`, grup (`@g.us`), status (`status@broadcast`), saluran, dan isi kosong dijawab `200` lalu diabaikan.
3. Nomor pengirim diambil dari `from` berbentuk `nomor@c.us`. Bila `from` berbentuk `...@lid` (id tersamar WhatsApp), nomornya dicari lewat `GET {WAHA_BASE_URL}/api/{sesi}/lids/{lid}` (dengan `X-Api-Key`). Bila WAHA tidak mengenal nomornya atau pencarian gagal, pesan dibuang tanpa balasan dan log hanya mencatat `[waha] pengirim @lid tidak bisa dipetakan ke nomor`.
4. Nomor harus ada di `WHATSAPP_OWNER_NUMBERS` (daftar yang sama dengan jalur lama, format `nomor:username`). Di luar whitelist: `200`, dibuang, tanpa penerjemah, tanpa balasan, tanpa tulis DB.
5. Media dengan caption dari pemilik mendapat arahan mengirim ulang sebagai teks. Caption tidak diteruskan ke penerjemah. Penjualan dan barang masuk baru tersimpan setelah pemilik membalas YA.
6. Balasan dikirim `POST {WAHA_BASE_URL}/api/sendText` dengan header `X-Api-Key` dan body `{ session, chatId, text }`, `chatId` sama dengan `from` yang diterima.

Pengiriman ulang dengan `payload.id` yang sama berbagi satu hasil selama pesan sedang diproses. Jika pemrosesan melempar galat atau pengiriman balasan gagal, API mengembalikan `500` agar WAHA mencoba kembali. Jika pemrosesan sudah berhasil, percobaan berikutnya mengirim ulang balasan yang sama dan tidak menjalankan pembukuan lagi. API mengabaikan id yang sudah selesai dan menyimpan status pengiriman selama 10 menit di memori proses. Status hilang saat API restart. Log webhook tidak memuat nomor, chat id, atau isi pesan.

| Variabel | Fungsi |
|---|---|
| `WAHA_WEBHOOK_HMAC_KEY` | Kunci bersama HMAC-SHA512; sama dengan `WHATSAPP_HOOK_HMAC_KEY` di WAHA. Kosong berarti semua permintaan ditolak. |
| `WAHA_BASE_URL` | Alamat WAHA dari sisi api. Bawaan `http://127.0.0.1:3000`. |
| `WAHA_API_KEY` | API key WAHA yang dikirim di header `X-Api-Key` (kunci polos; di WAHA boleh disimpan sebagai `sha512:...`). |
| `WAHA_SESSION` | Nama sesi WAHA. Bawaan `default`. |
| `WHATSAPP_OWNER_NUMBERS` | Whitelist nomor pemilik (`nomor` atau `nomor:username`). |

#### Polling konfirmasi YA/BATAL

Tombol balasan WhatsApp tidak bisa dipakai lewat WAHA: `POST /api/sendButtons` ditandai usang oleh WAHA dan engine GOWS menolaknya, karena WhatsApp memblokir tombol dari jalur WhatsApp Web. Penggantinya polling WhatsApp biasa, yang didukung GOWS (`sendPoll` dan event `poll.vote`, sumber: https://waha.devlike.pro/docs/how-to/engines/).

1. Bila balasan meminta YA/BATAL untuk draf penjualan atau barang masuk, kalimat penutupnya menjadi "Pilih YA atau BATAL di polling berikut, atau ketik YA / BATAL." dan api mengirim `POST {WAHA_BASE_URL}/api/sendPoll` dengan nama "Simpan penjualan ini?" atau "Simpan barang masuk ini?" serta pilihan `YA, simpan` dan `BATAL` (satu pilihan saja). Polling yang gagal dikirim hanya dicatat `[waha] polling konfirmasi gagal dikirim`; ringkasan tetap berlaku dan pemilik tetap bisa mengetik.
2. Id polling dari jawaban `sendPoll` diikat ke id draf yang ringkasannya baru dikirim (memori proses, 10 menit). Pencocokan memakai bagian id pesan saja, karena chat id di event bisa berbentuk `@lid`.
3. Event `poll.vote` lewat tanda tangan, sesi, pemetaan `@lid`, dan whitelist yang sama dengan pesan. Hanya pilihan dari pemilik (`vote.fromMe` salah) pada polling milik bot (`poll.fromMe` benar) yang diproses; `vote.id` dipakai untuk idempotensi. Tepat satu pilihan `YA, simpan` sama dengan mengetik YA, `BATAL` sama dengan mengetik BATAL. Pilihan ditarik, ganda, atau teks lain diabaikan.
4. Pilihan pada polling yang drafnya sudah disimpan, dibatalkan, kedaluwarsa, diganti, milik nomor lain, atau tidak dikenal (misalnya setelah restart) dijawab "Polling itu sudah tidak berlaku..." tanpa perubahan data. Jadi mengganti pilihan setelah tersimpan tidak membatalkan apa pun.

WAHA harus mengirim kedua event: `WHATSAPP_HOOK_EVENTS=message,poll.vote` (dipisah koma tanpa spasi).

Belum terbukti sampai ada sesi WAHA sungguhan: apakah engine yang dipakai mengirim `@lid` dan apakah `pn` terisi, dan bagaimana polling tampil di HP pemilik.

#### Mencoba WAHA di lokal

Pakai nomor UJI, bukan nomor pemilik. Contoh ini memakai api di port 3001 dan WAHA di port 3000 laptop (Docker Desktop, tanpa HTTPS).

1. Di `apps/api/.env`: `PORT=3001`, `WAHA_WEBHOOK_HMAC_KEY=kunci-hmac-lokal`, `WAHA_BASE_URL=http://localhost:3000`, `WAHA_API_KEY=kunci-waha-lokal`, `WAHA_SESSION=default`, `WHATSAPP_OWNER_NUMBERS=<nomor-uji-tanpa-plus>:admin`, `GEMINI_API_KEY` bila ingin penerjemah sungguhan. Jalankan `npm run dev`.
2. Jalankan WAHA di laptop (ganti tag image bila perlu):

    ```
    docker run -d --name waha-lokal -p 3000:3000 \
      -e WAHA_API_KEY=kunci-waha-lokal \
      -e WHATSAPP_START_SESSION=default \
      -e WHATSAPP_HOOK_URL=http://host.docker.internal:3001/api/v1/webhooks/waha \
      -e WHATSAPP_HOOK_EVENTS=message,poll.vote \
      -e WHATSAPP_HOOK_HMAC_KEY=kunci-hmac-lokal \
      devlikeapro/waha
    ```

    Di Linux tambahkan `--add-host=host.docker.internal:host-gateway`. Buka dasbor `http://localhost:3000`, pindai QR dengan nomor uji, lalu kirim pesan ke nomor itu dari nomor pemilik yang ada di whitelist.
3. Tanpa WAHA, tanda tangan dapat dibuat sendiri:

    ```
    node -e "const c=require('crypto');const b=JSON.stringify({event:'message',session:'default',payload:{id:'tes-1',from:'6280000000001@c.us',fromMe:false,body:'stok basreng'}});const s=c.createHmac('sha512','kunci-hmac-lokal').update(b).digest('hex');require('fs').writeFileSync('waha.json',b);console.log(s)"
    curl -X POST http://localhost:3001/api/v1/webhooks/waha -H "Content-Type: application/json" -H "X-Webhook-Hmac: <hasil di atas>" --data-binary "@waha.json"
    ```

    Jawaban `200` berarti diterima. Balasan dikirim ke `WAHA_BASE_URL`, jadi tanpa WAHA jalan hanya tercatat `[waha] balasan gagal dikirim` di log.
4. Sebelum pindah ke VM: keluarkan sesi laptop (`POST /api/sessions/logout` dengan body `{"name":"default"}`, atau tombol Logout di dasbor), lalu hapus perangkat tertaut di WhatsApp ponsel bila logout gagal. Satu nomor hanya boleh punya sesi di satu tempat.

### Kapso (tidak dipakai di produksi)

Bagian di bawah ini mendokumentasikan adaptor Kapso lama yang masih ada di kode.

`POST /webhooks/whatsapp` menerima webhook dari Kapso (BSP resmi, instant setup dengan nomor uji). Endpoint ini tidak memakai sesi atau pemeriksaan Origin karena kliennya Kapso, bukan browser. Urutan pemeriksaan (kontrak §12):

1. Tanda tangan `X-Webhook-Signature` harus sama dengan HMAC-SHA256 hex atas body mentah memakai `KAPSO_WEBHOOK_SECRET`. Tanda tangan tidak ada, salah, atau secret belum diisi: `403 FORBIDDEN` problem+json, tidak diteruskan ke mana pun.
2. Event selain `X-Webhook-Event: whatsapp.message.received` dijawab `200` dan diabaikan.
3. Setiap pesan (payload tunggal atau batch `{ batch: true, data: [...] }`) dicek bentuknya, lalu nomor pengirim (`message.from`, angka saja) dicocokkan dengan `WHATSAPP_OWNER_NUMBERS`. Pengirim di luar whitelist tidak dibalas, tidak diteruskan ke ai-service, dan tidak menyentuh database. Log tidak memuat nomor atau isi pesan.
4. `message.id` yang sudah pernah diterima dibuang (Kapso mengirim ulang bila tidak dapat `200` dalam 10 detik).
5. Pesan teks diteruskan ke ai-service `POST /internal/interpret` dengan `{ message_id, text, business_date }` dan header `X-Internal-Key` berisi `AI_SERVICE_INTERNAL_KEY`. Kunci kosong berarti pesan tidak diteruskan sama sekali. Jawabannya divalidasi Joi.

Permintaan bertanda tangan sah selalu dijawab `200`, termasuk saat ai-service atau pengiriman balasan gagal, supaya Kapso tidak mengirim ulang atau menjeda webhook.

Perilaku bot:

- Gemini menerima pesan saat ini dan riwayat pesan pengelola dari pengirim yang sama. Gemini memakai pesan pengelola sebelumnya untuk melengkapi permintaan yang dirujuk. Riwayat kedaluwarsa setelah 30 menit tanpa pesan baru. Balasan bot, termasuk harga, stok, omzet, dan laba, tetap di kanal percakapan pengelola.
- API menyamarkan nama lengkap mitra terdaftar, termasuk mitra nonaktif, menjadi `MITRA_n`. Akhiran `-nya`, `-ku`, dan `-mu` yang menempel pada nama ikut disamarkan, dengan atau tanpa tanda hubung. Potongan nama, singkatan, dan ejaan berbeda dapat tetap terkirim. Nama yang sangat pendek tetap disamarkan jika cocok sebagai kata utuh, sehingga kata umum yang ejaannya sama juga bisa tersamarkan.
- ai-service tidak dapat dihubungi, timeout, menjawab non-2xx (termasuk 401 karena kunci salah), atau jawabannya di luar kontrak: bot membalas "Layanan AI belum tersedia", tidak ada data berubah, dan log server mencatat `[bot] 503 AI_UNAVAILABLE: <alasan>` (tanpa nomor dan isi pesan).
- `cek_stok`: angka stok diambil dari `items[].stock` jawaban ai-service (ai-service membaca PostgreSQL, kontrak §12); nama dan satuan dari katalog berdasarkan `product_id`. Item cocok tanpa `stock` bilangan bulat >= 0 dianggap di luar kontrak. Bila `items[]` kosong, Express menampilkan semua produk aktif dari PostgreSQL.
- `catat_penjualan` mencocokkan produk aktif dan nama mitra aktif secara utuh tanpa beda kapital. Bot menahan pencatatan jika produk atau mitra tidak dikenal, data kurang, jumlah atau satuan tidak sah, stok kurang, tanggal berbeda dari `business_date`, atau nomor belum terikat ke admin. Setiap penjualan memakai skema Joi dan fungsi pratinjau yang sama dengan dashboard. Ringkasan menampilkan jumlah, harga jual, stok sebelum dan sesudah, penerima, tanggal, total bersih, dan peringatan bila ada. Laba dibalas setelah tersimpan.
- Pembeli langsung boleh ditulis `pembeli langsung`, `langsung`, `eceran`, `tanpa mitra`, `non mitra`, atau `bukan mitra` (`src/bot/recipients.js`). Satuan `pack` dibaca `pak`.
- Satu transaksi hanya untuk satu penerima. Pesan yang menyebut mitra dan pembeli langsung sekaligus, atau dua penerima berbeda, ditolak tanpa draf dan pengelola diminta mengirim dua pesan terpisah. Beberapa produk untuk penerima yang sama tetap satu transaksi. Pemeriksaannya di kode (`mentionedRecipients`), bukan di model, karena model sering hanya menyalin penerima pertama. Toko yang belum terdaftar ikut dikenali bila ditulis dengan jenisnya, misalnya `ke warung X`.
- Tambahkan rincian harga setelah produk, jumlah, dan penerima. Bot menerima `diskon 5% total`, `potong 2 ribu total`, `potong Rp2.000 per bal`, `diskon 5% untuk basreng`, dan `harga 13rb per bal`. Nama produk diperlukan bila cakupan item bisa menunjuk lebih dari satu produk. Pisahkan rincian dengan koma, misalnya `potong Rp2.000 untuk basreng, diskon 5% total`. Persen tanpa cakupan diterima untuk satu produk dengan satu potongan karena hasilnya sama dengan diskon transaksi.
- Nominal per satuan dikalikan jumlah untuk membentuk potongan satu baris sesuai kontrak §6. Harga khusus per satuan disimpan sebagai harga manual. Ringkasan menampilkan harga normal katalog bila tersedia, harga jual yang dipakai, potongan item, alokasi potongan transaksi, dan nilai bersih yang akan dicatat.
- Untuk `potong 2 ribu` atau `harga 13rb` yang belum jelas, bot menanyakan cakupan dan menahan konfirmasi. Pengelola bisa menjawab cakupannya untuk satu potongan sederhana. Rincian lain yang belum jelas perlu dikirim ulang bersama pesan penjualan lengkap. Klarifikasi hanya dipasang saat pertanyaannya diajukan, yaitu setelah produk, data, penerima, dan stok lolos pemeriksaan. Selama klarifikasi aktif, pesan penjualan baru yang lengkap menggantikannya: bot menulis bahwa rincian harga sebelumnya diabaikan, lalu mengirim ringkasan baru yang tetap menunggu YA. Pesan lain dibalas dengan permintaan kirim ulang. Pesan yang menyebut harga tidak ikut dikirim sebagai riwayat ke Gemini, supaya pesan lanjutan tidak digabung tanpa potongannya. Jika rincian harga dikirim saat ringkasan lama menunggu YA, bot membatalkan ringkasan itu dan meminta pesan penjualan lengkap dengan harga terbaru.
- Balasan YA untuk penjualan membukukan lewat `bookSale` (jalur simpan yang sama dengan `POST /sales`, `src/bot/sale-booker.js`): `channel=whatsapp`, operation idempotensi `sales:whatsapp` (web tetap `sales`), kunci UUIDv5 dari `message_id` (sama dengan barang masuk di bawah), `recorded_by` akun admin dari pemetaan nomor. Balasan berisi nomor `TRX-###`, sisa stok per produk, dan laba. Galat FS-06 dibalas sopan tanpa perubahan data: `PRICE_REQUIRED` (produk tanpa harga mitra/normal, pilih harga manual di web), `STOCK_INSUFFICIENT`, `PREVIEW_CHANGED` dan `PREVIEW_EXPIRED` (kirim ulang pesan penjualannya), `DISCOUNT_*` (perbaiki potongan sebelum mengirim ulang), dan galat lain dengan arahan ke web. YA kedua tidak menemukan draf lagi. BSP yang mengirim ulang pesan asli setelah restart langsung dijawab dengan hasil lama (dibaca dari `idempotency_requests` untuk kunci pesan itu), tanpa ringkasan baru dan tanpa transaksi kedua.
- Aturan tanggal untuk `catat_penjualan` dan `catat_barang_masuk` (kontrak §12): bila jawaban ai-service membawa `mentioned_date` (tanggal ISO `YYYY-MM-DD`) yang berbeda dari `business_date`, tidak ada yang ditulis dan pemilik diarahkan ke web; bila sama, pesan lanjut. Bila `mentioned_date` `null` atau absen, Express memindai teks pesan (`src/bot/date-mention.js`) sebagai cadangan. `mentioned_date` yang bukan tanggal kalender sah dianggap di luar kontrak (layanan AI belum tersedia).
- `catat_barang_masuk` (kontrak §12 butir 4–6): satu atau beberapa produk per pesan sebagai satu batch, tanggal selalu `business_date`. Pesan yang menyebut tanggal lain (`mentioned_date`, atau cadangannya teks seperti "kemarin" atau "3/12"), data kurang, produk tidak dikenal atau terarsip, produk yang disebut dua kali, jumlah bukan bilangan bulat positif, satuan berbeda dari katalog (termasuk satuan di luar katalog seperti dus dan karton), atau nomor yang belum terikat ke akun admin dibalas tanpa draf dan tanpa menulis. Satu item bermasalah menolak seluruh batch. Bila lolos, bot mengirim satu ringkasan (tiap produk dengan jumlah dan stok sebelum → sesudah, sumber pabrik, tanggal) dan meminta YA atau BATAL dengan kata dan masa berlaku yang sama dengan penjualan.
- Balasan YA untuk barang masuk membukukan lewat fungsi yang sama dengan `POST /stock-in` (`bookStockIn` di `src/controllers/stock-in.js`): `source=pabrik`, `channel=whatsapp`, tanggal `business_date`, harga beli tetap produk, `recorded_by` akun admin dari pemetaan nomor. Kunci idempotensi adalah UUIDv5 dengan namespace `6ba7b811-9dad-11d1-80b4-00c04fd430c8` atas nama `urn:sonysnacks:whatsapp:message:<message_id>`, operation `stock-in:whatsapp` (berbeda dari `stock-in` milik web). Pesan yang sama dikirim ulang BSP, juga setelah restart, hanya memutar ulang hasil lama dan tidak menggandakan stok. Balasan berisi satu nomor `BM-###` dan stok terbaru tiap produk. Bila pembukuan ditolak (misalnya salah satu produk sudah diarsipkan), tidak ada data berubah.
- Balasan BATAL membuang draf. Draf berumur 10 menit; lewat dari itu bot meminta pesan dikirim ulang.
- `di_luar_konteks` dibalas sopan dengan arahan ke dashboard web. `tanya_profil` dijawab dari RAG profil usaha dan SOP di `src/bot/knowledge` (mesin bawaan Express; mesin cadangan ai-service meneruskan `answer_text`-nya sendiri). Isi dokumen ada di `src/bot/knowledge/profil-sop.md`. Bagian yang relevan dicari lewat pencarian vektor di ai-service (`POST /internal/profile/search`, embedding Gemini + FAISS) ditambah kata kunci; `BOT_RAG_VECTOR=0` atau ai-service gagal berarti kata kunci saja. Evaluasinya `node eval/run-eval-rag.mjs`. `/start` dibalas salam tanpa ke ai-service.
- Draf yang menunggu konfirmasi, token pratinjau penjualan (`src/utils/sale-preview.js`), dan daftar `message.id` yang sudah diproses disimpan di memori proses Express selama 10 menit. Semuanya **hilang saat server restart** dan hanya benar untuk satu proses API. YA setelah token pratinjau hilang atau kedaluwarsa dibalas `PREVIEW_EXPIRED` (kirim ulang pesan), bukan pratinjau ulang.
- Penulisan database FS-08 hanya penjualan dan barang masuk, keduanya setelah pemilik membalas YA.

Variabel lingkungan (contoh di `.env.example`, isi aslinya hanya di `.env`):

| Variabel | Arti |
|---|---|
| `KAPSO_WEBHOOK_SECRET` | Secret webhook dari Kapso. Kosong berarti semua permintaan webhook ditolak. |
| `WHATSAPP_OWNER_NUMBERS` | Nomor WhatsApp pemilik, format internasional tanpa `+`, dipisah koma. Tiap entri boleh diberi `:username` akun admin (contoh `62xxxxxxxxxx:admin`) untuk `recorded_by` pembukuan lewat bot. Nomor tanpa username hanya bisa cek stok dan tanya profil; penjualan dan barang masuk ditolak. Kosong berarti semua pengirim ditolak. |
| `KAPSO_API_KEY` | API key Kapso untuk mengirim balasan (header `X-API-Key`). |
| `KAPSO_PHONE_NUMBER_ID` | Phone number id nomor uji Kapso. |
| `KAPSO_API_BASE_URL` | Default `https://api.kapso.ai/meta/whatsapp/v24.0`. Balasan dikirim ke `{base}/{phone_number_id}/messages`. |
| `AI_SERVICE_URL` | Alamat ai-service, default `http://127.0.0.1:8001`. |
| `AI_SERVICE_TIMEOUT_MS` | Batas waktu panggilan ai-service, default 8000. |
| `AI_SERVICE_INTERNAL_KEY` | Kunci rahasia bersama, dikirim di header `X-Internal-Key` ke ai-service. Nilainya harus sama dengan yang diperiksa ai-service. Kosong berarti pesan tidak diteruskan dan bot membalas layanan AI belum tersedia. |

### Mencoba webhook di lokal

1. Jalankan ai-service di port 8001 sesuai `apps/ai-service/README.md`. Jalankan dengan `DATABASE_URL` ke database lokal yang sama (pakai user baca saja). Tanpa itu ai-service memakai katalog contoh yang id produknya tidak ada di database, sehingga semua produk dianggap tidak dikenal. Pasang kunci yang sama dengan `AI_SERVICE_INTERNAL_KEY` di ai-service begitu ai-service memeriksa header `X-Internal-Key`.
2. Isi `.env` dengan nilai uji, misalnya `KAPSO_WEBHOOK_SECRET=secret-lokal`, `WHATSAPP_OWNER_NUMBERS=6280000000001:admin` (nomor palsu), dan `AI_SERVICE_INTERNAL_KEY=kunci-lokal`, lalu `npm run dev`.
3. Kirim permintaan bertanda tangan dari folder `apps/api`:

   ```bash
   node -e "
   const { createHmac } = require('node:crypto');
   const body = JSON.stringify({
     message: { id: 'wamid.lokal-' + Date.now(), type: 'text', from: '6280000000001',
       text: { body: 'stok basreng' }, kapso: { direction: 'inbound' } },
     conversation: { phone_number: '6280000000001' }, phone_number_id: 'uji',
   });
   const sig = createHmac('sha256', 'secret-lokal').update(body).digest('hex');
   fetch('http://localhost:3000/api/v1/webhooks/whatsapp', { method: 'POST', body,
     headers: { 'content-type': 'application/json', 'x-webhook-event': 'whatsapp.message.received', 'x-webhook-signature': sig } })
     .then((r) => console.log(r.status));
   "
   ```

   Jawaban `200` berarti diterima. Balasan bot dikirim ke Kapso, jadi butuh `KAPSO_API_KEY` dan `KAPSO_PHONE_NUMBER_ID` asli. Tanpa itu pengiriman gagal dan hanya tercatat di log server (`[webhook] balasan gagal dikirim`).
4. Untuk Kapso sungguhan: buka server ke internet dengan ngrok atau cloudflared, lalu daftarkan URL `https://<alamat>/api/v1/webhooks/whatsapp` beserta secret-nya di Kapso untuk event `whatsapp.message.received`. Hanya instant setup dengan nomor uji; mode coexisting dilarang.

Kanal Telegram adalah fallback terakhir bila WhatsApp tidak dapat dipakai sama sekali (kontrak §12).


## Produksi (H-05)

Hosting produksi: backend, bot, ai-service, dan WAHA di satu VM Google Cloud (`deploy/compose.gcp.yml`), database Supabase, frontend Vercel. Langkah lengkap ada di `deploy/RUNBOOK-GCP.md`.

| Variabel | Fungsi |
|---|---|
| `NODE_ENV=production` | Cookie sesi bertanda `Secure`; Swagger bawaan hanya untuk sesi admin. |
| `API_DOCS` | `off`, `admin`, atau `open` (lihat Dokumentasi API di atas). Di produksi biarkan `admin` atau `off`. |
| `ALLOWED_ORIGINS` | Wajib berisi URL produksi Vercel. Vercel meneruskan `/api/v1` lewat rewrite (`SONY_SNACK_API_ORIGIN` di `apps/web`), tetapi header `Origin` pada POST dari browser tetap URL Vercel, jadi tanpa itu permintaan ubah data ditolak `403`. Dibaca sekali saat start. |
| `SESSION_COOKIE_SAMESITE` | `lax` (bawaan, sesuai kontrak dan NFR-04), `strict`, atau `none` (otomatis `Secure`). Nilai lain jatuh ke `lax`. |
| `CORS_ALLOW_CREDENTIALS` | `true` menambah header CORS dengan kredensial hanya untuk origin di `ALLOWED_ORIGINS` (tanpa wildcard), termasuk balasan preflight `OPTIONS` 204. Bawaan mati. Perlu hanya bila browser memanggil backend langsung dari origin lain (bersama `SESSION_COOKIE_SAMESITE=none`); dengan rewrite Vercel tidak perlu. |
| `TRUST_PROXY` | Jumlah hop reverse proxy tepercaya di depan api (produksi GCP: `1`, yaitu Caddy; sudah diset di `deploy/compose.gcp.yml`). Bila aktif, `req.ip` dan kunci pembatas login memakai IP klien dari `X-Forwarded-For`; tanpa ini semua klien tampak berasal dari IP Caddy dan berbagi satu batas. Kosong atau `false` = mati (bawaan): `X-Forwarded-For` diabaikan. Jangan diaktifkan bila api bisa dijangkau langsung tanpa proxy, karena klien bisa memalsukan header itu. |

Pemeriksaan kesehatan tersedia tanpa sesi di luar `/api/v1`. `GET /healthz` mengembalikan `200 {"status":"ok"}` tanpa mengakses database. `GET /readyz` mengembalikan `200` bila probe `SELECT 1` berhasil atau `503 {"status":"unavailable"}` bila gagal. API menyimpan hasil probe selama lima detik dan memakai satu probe untuk permintaan yang datang bersamaan. Kedua endpoint mengirim `Cache-Control: no-store` dan diteruskan oleh Caddy.

Database produksi:

- Pakai Supabase **Session pooler** dengan user terbatas `api_app` (bukan `postgres` atau superuser). Ambil connection string dari dashboard Supabase (Connect); bentuk user di pooler biasanya `api_app.<project-ref>`, jangan ditebak.
- Isinya (`DATABASE_URL`) disimpan di `/etc/sonysnacks/prod.env` pada VM, di luar repo, `chmod 600`. Jangan ditaruh di repo, `.env` repo, atau log.
- `api_app` tidak punya hak skema, sehingga compose produksi **tidak** menjalankan `prisma migrate deploy` saat start (berbeda dari `CMD` Dockerfile dan staging). Migrasi dijalankan sengaja oleh Ridho lewat jalur di "Database bersama" di atas.
- Jalankan tepat satu container `api`: draf konfirmasi dan daftar pesan terlihat bot ada di memori proses.
## Skrip

| Skrip | Fungsi |
|---|---|
| `db:deploy` | Terapkan migrasi yang ada ke database. |
| `db:migrate` | Buat migrasi baru dari perubahan `schema.prisma` (hanya setelah ERD disetujui ketua tim). |
| `db:generate` | Buat ulang Prisma Client. |
| `db:seed` | Kosongkan semua tabel lalu isi data sementara. |
| `db:reset` | Hapus database, terapkan ulang migrasi, lalu seed. |
| `db:import-history` | Impor histori harian serahan DS ke `historical_daily_revenue` (pola ganti sumber). |
| `db:import-forecast` | Impor JSON perkiraan serahan DS ke `revenue_forecasts` (`--file` wajib). |
| `test` | Tes constraint database, seed, katalog publik, login, produk, pilihan produk, penyesuaian stok, impor histori serta perkiraan, tren dan perkiraan, zona sesi database, dan webhook WhatsApp (`node:test`). |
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
- `prisma/import-history.js`, `prisma/import-forecast.js`, `prisma/import-shared.js`: skrip impor FS-11 (lihat bagian Impor data Data Science).
- `src/db.js`: `createPrisma()` untuk membuka koneksi Prisma dengan zona sesi UTC.

## Yang belum ada di database dan menjadi tugas aplikasi

- Aturan antara header dan item transaksi, misalnya item barang masuk tidak punya harga jual. Aturan ini divalidasi di kode simpan transaksi, di dalam transaksi database yang sama.
- Pembuatan kode mitra. Seed memakai `MTR-0001` sebagai contoh. Nomor produk `SKU-####` dan barang masuk `BM-###` sudah final dan dibuat server (FS-04); nomor penyesuaian stok `PS-###` berurutan (FS-10). Nomor penjualan `TRX-###` berurutan dan dibuat server di bawah advisory lock (FS-06).
- Riwayat transaksi per produk (`GET /transactions?product_id`) sudah tersedia pada FS-07. Ledger per mutasi juga tersedia lewat `GET /products/{id}/stock-movements` (FS-04), dan penyesuaian sudah tampil di `recent_transactions` pada `GET /dashboard/overview`.

