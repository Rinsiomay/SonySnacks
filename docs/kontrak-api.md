# Kontrak API Sony Snack

Base URL `/api/v1`. Kliennya katalog publik dan dashboard pengelola di browser HP atau desktop. Kontrak ini mengikuti UI Screen Spec Sony Snack dan ERD revisi. Keputusan teknis dan aturan bisnis yang masih menunggu Sony ada di [bagian terakhir](#11-keputusan-yang-masih-terbuka).

## 1. Format umum

| Data | Format |
|---|---|
| ID | UUID. SKU, kode mitra, dan nomor transaksi adalah identitas tampilan yang dibuat server dan tetap setelah koreksi. |
| Tanggal usaha | `YYYY-MM-DD` di zona `Asia/Jakarta`. `from` dan `to` inklusif serta wajib berpasangan. Tanggal transaksi boleh mundur sampai hari ini. `created_at` dan `generated_at` memakai RFC 3339 dengan zona waktu. |
| Rupiah | String bilangan bulat dasar 10 tanpa `Rp` atau pemisah, misalnya `"14000"`. Harga dan potongan ≥ 0. Laba bisa negatif. Server menghitung dengan aritmetika eksak dan memvalidasi batas penyimpanan. |
| Jumlah | Integer. Kuantitas transaksi `> 0`, stok awal `>= 0`. Satuan mengikuti daftar satuan tersimpan (§3); isi awalnya `pak`, `toples`, dan `bal`. |
| Normalisasi | Teks di-trim. Field opsional yang kosong disimpan `null`. Pada `PATCH`, field yang absen tetap memakai nilai lama. `null` hanya boleh dikirim untuk field yang bisa dikosongkan. |
| Respons | Objek JSON tunggal untuk detail dan aksi, `201` untuk pembuatan dan `200` untuk baca/pratinjau/perubahan. `204` untuk logout. Field bertanda `?` opsional pada request. Field bertanda `\| null` dapat bernilai `null`. `period` berbentuk `{ from, to }`. |
| Daftar | `{ data: [...], page, page_size, total }`. `page` mulai dari 1, `page_size` default 20, maksimal 100. Filter dan urutan diterapkan sebelum paginasi. Hasil kosong `200` dengan `data: []`. ID jadi pemecah seri pada urutan yang sama. |

### Error dan pengiriman ulang

Error memakai `application/problem+json` dengan `type`, `title`, `status`, `detail`, `code`, dan `errors[]` bila ada masalah pada field. Setiap entri bisa membawa `path` berbentuk JSON Pointer, `message`, dan nilai pendukung. Contoh stok berubah ketika disimpan. [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457.html)

```json
{
  "type": "about:blank",
  "title": "Conflict",
  "status": 409,
  "detail": "Stok Kerupuk tersisa 2 bal.",
  "code": "STOCK_INSUFFICIENT",
  "errors": [{ "path": "/items/1/quantity", "message": "Pilih maksimal 2 bal.", "available_quantity": 2 }]
}
```

| HTTP | Kode yang dipakai oleh klien |
|---|---|
| `400` | `INVALID_REQUEST` untuk JSON/header yang salah format atau header wajib absen. |
| `401` | `AUTH_REQUIRED` untuk sesi absen/kedaluwarsa dan `INVALID_CREDENTIALS` untuk username atau kata sandi salah. |
| `403` | `FORBIDDEN` untuk pengguna tanpa akses atau pemeriksaan asal permintaan gagal. |
| `404` | `NOT_FOUND`, termasuk produk yang sudah tidak tampil di katalog publik. |
| `409` | `STOCK_INSUFFICIENT`, `PREVIEW_CHANGED`, `PREVIEW_EXPIRED`, `REVISION_CONFLICT`, `DUPLICATE_NAME`, `OPTION_IN_USE`, atau `IDEMPOTENCY_IN_PROGRESS`. |
| `422` | `VALIDATION_ERROR`, `DISCOUNT_EXCEEDS_BASE`, `DISCOUNT_NOT_ALLOWED` bila kebijakannya menolak, `PRICE_REQUIRED`, `NO_CHANGES`, atau `IDEMPOTENCY_KEY_REUSED`. Sertakan field/baris yang perlu diperbaiki. |
| `429` | `RATE_LIMITED`, terutama pada percobaan login berulang. |

Header `Idempotency-Key` wajib untuk `POST /products`, `POST /stock-in`, `POST /sales`, simpan koreksi, dan `POST /products/{id}/stock-adjustments`. Pakai UUID baru untuk setiap aksi simpan baru. Bila koneksi putus, kirim ulang payload dan key yang sama. Server mengikat key ke admin, operasi dan target, serta hash payload. Simpan hasil sukses bersama perubahan data dalam satu transaksi database. Dalam 24 jam, ulangi respons sukses untuk key dan payload identik, termasuk ketika pratinjau awal sudah kedaluwarsa. Payload berbeda dengan key yang sama mendapat `422`. Permintaan identik yang masih diproses menunggu hasil atau mendapat `409 IDEMPOTENCY_IN_PROGRESS`. Setelah memperbaiki isian atau membuat pratinjau baru, gunakan key baru.

## 2. Login dan katalog publik

Area privat memakai sesi server melalui cookie `HttpOnly`, `Secure`, dan `SameSite=Lax` pada deployment satu origin. Sesi berlaku maksimal 24 jam sejak login. Server memeriksa `Origin` pada permintaan yang mengubah data, termasuk login dan logout. Logout membatalkan sesi server dan menghapus cookie. Endpoint privat mengembalikan `Cache-Control: no-store`. Identitas pencatat selalu berasal dari sesi. Dashboard web menjalankan akses sebagai `admin`.

| Method dan route | Request | Respons |
|---|---|---|
| `POST /auth/login` | `username`, `password` | `200` dengan `id`, `username`, `name`, `role`=`admin` dan cookie sesi. |
| `GET /auth/me` | Cookie sesi | `200` dengan identitas yang sama. |
| `POST /auth/logout` | Tanpa body | `204`. Sesi yang sudah berakhir tetap bisa dibersihkan dari browser. |
| `GET /public/business-profile` | Tanpa autentikasi | `name`, `address`, `maps_url`, `contact_name`, `whatsapp_number`. Sumbernya konfigurasi publik Sony Snack. |
| `GET /public/products` | `page?`, `page_size?` | `PublicProduct[]` dalam respons daftar. Hanya produk aktif, urut nama. |
| `GET /public/products/{id}` | UUID dari respons katalog | `PublicProduct` atau `404`. |

`PublicProduct` berisi `id`, `name`, `description`, dan `photo_url`. Harga, stok, ketersediaan, transaksi, dan data mitra tetap privat. Frontend menyusun tautan WhatsApp dari nomor publik dan mengisi nama produk pada pesan awal di detail.

## 3. Dashboard, produk dan stok

| Method dan route | Request | Respons |
|---|---|---|
| `GET /dashboard/overview` | `from?`, `to?`. Default awal bulan berjalan hingga hari ini. | `period`, `active_product_count` saat ini, `net_sales`, `cost_of_goods`, `profit`, `recent_transactions` sebanyak maksimal 5, urut `created_at` terbaru. Aktivitas memakai `TransactionRow` pada bagian 7. |
| `GET /products` | `q?` untuk nama, `category?`, `status?` (`active` atau `archived`, default `active`), paginasi | Daftar `Product` sesuai `status` urut nama: `active` hanya produk aktif, `archived` hanya produk arsip. Nilai `status` lain mendapat `422 VALIDATION_ERROR`. Tambahkan `options` dengan `categories` dan `units` dari daftar pilihan tersimpan (subbagian Kelola pilihan produk di bawah) untuk mengisi filter dan form, termasuk saat hasil kosong. |
| `POST /products/photo-uploads` | `multipart/form-data`, field `file`, JPEG/PNG/WebP, maksimal 5 MiB. | `201` dengan `upload_id` dan `expires_at`. Unggahan sementara milik sesi pengguna, berlaku 24 jam, dan menjadi foto publik setelah dipakai dalam produk aktif. |
| `GET /uploads/products/{file}` | `{file}` berbentuk `<uuid>.<jpg\|png\|webp>`. | Publik tanpa sesi. `200` dengan berkas foto, `Content-Type` sesuai isi, `Cache-Control: public, max-age=86400`. Nama berkas lain atau foto yang tidak dipakai produk aktif mendapat `404 NOT_FOUND`. |
| `POST /products` | `name`, `category`, `unit`, `opening_stock`, `purchase_price`, `normal_sale_price?`, `description?`, `photo_upload_id?` | `201` dengan `{ product, opening_transaction_id }`. `opening_transaction_id` bernilai `null` bila stok awal `0`. |
| `GET /products/{id}` | UUID produk | `Product`. |
| `PATCH /products/{id}` | Sebagian dari `name`, `category`, `description`, `purchase_price`, `normal_sale_price`, `photo_upload_id`. `photo_upload_id: null` menghapus foto. | `200` dengan `Product` terbaru. Modal dan harga normal yang diubah berlaku untuk transaksi berikutnya. |
| `POST /products/{id}/archive` | Tanpa body | `200` dengan `Product` terbaru (`active: false`). Mengarsipkan produk yang sudah terarsip tetap `200` dengan keadaan yang sama. ID tidak ditemukan mendapat `404`. |
| `POST /products/{id}/restore` | Tanpa body | `200` dengan `Product` terbaru (`active: true`). Mengaktifkan kembali produk yang sudah aktif tetap `200` dengan keadaan yang sama. ID tidak ditemukan mendapat `404`. |
| `GET /products/{id}/stock-movements` | Paginasi | Daftar audit urut `sequence` terbaru. Tiap baris memuat `movement_id`, `sequence` sebagai string integer, `transaction_id`, `transaction_number`, `correction_id \| null`, `direction`, `quantity`, `stock_before`, `stock_after`, `created_at`. |

`Product` berisi `id`, `sku`, `name`, `category`, `description`, `photo_url`, `unit`, `stock`, `purchase_price`, `normal_sale_price`, `active`, dan `updated_at`. Nama dan kategori wajib. SKU tetap. Satuan dan stok dibaca saja saat edit. `opening_stock > 0` menghasilkan barang masuk `source=opening_stock` pada tanggal pembuatan sesuai zona usaha. Produk, barang masuk awal, item, dan mutasi disimpan atomik. **Riwayat pada Detail Produk** memakai `GET /transactions?product_id=...` dan menampilkan perubahan stok produk terpilih dari `matched_quantity` (§7). Ledger per mutasi tersedia untuk audit.

`category` dan `unit` pada `POST /products` harus ada di daftar pilihan tersimpan; nilai di luar daftar mendapat `422 VALIDATION_ERROR` dengan entri `errors[]` pada field terkait.

**Arsip produk (diputuskan ketua tim 17 Desember 2026).** Produk tidak pernah dihapus permanen lewat API: tidak ada `DELETE /products/{id}`. Arsip hanya mengubah `active` menjadi `false` dan aktifkan kembali mengubahnya menjadi `true`; baris produk, stok, SKU, foto, harga, harga acuan mitra, transaksi, item, dan mutasi tidak dihapus dan tidak berubah. Stok yang masih ada ikut tersembunyi selama terarsip dan tampil kembali apa adanya sesudah diaktifkan kembali. Produk arsip tidak tampil di katalog publik (§2), `GET /products` tanpa `status=archived`, `active_product_count` dashboard, katalog dan cek stok bot (§12), dan tidak dapat dipilih untuk penjualan baru (§6), barang masuk baru (§5), atau penyesuaian stok baru; foto produk arsip tidak disajikan publik. `GET /products/{id}`, riwayat transaksi, riwayat mutasi, koreksi transaksi lama (§8), dan harga acuan mitra (§4) tetap bekerja untuk produk arsip. Nama produk arsip tetap ikut keunikan nama, dan `product_count` kategori/satuan menghitung produk aktif dan arsip. Di web, tombol **Arsipkan produk** berada di Detail Produk sebaris Barang masuk, Catat penjualan, Edit produk, dan Sesuaikan stok, dan wajib membuka peringatan konfirmasi yang menjelaskan akibat di atas sebelum memanggil endpoint arsip; produk arsip tampil di tab **Arsip** halaman Produk & Stok (`GET /products?status=archived`), dari sana Detail Produk dan **Aktifkan kembali** dapat diakses.

#### Kelola pilihan produk

| Method dan route | Request | Respons |
|---|---|---|
| `GET /product-categories` | Sesi pengelola | Daftar `{ name, product_count }` urut nama. |
| `POST /product-categories` | `name` | `201` dengan `{ name }`. Nama duplikat setelah trim dan pencocokan tanpa beda kapital mendapat `409 DUPLICATE_NAME`. |
| `PATCH /product-categories/{name}` | `name` baru | `200` dengan `{ name }`. Bila sudah dipakai produk (`product_count > 0`) mendapat `409 OPTION_IN_USE`. |
| `DELETE /product-categories/{name}` | Sesi pengelola | `204`. Bila sudah dipakai produk mendapat `409 OPTION_IN_USE`. |
| `GET /product-units` | Sesi pengelola | Daftar `{ name, product_count }` urut nama. |
| `POST /product-units` | `name` | `201` dengan `{ name }`. Duplikat ternormalisasi mendapat `409 DUPLICATE_NAME`. |
| `PATCH /product-units/{name}` | `name` baru | `200` dengan `{ name }`. Bila sudah dipakai produk mendapat `409 OPTION_IN_USE`. |
| `DELETE /product-units/{name}` | Sesi pengelola | `204`. Bila sudah dipakai produk mendapat `409 OPTION_IN_USE`. |

Kategori dan satuan yang sedang dipakai produk (`product_count > 0`) tidak dapat diubah namanya dan tidak dapat dihapus, supaya produk, filter, dan snapshot riwayat tidak kehilangan rujukannya. Bila jumlah produk yang memakainya kembali `0`, pilihan itu dapat diubah namanya atau dihapus lagi. Satuan dipilih saat produk dibuat dan terkunci untuk produk itu selamanya. Satuan adalah label per produk, bukan konversi: server tidak menyimpan dan tidak menghitung isi kemasan antar satuan, dan item transaksi selalu menyimpan snapshot satuan saat transaksi terjadi. Isi awal daftar satuan adalah `pak`, `toples`, dan `bal`; isi awal daftar kategori diisi dari konfigurasi yang berjalan saat migrasi.

#### Penyesuaian stok

| Method dan route | Request | Respons |
|---|---|---|
| `POST /products/{id}/stock-adjustments` | `counted_stock`, `reason`, `expected_stock_before`, `note?` | `201` dengan `TransactionDetail` jenis `penyesuaian_stok`. |

Pengelola memasukkan `counted_stock`, yaitu jumlah hasil hitung fisik, dan `reason` wajib bernilai salah satu dari `selisih_hitung_fisik`, `pecah_kemasan`, `rusak`, atau `kedaluwarsa`. Server menghitung selisih terhadap stok tercatat: selisih positif menjadi mutasi masuk, selisih negatif menjadi mutasi keluar, dan stok sesudah penyesuaian sama dengan `counted_stock`. `counted_stock` harus bilangan bulat minimal `0`; nilai yang sama dengan stok tercatat mendapat `422 NO_CHANGES`. Penyesuaian disimpan atomik sebagai satu transaksi jenis `penyesuaian_stok` dengan satu item (jumlah sebesar nilai mutlak selisih) dan satu mutasi, dan tidak pernah mengubah catatan transaksi lama. `expected_stock_before` adalah stok tercatat yang ditampilkan pada langkah Periksa. Bila stok aktual saat simpan berbeda dari `expected_stock_before`, simpan ditolak dengan `409 PREVIEW_CHANGED` beserta stok terbaru, tanpa menulis transaksi atau mutasi apa pun; pengelola memeriksa ulang hasil hitungnya terhadap stok terbaru, lalu menyimpan dengan kunci idempotensi baru.

## 4. Mitra dan harga acuan

| Method dan route | Request | Respons |
|---|---|---|
| `GET /partners` | `q?` untuk nama, `type?`=`toko`/`sales`, paginasi | Daftar `Partner` aktif, urut nama. |
| `POST /partners` | `name`, `type`, `contact?`, `terms_note?` | `201` dengan `Partner`. |
| `GET /partners/{id}` | UUID mitra | `Partner`. |
| `PATCH /partners/{id}` | Sebagian dari `name`, `type`, `contact`, `terms_note` | `200` dengan `Partner`. |
| `GET /partners/{id}/price-references` | `product_id?` untuk mencari acuan satu produk dari wizard, paginasi | Daftar urut nama produk. Tiap entri berisi `product_id`, `name`, `unit`, `sale_price`, dan `updated_at`. |
| `PATCH /partners/{id}/price-references` | `{ items: [{ product_id, sale_price }] }` | `200` dengan `{ items: [...] }` berisi baris yang disimpan dalam bentuk yang sama dengan daftar acuan. |

`Partner` berisi `id`, `code`, `name`, `type`, `contact`, `terms_note`, `active`, dan `updated_at`. Kode dibuat server. Produk dan mitra dengan nama yang sama setelah trim dan pencocokan tanpa beda kapital masing-masing mendapat `409 DUPLICATE_NAME`. Satu batch harga bisa menambah dan mengubah beberapa acuan. Produk yang sama hanya boleh muncul sekali per batch. Perubahan disimpan bersama dan acuan yang tidak dikirim tetap berlaku. Saat penjualan, acuan dipilih per produk. Harga normal menjadi nilai awal ketika acuan tidak ada. Jika keduanya kosong, pengelola mengisi harga manual.

## 5. Barang masuk

| Method dan route | Request | Respons |
|---|---|---|
| `POST /stock-in` | `items: [{ product_id, quantity }]`, `transaction_date`, `note?` | `201` dengan `TransactionDetail` jenis `barang_masuk` berisi seluruh item batch. Memuat `source=pabrik` dan stok sebelum/sesudah tiap item yang benar-benar dibukukan. |

**Barang masuk batch (diputuskan ketua tim 18 Desember 2026).** Satu penerimaan manual dari pabrik adalah satu transaksi yang dapat berisi satu atau beberapa item, untuk kasus kiriman truk berisi banyak produk beragam. Bentuk request resmi adalah `items[]` dengan minimal satu entri; batch satu item adalah kasus biasa dari bentuk yang sama. Setiap `product_id` hanya boleh muncul sekali, produk harus aktif, dan `quantity` wajib bilangan bulat positif dalam satuan produknya. Satu `transaction_date` dan satu `note` opsional berlaku untuk seluruh batch; tanggal masa depan ditolak. Bentuk lama singular `product_id` + `quantity` di tingkat atas tidak lagi menjadi kontrak sesudah implementasi batch; klien web dan bot memakai `items[]` pada rilis yang sama.

Pembukuan batch bersifat atomik semua-atau-tidak: server memvalidasi seluruh item, mengunci baris produk dalam urutan `product_id` yang konsisten untuk menghindari deadlock, lalu dalam satu transaksi database membuat satu header transaksi, satu item dan satu mutasi stok per produk, dan menambah stok tiap produk. Bila satu item saja duplikat, tidak dikenal, terarsip, atau jumlahnya tidak valid, seluruh permintaan ditolak dan tidak ada header, item, mutasi, atau perubahan stok yang tersimpan sebagian. Kesalahan validasi memakai problem JSON §1 dengan `errors[]` yang `path`-nya menunjuk item terkait, misalnya `/items/1/product_id` atau `/items/1/quantity`. Harga beli snapshot tiap item memakai harga beli tetap produk saat simpan. `Idempotency-Key` wajib sesuai §1; pengiriman ulang key dan payload yang sama mengembalikan `TransactionDetail` batch yang sama tanpa menambah stok lagi, dan payload berbeda dengan key yang sama mendapat `422`.

Respons dan riwayat memakai bentuk transaksi yang sudah ada: satu nomor transaksi, `item_count` sejumlah item batch, `items[]` memuat `stock_change` sebelum/sesudah tiap produk, dan filter `product_id` pada riwayat tetap membuka transaksi lengkap. Koreksi jumlah §8 tetap bekerja per item yang sudah ada pada batch tersimpan, tanpa menambah atau menghapus baris produk. Pratinjau jumlah pada UI memakai stok terakhir yang dibaca; saat simpan server menggunakan stok aktual. Sumber `opening_stock` hanya dibuat otomatis dari tambah produk dan bukan bagian batch manual. Histori penerimaan bisa dibuka lewat `GET /transactions?type=barang_masuk`. Barang masuk juga dapat tiba lewat jalur bot WhatsApp (bagian 12); pembukuannya memakai logika simpan batch yang sama dengan endpoint ini, dengan `source=pabrik` dan `channel=whatsapp`.

Di web, wizard Barang Masuk menjadi multi-baris: pengelola dapat menambah dan menghapus baris produk/jumlah, baris terakhir tidak dapat dihapus, produk yang sama tidak dapat dipilih dua kali, dan langkah Periksa menampilkan seluruh item beserta stok sebelum/sesudahnya sebelum satu kali simpan. Dari Detail Produk, baris pertama terisi produk itu dan baris lain dapat ditambah. Frame Pencil wizard multi-baris belum ada; jangan mengarang Node ID. Tampilan saat ini disusun dari komponen yang sudah ada.

## 6. Catat penjualan

| Method dan route | Request | Respons |
|---|---|---|
| `POST /sales/calculate-preview` | `SaleDraft` | `200` dengan `preview_token`, `expires_at`, `buyer`, `transaction_date`, `items[]`, `totals`, dan `warnings[]`. Pakai ulang untuk **Periksa & simpan** apabila isian berubah. |
| `POST /sales` | Field `SaleDraft` ditambah `preview_token` | `201` dengan `TransactionDetail` jenis `penjualan`, termasuk UUID, nomor transaksi, jumlah akhir, dan mutasi aktual. |

```json
{
  "transaction_date": "2026-06-30",
  "buyer": { "type": "partner", "partner_id": "3fa85f64-5717-4562-b3fc-2c963f66afa6" },
  "items": [
    {
      "product_id": "de305d54-75b4-431b-adb2-eb6b9e546014",
      "quantity": 5,
      "price_mode": "auto",
      "discount": { "type": "rp", "value": "5000" }
    },
    {
      "product_id": "2cf4f7e4-ff2e-4d6f-83bc-55a10144c1b1",
      "quantity": 3,
      "price_mode": "normal"
    }
  ],
  "discount": { "type": "persen", "value": "10" }
}
```

- `buyer` berbentuk `{ type: "partner", partner_id }` atau `{ type: "direct", name? }`. Jika nama pembeli langsung kosong, tampilkan **Pembeli langsung**. ID mitra harus aktif untuk penjualan baru. `note?` dapat dikirim jika klien menyediakan isian catatan.
- `items` berisi satu atau lebih produk aktif. Tiap produk muncul satu kali. `price_mode` wajib. `auto` memakai acuan mitra lalu harga normal yang tersedia, `normal` memilih harga normal secara eksplisit, dan `manual` mewajibkan `sale_price` dari pengelola. `sale_price` hanya boleh dikirim untuk `manual`. Jika mode `auto` atau `normal` tidak menghasilkan harga, kembalikan `422 PRICE_REQUIRED` agar pengguna bisa memilih harga manual. Respons menyatakan `price_source` yang benar-benar dipakai sebagai `mitra`, `normal`, atau `manual`.
- `discount` boleh absen atau `null`. `rp` memakai string rupiah bulat. `persen` memakai string desimal bertitik dengan hingga dua angka pecahan, misalnya `"2.50"`. Persentase maksimal 100. Pada satu item, potongan rupiah berlaku untuk seluruh baris. Potongan yang melebihi basis ditolak pada field terkait.
- Hitung **jumlah × harga jual → diskon item → diskon transaksi dari subtotal sesudah diskon item**. Bulatkan potongan persen ke rupiah terdekat dengan setengah rupiah dibulatkan naik. Bagikan potongan transaksi proporsional ke subtotal item sesudah diskon item. Bulatkan tiap jatah ke bawah, lalu bagikan sisa rupiah mulai pecahan terbesar. Jika pecahan sama, `product_id` terurut menentukan giliran. Bila basis nol, semua alokasi nol. Total alokasi harus sama dengan potongan transaksi.
- `totals` memuat `gross_sales`, `item_discount`, `after_item_discounts`, `transaction_discount`, `net_sales`, `cost_of_goods`, `profit`. `cost_of_goods` = jumlah × modal snapshot dan `profit` = `net_sales - cost_of_goods`. Bentuk `items` mengikuti item penjualan pada bagian 7. Pada pratinjau, `id` dan `original_stock_change` absen, `stock_change` masih proyeksi, dan `warnings[]` berisi `{ code, message }` jika ada `NEGATIVE_PROFIT` atau `ZERO_NET_SALES`.
- Pratinjau berlaku 10 menit, terikat pada admin, draft ternormalisasi dan angka/proyeksi yang ditampilkan. Pratinjau tidak mengurangi atau memesan stok. Saat simpan, server mengunci produk dalam urutan ID yang tetap, memeriksa lagi stok dan harga, dan membandingkan hasil dengan pratinjau. Perubahan harga acuan memakai kunci produk yang sama agar harga stabil selama simpan. Stok tidak cukup menghasilkan `409 STOCK_INSUFFICIENT`. Perubahan lain yang memengaruhi angka atau proyeksi menghasilkan `409 PREVIEW_CHANGED`. Simpan transaksi, item, stok, mutasi, dan hasil idempotensi dalam satu transaksi database.

## 7. Riwayat dan detail transaksi

| Method dan route | Request | Respons |
|---|---|---|
| `GET /transactions` | `from?`, `to?`, `type?`, `product_id?`, `partner_name?`, paginasi | Daftar `TransactionRow` urut `transaction_date` terbaru, lalu `created_at` terbaru. Tanpa date filter, tampilkan semua tanggal secara bertahap. |
| `GET /transactions/{id}` | UUID transaksi | `TransactionDetail` yang juga dipakai oleh respons simpan dan hasil koreksi. |

- `TransactionRow` punya `id`, `number`, `type`, `transaction_date`, `created_at`, `item_count`, `product_summary` (daftar `{ product_id, name, sku, quantity, unit }`), `buyer`, `source`, `net_sales`, dan `matched_quantity`. `type` bernilai `penjualan`, `barang_masuk`, atau `penyesuaian_stok`. `buyer` dan `net_sales` bernilai `null` pada barang masuk dan penyesuaian stok. `source` bernilai `pabrik`/`opening_stock` untuk barang masuk atau `null` untuk penjualan dan penyesuaian stok.
- `matched_quantity` adalah perubahan stok dari jumlah terkini produk yang difilter. Nilainya negatif untuk `penjualan`, positif untuk `barang_masuk`, mengikuti arah perubahan stok untuk `penyesuaian_stok` (positif bila stok bertambah, negatif bila berkurang), dan `null` tanpa filter `product_id`. `product_summary[].quantity` adalah jumlah item dan selalu positif. Jika penjualan dikoreksi dari 5 menjadi 4, respons memuat `matched_quantity: -4` dan `quantity: 4` pada item terkait.
- Filter `product_id` mencari transaksi yang mengandung produk itu. Transaksi tetap muncul sekali dan link detail membuka semua item. `partner_name` mencari snapshot nama mitra, tanpa membedakan kapital. Pencarian nama pembeli langsung dapat ditambahkan setelah aturan UI disepakati.
- `TransactionDetail` memuat `id`, `number`, `type`, `transaction_date`, `created_at`, `recorded_by`, `revision`, `buyer`, `source`, `channel`, `note`, `items[]`, `discount`, dan `totals`. `recorded_by` memuat `id` dan `name`. `buyer` penjualan memuat `type`, `partner_id` (nullable), dan `name` untuk ditampilkan. `discount` dan `totals` bernilai `null` untuk barang masuk. Untuk jenis `penyesuaian_stok`, detail juga memuat `adjustment_reason`, dan `discount` serta `totals` bernilai `null`.
- Kolom bersama setiap item berupa `id`, `product_id`, `name`, `sku`, `unit`, `quantity`, `purchase_price`, dan `stock_change` berisi `{ before, after }`. Pada detail tersimpan, `stock_change` menunjukkan mutasi terakhir yang berkaitan dengan item itu. `original_stock_change` menunjukkan mutasi saat pertama disimpan. Keduanya menggambarkan stok saat pencatatan masing-masing. Gunakan Detail Produk untuk stok terkini.
- Item penjualan juga memuat `sale_price`, `price_source`, `discount`, `gross_sales`, `item_discount`, `allocated_transaction_discount`, `net_sales`, `cost_of_goods`, dan `profit`. `discount` adalah input potongan item atau `null`. Pada item barang masuk field penjualan tersebut absen. Nama produk dan nama mitra memakai snapshot. Perubahan harga master tidak mengubah nominal historis.

## 8. Koreksi jumlah transaksi

| Method dan route | Request | Respons |
|---|---|---|
| `POST /transactions/{id}/corrections/dry-run` | `revision`, `items: [{ item_id, quantity }]` | `200` dengan `preview_token`, `expires_at`, `revision`, `changes[]`, `totals_before`, dan `totals_after`. `changes[]` memuat `item_id`, `product_id`, `quantity_before`, `quantity_after`, `stock_delta`, `stock_before`, `stock_after`. Pada penjualan tambahkan `items_before` dan `items_after` untuk menampilkan perubahan angka per item, termasuk perubahan alokasi diskon. Kedua `totals` bernilai `null` untuk barang masuk. |
| `POST /transactions/{id}/corrections/commit` | Payload yang sama ditambah `preview_token` | `201` dengan `correction_id`, `changes[]` aktual, dan `transaction` berupa `TransactionDetail` yang sudah diperbarui. |

- Pengelola mengoreksi jumlah item yang sudah ada. Harga beli, harga jual, sumber harga, pembeli, produk, tanggal, dan input diskon ikut transaksi asli. Kirim hanya perubahan yang diperlukan, dengan jumlah akhir positif. Penambahan/penghapusan baris dan pembatalan seluruh transaksi berada di luar layar koreksi jumlah. Bila hasilnya sama seperti sebelumnya, `422 NO_CHANGES`.
- Nomor transaksi tetap sama. Untuk penjualan 5 → 4, stok bertambah 1. Untuk barang masuk 20 → 18, stok berkurang 2 bila masih mencukupi. Nilai `stock_delta` bertanda. Server menerapkan selisih pada stok aktual, menulis satu log sebelum/sesudah per aksi, menambah revisi, dan membuat satu mutasi selisih per item yang berubah. Mutasi awal tetap tersimpan.
- Hitung ulang diskon persen, potongan aktual dan pembagian diskon transaksi dengan harga snapshot. Diskon nominal tetap digunakan jika masih valid. Jika nominal melebihi basis baru, permintaan koreksi boleh menyertakan potongan nominal yang disesuaikan dalam alur yang sama (Q-03, diputuskan 5 Des 2026); server menghitung ulang dengan potongan hasil penyesuaian dan mencatat perubahan jumlah dan potongan dalam satu revisi log koreksi. Jika potongan tetap melebihi basis baru, tolak dengan `422 DISCOUNT_EXCEEDS_BASE` dan jelaskan potongan yang perlu ditinjau.
- Field penyesuaian potongan nominal pada payload dry-run dan commit mengikuti pola Catat Penjualan §6: potongan item disesuaikan lewat `items[].discount`, potongan transaksi lewat `discount`, keduanya objek diskon bertipe `rp` dengan `value` nominal baru. Field yang absen mempertahankan nominal yang tercatat; `value` `"0"` menyatakan potongan dinolkan. Penyesuaian hanya dikirim untuk potongan yang melebihi basis baru. Item yang jumlahnya tidak berubah boleh ikut dikirim bila membawa penyesuaian potongan; item tanpa perubahan jumlah maupun potongan diabaikan, dan payload yang seluruhnya tanpa perubahan tetap `422 NO_CHANGES`. Bila potongan hasil penyesuaian tetap melebihi basis baru, tolak `422 DISCOUNT_EXCEEDS_BASE` dengan entri `errors[]` yang `path`-nya menunjuk field terkait (`/discount` untuk potongan transaksi, `/items/{i}/discount` untuk potongan item). Aturan field ini diputuskan pemilik kontrak 8 Des 2026 sebagai pelengkap Q-03.
- Pada commit, periksa revisi dan hasil pratinjau di bawah kunci transaksi dan produk. Revisi yang sudah berubah mendapat `409 REVISION_CONFLICT`. Stok aktual yang tidak cukup mendapat `409 STOCK_INSUFFICIENT`. Perubahan dampak lain mendapat `409 PREVIEW_CHANGED`. Kehilangan respons setelah sukses ditangani oleh idempotensi yang sama.

## 9. Rekap, cetak, dan analitik

| Method dan route | Request | Respons |
|---|---|---|
| `GET /reports/sales-summary` | `from`, `to` | `period`, `generated_at`, `transaction_count`, `net_sales`, `cost_of_goods`, `profit`, dan `products[]` berisi `product_id`, `name`, `quantity`, `unit`, `net_sales`. |
| `GET /analytics/trends-forecast` | `from`, `to`, `group_by`=`day`/`week`/`month` | `period`, `as_of` (tanggal usaha hari ini), `group_by`, `revenue`, `data_mode`, `series[]`, `forecasts[]`. `series[]` memuat `from`, `to`, `revenue`, `source`. `forecasts[]` memuat `horizon`=`week`/`month`, `from`, `to`, `revenue`, `status`, `method`, `updated_at`, `reason`. |

- Dashboard, Detail, Rekap, dan Cetak memakai penjualan sesudah diskon dan modal barang yang terjual. Rekap menghitung satu transaksi per pesanan dan membaca revisi yang berlaku. Kelompokkan rincian berdasarkan `product_id` dan satuan. Jumlah `products[].net_sales` harus seimbang dengan total rekap. Periode kosong memberi nol dan `products: []`. Laporan dapat dibuka dan dicetak kapan saja, termasuk untuk rentang kosong.
- **Lihat transaksi** membuka filter `from`, `to` yang sama dengan `type=penjualan`. **Cetak rekap** memakai hasil rekap yang sudah dimuat, profil usaha, dan tata letak A4 di frontend. Cetak mempertahankan periode dan angka yang sedang ditinjau. Tidak ada tutup buku: transaksi dapat ditulis dan dikoreksi kapan saja, laporan memakai rentang tanggal bebas.
- Analitik memakai pendapatan rupiah. Definisi setelah diskon = penjualan bersih sebelum dikurangi modal; histori dengan definisi kotor atau belum diketahui perlu dipetakan sebelum digabung. Tetapkan satu sumber per hari dan tanggal mulai operasional melalui konfigurasi. Sebelum cakupan operasional, gunakan satu sumber historis yang disetujui dan sepadan definisinya. Mulai tanggal cakupan operasional, gunakan transaksi operasional, termasuk hari nol yang cakupannya terverifikasi. Hari tanpa cakupan ditandai sebagai data absen. Koreksi tercermin melalui transaksi terbaru. Rekap dan riwayat transaksi tetap membaca data operasional.
- `data_mode` bernilai `actual` atau `dummy`. Seri dummy hanya dipakai di lingkungan demo dan dipisahkan dari angka aktual. `source` periode di seri bisa `operational`, `historical`, `combined`, `dummy`, atau `missing`. `revenue` per periode bernilai `null` jika periode belum punya cakupan penuh. Pada kondisi itu, tampilkan jeda pada grafik dan nilai belum tersedia di tabel. Total pendapatan untuk rentang juga `null` jika ada cakupan yang belum lengkap. Agregasi mingguan mulai Senin. Kelompok pertama/terakhir dipotong sesuai rentang tanggal yang dipilih.
- Proyeksi yang ditampilkan untuk tiap horizon adalah baris tersimpan yang periodenya belum berakhir (tanggal selesai periode >= hari ini di zona usaha), dipilih yang paling awal; biasanya baris itu adalah perkiraan minggu dan bulan berjalan dari pembaruan job harian terakhir. Bila tidak ada baris yang memenuhi, statusnya mengikuti data tersimpan. Status `available` memuat nilai dan tanggal pembaruan. `insufficient_data` atau `not_configured` memuat `revenue: null` serta `reason`. Tren tetap tersedia saat proyeksi belum bisa dibuat.
- `method` pada `forecasts[]` adalah label sumber estimasi yang ditampilkan ke pengelola, misalnya nama model terpilih atau `baseline_rata_rata_bergerak` bila nilai berasal dari baseline sesuai FR-15. Hasil perkiraan disimpan di tabel `revenue_forecasts` pada ERD dan diperbarui oleh job peramalan harian, bukan dihitung ulang saat dashboard meminta. Jalur penulisannya mengikuti aturan repo bahwa hanya apps/api yang menulis ke database: job harian buatan Faried, disahkan ketua tim 16 Desember 2026 sebagai jalur pembaruan produksi menggantikan serah berkas mingguan DS dan impor Ridho, memanggil model DS di ai-service dan menulis hasilnya ke `revenue_forecasts` (rincian di bagian 12).

## 10. Aturan skema dan contoh pengujian

| Aturan skema | Penegakan |
|---|---|
| Master | Validasi SKU dan kode unik, serta nama produk atau mitra unik menurut bentuk ternormalisasi. Pertahankan referensi master dari transaksi historis. `partner_prices` unik pada `(partner_id, product_id)`. |
| Jenis transaksi | Barang masuk wajib memiliki `source`, dan field pembeli serta diskon transaksi kosong/nol. Item barang masuk tanpa harga jual, sumber harga, dan diskon penjualan. Penjualan wajib punya harga jual dan sumber per item. Penjualan ke mitra punya snapshot nama mitra dan `buyer_name` kosong. Aturan yang melibatkan header dan item divalidasi dalam operasi database yang sama. |
| Mutasi awal dan koreksi | Unique index parsial pada `stock_movements(transaction_item_id) WHERE correction_log_id IS NULL` memastikan paling banyak satu mutasi awal. Proses simpan atomik membuat satu untuk setiap item baru. Unique index pada `(correction_log_id, transaction_item_id)` untuk mutasi koreksi mencegah mutasi item ganda dalam satu koreksi. Gunakan FK komposit `(transaction_id, transaction_item_id)` dan `(transaction_id, correction_log_id)` ke tabel asal, dengan target `UNIQUE (transaction_id, id)`. Stok sebelum/sesudah tidak negatif dan selisihnya harus sesuai arah dan jumlah. Mutasi hanya ditambahkan. [Dokumentasi PostgreSQL](https://www.postgresql.org/docs/17/indexes-partial.html) |
| Revisi dan stok | `transactions.revision` mulai 1. Tiap koreksi menaikkan tepat satu dan log unik pada `(transaction_id, revision_after)`. Jumlah item unik per pasangan transaksi–produk. `products.stock` dan ledger diperbarui atomik. Stok ada satu satuan per produk. |
| Periode dan histori | Tidak ada periode tertutup. Histori impor unik pada `(date, source)` dan menyimpan definisi pendapatan. `idempotency_requests` unik per `(user_id, operation, request_key)`. |

Gunakan contoh `TRX-025` yang konsisten di semua layar. Basreng `5 bal × Rp14.000` dan Kerupuk `3 bal × Rp10.000` memberi Rp100.000 kotor. Potongan item Basreng Rp5.000, lalu potongan transaksi 10% × Rp95.000 = Rp9.500. Alokasi potongan transaksi Rp6.500 untuk Basreng dan Rp3.000 untuk Kerupuk. Rincian rekap memberi Basreng Rp58.500, Kerupuk Rp27.000, total penjualan **Rp85.500**, modal **Rp76.000**, dan laba **Rp9.500**. Untuk contoh ini, samakan satuan dan acuan harga dengan data master yang dipakai wizard.

| Skenario | Hasil yang diperiksa |
|---|---|
| Retry setelah koneksi putus | ID transaksi dan hasil sama; stok hanya berubah sekali. |
| Dua pengelola menjual stok terakhir | Hanya transaksi yang masih cukup stok yang tersimpan. Transaksi yang gagal tidak meninggalkan item atau mutasi sebagian. |
| Koreksi penjualan `5 → 4` | ID dan nomor sama, revisi naik, ada satu mutasi `masuk +1`, detail dan rekap memakai angka baru. |
| Koreksi penerimaan `20 → 18` saat stok aktual 1 | Simpan ditolak; stok asli dan revisi tetap berlaku. |
| Harga kosong saat simpan beberapa acuan | Respons menunjuk baris yang perlu diperbaiki; seluruh batch belum disimpan. |
| Buka katalog tanpa login, lalu cetak rekap dari dashboard | Katalog tidak mengirim harga/stok. Rekap dan cetak menunjukkan periode dan angka yang sama. |

## 11. Keputusan yang masih terbuka

| Topik | Perlakuan pada versi ini |
|---|---|
| Diskon pembeli langsung, nilai nol, dan laba negatif | DIPUTUSKAN 11 Des 2026 (Q-02 di PRD): Sony fleksibel tanpa kebiasaan diskon khusus, aturan permisif dipertahankan. Diskon untuk mitra dan pembeli langsung sampai gratis, penjualan di bawah modal diperbolehkan, peringatan hanya di tingkat total, penyimpanan tetap berhasil. |
| Koreksi dengan diskon yang sudah tidak valid | DIPUTUSKAN 5 Des 2026 (Q-03 di PRD): pengelola boleh menyesuaikan potongan nominal dalam alur koreksi yang sama; koreksi hanya tersimpan setelah potongan muat dalam basis baru, dan tetap ditolak bila masih melebihi. |
| Tutup buku | Tidak ada tutup buku (diputuskan 1 Des 2026 berdasarkan konfirmasi Sony). Tidak ada periode terkunci, endpoint penutupan, atau kode `PERIOD_CLOSED`. Stok bulanan tanggal 1-7 adalah hitung stok fisik di luar sistem. Laporan selalu dapat dibuka dan dicetak. |
| Analitik | DIPUTUSKAN 5 Des 2026 (Q-04 dan Q-05 di PRD): dataset historis adalah serahan tim data (`historical_daily_revenue`) dan impornya dijalankan sisi FS sebagai seed/upsert Prisma dengan kunci unik (tanggal, sumber); tanggal mulai operasional adalah hari pencatatan web mulai dipakai sungguhan pada Desember 2026 dan disimpan sebagai konfigurasi; ambang perkiraan mengikuti Q-05 (tampil bila minimal 14 dari 28 hari terakhir teramati, model penuh membutuhkan minimal 60 hari historis). Bentuk respons ketika proyeksi belum tersedia tetap mengikuti bagian 9. |
| Fitur di luar desain saat ini | Arsip produk diputuskan ketua tim 17 Desember 2026 dan diatur di bagian 3 (arsip dan aktifkan kembali, tanpa hapus permanen). Arsip mitra, hapus permanen produk atau mitra, dan penghapusan harga acuan belum punya aksi dashboard. Tautan kontak WhatsApp publik memakai profil usaha. |

## 12. Webhook WhatsApp dan penerjemah pesan bot

Bagian ini mengatur jalur bot pemilik sesuai PRD FR-16. Arsitekturnya mengikuti keputusan ketua tim 14 Desember 2026: penerjemah pesan berjalan di Express dan memanggil Gemini langsung, menyimpang dari rekomendasi mentoring 27 November 2026 yang menempatkan penerjemah di layanan AI terpisah; `apps/ai-service` (FastAPI) dipertahankan sebagai cadangan penerjemah dan penyaji peramalan. Kliennya bukan browser: pengirimnya adalah WAHA sebagai jalur WhatsApp produksi (Kapso resmi dinyatakan tidak dapat dipakai oleh ketua tim pada 15 Desember 2026) dan layanan AI internal. Endpoint di bagian ini tidak dapat diakses publik tanpa pemeriksaan yang tertulis di sini.

Urutan prioritas kanal (keputusan ketua tim 9 Desember 2026): WhatsApp adalah kanal utama. Jalur pertama adalah Kapso sebagai BSP. Bila Kapso tidak dapat dipakai, gerbang yang sama dijalankan lewat WAHA. Pemakaian WAHA adalah pengecualian yang disadari dari rekomendasi mentoring 27 November 2026, diambil karena prioritas kanal WhatsApp, dengan risiko pemblokiran nomor sebagai konsekuensinya. Telegram adalah fallback terakhir bila jalur WhatsApp tidak dapat dipakai sama sekali, dan mengikuti pola webhook serta gerbang yang sama. Pada 15 Desember 2026 ketua tim resmi menyatakan Kapso tidak dapat dipakai, jadi jalur WhatsApp produksi adalah WAHA dengan risiko pemblokiran nomor yang disadari, dan Telegram tetap fallback terakhir.

Detail gerbang Telegram (keputusan ketua tim 10 Desember 2026): route-nya `POST /webhooks/telegram`, diperiksa memakai header `X-Telegram-Bot-Api-Secret-Token` dan whitelist chat id pemilik, dengan urutan pemeriksaan yang sama seperti gerbang WhatsApp. Di produksi Telegram memanggil webhook ini
langsung. Staging tanpa domain (belum ada HTTPS) memakai service `telegram-poller` (`deploy/compose.yml`, profil
`polling`): service itu mengambil update lewat `getUpdates` lalu meneruskannya apa adanya ke route yang sama di
jaringan internal, lengkap dengan secret token, sehingga semua pemeriksaan di atas tetap berlaku. Polling tidak
dipakai di produksi. Satu token bot hanya boleh punya satu penerima: webhook atau poller.

Hosting (keputusan ketua tim 14-15 Desember 2026): frontend web di Vercel; backend API, bot, ai-service, dan WAHA di Google Cloud (akun Ridho) memakai kredit trial 300 dolar; database tetap Supabase region Singapura dengan pemegang Ridho dan tidak pindah ke Cloud SQL. Staging EC2 yang sudah berjalan bersifat sementara untuk uji sebelum pindah. Dokumentasi API (Swagger) di staging maupun produksi tidak boleh terbuka publik; matikan atau lindungi di balik sesi admin.

### Gerbang masuk: webhook di Express

| Method dan route | Pemeriksaan wajib | Hasil |
|---|---|---|
| `POST /webhooks/waha` | Jalur WhatsApp produksi. Verifikasi header `X-Webhook-Hmac`, lalu cek nomor pengirim ada di whitelist nomor pemilik (format lengkap di subbagian WAHA di bawah). | Nomor di luar whitelist: berhenti, tidak diteruskan, tidak ada perubahan data. Nomor berizin: isi pesan diterjemahkan Express lewat Gemini (mesin bawaan di bawah), atau diteruskan ke ai-service bila mesin cadangan yang dipilih. |
| `POST /webhooks/whatsapp` | Jalur BSP lama (Kapso, resmi dinyatakan tidak dapat dipakai 15 Desember 2026). Verifikasi tanda tangan webhook dari BSP, lalu cek nomor pengirim ada di whitelist nomor pemilik. | Sama seperti gerbang WAHA; tidak dipakai di produksi selama Kapso dinyatakan tidak dapat dipakai. |

Express adalah satu satunya penerima pesan WhatsApp. Ai-service tidak pernah menerima pesan langsung dari WhatsApp, WAHA, atau BSP.

- Tanda tangan webhook yang tidak sah ditolak dengan status 403 dan pesan dibuang. Nomor di luar whitelist dijawab 200 lalu pesannya dibuang tanpa diteruskan dan tanpa perubahan data, agar pengirim tidak memperoleh petunjuk mengenai daftar nomor yang diizinkan.
- Penjualan yang dibukukan lewat jalur bot dicatat dengan `recorded_by` akun admin pemilik yang terikat pada nomor whitelist. Aturan yang sama berlaku untuk barang masuk yang dibukukan lewat jalur bot.
- Nomor whitelist yang tidak terikat ke akun admin hanya dapat memakai intent baca (`cek_stok`, `tanya_ringkasan`, `daftar_mitra`, `bantuan`, dan `tanya_profil`); intent tulis (`catat_penjualan` dan `catat_barang_masuk`) wajib berasal dari nomor yang terikat ke akun admin, karena pembukuannya membutuhkan `recorded_by`.
- Panggilan Express ke ai-service membawa kunci rahasia bersama pada header `X-Internal-Key`, dan ai-service menolak panggilan tanpa kunci tersebut.
- Bila penerjemah tidak dapat dihubungi atau tidak menjawab, baik Gemini maupun ai-service cadangan, Express membalas ke pemilik bahwa layanan AI belum tersedia dan tidak ada perubahan data. Keadaan ini dicatat sebagai `503 AI_UNAVAILABLE` pada jalur internal.

### Format WAHA (jalur WhatsApp produksi)

Diputuskan ketua tim 15 Desember 2026 setelah Kapso resmi dinyatakan tidak dapat dipakai. WAHA berjalan
di Google Cloud bersama backend (tugas H-05) dan hanya dapat dijangkau dari jaringan internal atau
terlindungi API key; dashboard WAHA tidak boleh dibuka publik. Aturan konfirmasi pemilik, draft
konfirmasi 10 menit, dan intent sama persis seperti gerbang WhatsApp yang sudah ada di bagian ini.

- Route penerima: `POST /webhooks/waha`.
- Verifikasi: header `X-Webhook-Hmac` berisi HMAC-SHA512 heksadesimal atas body mentah permintaan,
  dihitung dengan kunci bersama yang hanya diketahui WAHA dan Express. Perbandingan tanda tangan
  memakai perbandingan constant-time. Header hilang atau tanda tangan tidak sah ditolak dengan
  status 403 dan pesan dibuang, tanpa perubahan data.
- Hanya event `message` dan `poll.vote` yang diproses. Event lain dijawab 200 lalu diabaikan.
- Bentuk payload adalah amplop `{ event, session, payload: { id, from, body, fromMe } }`. Field
  `from` berbentuk `nomor@c.us`. Pesan dengan `fromMe` bernilai benar dan pesan grup (`@g.us`)
  diabaikan.
- Nomor pengirim diambil dari `from` lalu dicek ke whitelist nomor pemilik. Nomor di luar whitelist
  dijawab 200 lalu pesannya dibuang diam-diam, tanpa diteruskan dan tanpa perubahan data.
- Idempotensi memakai `payload.id` sebagai id pesan, sama seperti id pesan BSP pada jalur lama,
  supaya pengiriman ulang webhook tidak memproses pesan yang sama dua kali.
- Kirim balasan: `POST {WAHA_BASE_URL}/api/sendText` dengan header `X-Api-Key` dan body
  `{ session, chatId, text }`, dengan `chatId` berbentuk `nomor@c.us` milik penerima.
- Polling konfirmasi (pengganti tombol balasan, yang tidak didukung WAHA engine GOWS): setiap
  balasan yang meminta YA atau BATAL untuk draf penjualan atau barang masuk diikuti
  `POST {WAHA_BASE_URL}/api/sendPoll` dengan body `{ session, chatId, poll: { name, options,
  multipleAnswers: false } }`. `options` selalu `["YA, simpan", "BATAL"]`. Kalimat penutup
  ringkasan menjadi "Pilih YA atau BATAL di polling berikut, atau ketik YA / BATAL." Mengetik YA
  atau BATAL tetap berlaku seperti biasa. Bila polling gagal dikirim, ringkasan tetap berlaku dan
  tidak ada pengiriman ulang.
- Pilihan polling datang sebagai event `poll.vote` dengan amplop `{ event, session, payload: { poll:
  { id, fromMe }, vote: { id, from, fromMe, selectedOptions } } }`. Event diproses hanya bila tanda
  tangan, sesi, dan whitelist lolos seperti pesan biasa, `vote.fromMe` salah, dan `poll.fromMe`
  benar (polling dikirim nomor bot). `vote.id` menjadi id pesan untuk idempotensi. Tepat satu
  pilihan `YA, simpan` diperlakukan sebagai YA dan `BATAL` sebagai BATAL. Pilihan kosong (ditarik),
  ganda, atau teks lain diabaikan tanpa balasan.
- Setiap polling terikat ke satu draf (id draf di memori proses, umur 10 menit). Pilihan pada polling
  yang drafnya sudah disimpan, dibatalkan, kedaluwarsa, diganti, milik nomor lain, atau tidak dikenal
  (misalnya setelah api restart) dijawab "Polling itu sudah tidak berlaku, jadi tidak ada data
  berubah." tanpa perubahan data. Polling tidak pernah menyimpan draf yang ringkasannya tidak
  dikirim bersama polling itu.

### Express ke ai-service: terjemahkan pesan (mesin cadangan)

| Method dan route | Request | Respons |
|---|---|---|
| `POST /internal/interpret` | `message_id` (id pesan dari WAHA atau BSP, untuk mencegah pemrosesan ganda), `text` (isi pesan persis seperti dikirim pemilik), `business_date` | `intent`, `items[]`, `partner_name_raw \| null`, `missing_fields[]`, `mentioned_date` (tanggal yang disebut pesan dalam bentuk tanggal ISO, atau `null` bila tidak ada), dan `answer_text \| null` (hanya untuk intent `tanya_profil`). |

- `intent` adalah label singkat dari intent classifier: `catat_penjualan`, `catat_barang_masuk`, `cek_stok`, `tanya_profil`, atau `di_luar_konteks`. Mesin bawaan di Express menambah `tanya_ringkasan`, `daftar_mitra`, dan `bantuan` (lihat subbagian berikutnya).
- `items[]` memuat `product_name_raw` (nama persis dari pesan), `product_id` (terisi bila nama cocok ke katalog resmi, `null` bila tidak dikenali), `matched` (boolean), `quantity`, `unit`, dan `stock`. Nama yang tidak dikenali tidak pernah ditebak: `matched=false` dan Express meminta pemilik memperjelas sebelum lanjut.
- Untuk `cek_stok`, ai-service membaca stok dari PostgreSQL (akses baca saja) dan mengembalikan `items[]` berisi `product_id` dan `stock` terkini. Express yang menyusun kalimat balasan ke pemilik.
- Untuk `catat_barang_masuk`, ai-service mengembalikan `items[]` berisi satu atau beberapa produk, `quantity`, dan `unit` seperti pada penjualan, tanpa penerima: `partner_name_raw` selalu `null`. Harga tidak dibaca dari pesan; pembukuan memakai harga beli tetap tiap produk seperti penerimaan manual batch di bagian 5. Produk yang sama tidak boleh muncul dua kali dalam satu pesan.
- `stock` pada `items[]` wajib terisi bilangan bulat nol atau lebih untuk intent `cek_stok`; untuk intent lain field ini tidak dipakai.
- `mentioned_date` diisi ai-service dari tanggal yang disebut pesan, termasuk kata relatif seperti "kemarin" yang diubah menjadi tanggal. Express membandingkannya dengan `business_date` untuk aturan tanggal pada butir 6 di bagian Konfirmasi dan penyimpanan. Selama ai-service belum mengisi field ini, Express memakai pemindaian teks pesan sebagai cadangan.
- Untuk `tanya_profil`, `answer_text` berasal dari RAG atas informasi statis (profil UMKM, SOP). RAG tidak dipakai untuk stok, harga, omzet, atau laba. Mesin bawaan di Express mengisinya dari `apps/api/src/bot/knowledge/profil-sop.md` dan konfigurasi `PUBLIC_*`, dengan pencarian vektor lewat `POST /internal/profile/search` di bawah; bila jawabannya tidak ada di dokumen, `answer_text` berisi kalimat bahwa info belum ada, tidak pernah tebakan. Bentuk respons tidak berubah.
- Untuk `di_luar_konteks`, `items[]` kosong dan Express membalas penolakan sopan.
- Ai-service tidak menulis apa pun ke database pada jalur mana pun.

### Penerjemah pesan di Express (mesin bawaan)

Disahkan ketua tim 14 Desember 2026, menyimpang dari rekomendasi mentoring 27 November 2026, dengan alasan bot yang sudah berjalan tidak diutak-atik menjelang demo dan jalur FastAPI tetap tersedia sebagai cadangan.

Bawaannya (`BOT_ENGINE=local`), pesan diterjemahkan di dalam Express (`apps/api/src/bot/nlu`) memakai Gemini
*function calling*. Jalur `POST /internal/interpret` di atas tetap tersedia sebagai mesin alternatif
(`BOT_ENGINE=ai-service`). Hasil terjemahan memakai bentuk yang sama dengan respons `/internal/interpret`,
ditambah tiga intent dan satu field:

| Intent | Arti | Balasan |
|---|---|---|
| `tanya_ringkasan` | Rekap penjualan yang sudah terjadi: jumlah terjual, omzet, laba. Bisa per toko, per produk, per periode. | Angka dihitung dari PostgreSQL dengan rumus yang sama dengan `GET /reports/sales-summary` (bagian 9). Tanpa toko: rincian per toko lalu total. Periode yang tidak jelas ditanyakan balik. |
| `daftar_mitra` | Mitra apa saja yang terdaftar | Nama mitra aktif saja, tanpa kontak |
| `bantuan` | Salam, "kamu siapa", "bot ini bisa apa" | Perkenalan dan contoh cara pakai |

- `period` (`{ from, to } \| null`) hanya untuk `tanya_ringkasan`. Nilainya dibaca kode dari ungkapan waktu yang
  ditulis pemilik ("hari ini", "minggu lalu", "tgl 1-10", "november"), bukan dari model.
- Keputusan Q-AI-1 (5 Desember 2026: pertanyaan omzet dan laba diarahkan ke dashboard) direvisi terbatas
  oleh ketua tim 14 Desember 2026 untuk **rekap penjualan yang sudah terjadi** lewat `tanya_ringkasan`.
  Perkiraan atau prediksi, rekap barang masuk, harga, koreksi, dan hapus transaksi tetap ditolak sopan
  dan diarahkan ke web.
- Model hanya memilih intent dan menyalin kata dari pesan. Produk, mitra, atau periode yang tidak ditulis
  pemilik dibuang kode. Nama mitra terdaftar disamarkan (`MITRA_n`) sebelum dikirim ke Gemini.
- Riwayat yang dikirim ke Gemini hanya berisi pesan pengelola yang nama mitranya sudah disamarkan.
  Balasan bot yang memuat harga, stok, omzet, atau laba dilarang ikut terkirim sebagai riwayat, supaya
  angka usaha Sony tidak keluar ke penyedia model. Riwayat pesan pengelola terakhir per pengirim
  (kedaluwarsa 30 menit, hanya di memori proses) boleh ikut dikirim supaya pertanyaan lanjutan seperti
  "kalau toko B?" bisa dipahami.
- Q-AI-4 DIPUTUSKAN ketua tim 16 Desember 2026, opsi A: bot mencatat diskon dan harga khusus dengan
  benar lewat WhatsApp, bukan diarahkan ke web. Format yang didukung: diskon item dan diskon transaksi
  dalam rupiah atau persen, serta harga khusus manual, mengikuti perhitungan penjualan §6. Ambiguitas
  cakupan potongan, total transaksi atau per item, ditanyakan sebelum konfirmasi dan tidak ditebak.
  Ringkasan konfirmasi menampilkan harga normal, potongan, dan nominal tercatat. Diskon yang melebihi
  basis ditolak. Pesan penjualan yang menyebut diskon atau harga khusus tidak boleh dicatat dengan
  diskon yang hilang diam-diam. Frasa harga yang dieja tanpa kata kunci berada di luar format
  terdokumentasi.
- Bila Gemini gagal, terlalu lambat (batas 8 detik), atau kuotanya habis (429), Express mencoba model cadangan.
  Bila cadangan juga gagal, perilakunya sama dengan `503 AI_UNAVAILABLE` di atas: pemilik menerima "Layanan AI
  belum tersedia. Tidak ada data berubah."

### Express ke ai-service: pencarian vektor RAG profil usaha dan SOP

Disahkan ketua tim 16 Desember 2026 (pilihan "FAISS di ai-service + embedding Gemini") supaya RAG `tanya_profil`
memakai embedding model dan vector database. Express tetap yang menyusun jawaban; ai-service hanya mencari bagian
catatan yang paling mirip.

| Method dan route | Request | Respons |
|---|---|---|
| `POST /internal/profile/search` | `question` (pesan pengelola, nama mitra sudah disamarkan `MITRA_n`, 1–1000 karakter), `sections[]` (1–50 bagian `{ id, title, text }` dari `apps/api/src/bot/knowledge/profil-sop.md` ditambah alamat dan kontak dari `PUBLIC_*`), `limit` (1–5, bawaan 3) | `hits[]` berisi `{ id, score }` urut dari paling mirip (`score` kemiripan kosinus −1 sampai 1), `embedding_model`, dan `vector_store` (`faiss`) |

- Wajib header `X-Internal-Key` seperti endpoint internal lain. Tanpa kunci: `401 INTERNAL_KEY_INVALID`. Body tidak
  sesuai: `422`.
- Embedding memakai Gemini (`GEMINI_EMBEDDING_MODEL`, bawaan `gemini-embedding-001`, 768 dimensi, task
  `RETRIEVAL_DOCUMENT` untuk bagian dan `RETRIEVAL_QUERY` untuk pertanyaan). Indeks FAISS disimpan di memori per
  sidik jari isi catatan + model, jadi bagian hanya di-embed ulang bila isinya berubah. Tidak ada yang ditulis ke
  database.
- Embedding gagal (kunci kosong, kuota, jaringan): `503 AI_UNAVAILABLE`. Express lalu memakai pencarian kata kunci
  dan tetap menjawab; pemilik tidak melihat kegagalan ini.
- Express mengirim ke Gemini hasil vektor (paling banyak `limit`) ditambah bagian teratas pencarian kata kunci yang
  belum ada, paling banyak 5 bagian. Isinya hanya catatan statis: stok, harga, omzet, dan laba tidak pernah lewat
  endpoint ini.

### Express ke ai-service: perkiraan omzet

Melengkapi bagian 9. Job peramalan harian (`scripts/forecast-job.mjs --daily`, sekali sehari pada jam
`FORECAST_JOB_HOUR` WIB) disahkan ketua tim 16 Desember 2026 sebagai jalur pembaruan perkiraan produksi
ke `revenue_forecasts`, menggantikan proses mingguan DS serah berkas dan Ridho impor. Tim DS dikabari,
bukan lagi penentu persetujuan. Job berjalan di Google Cloud bersama api, ai-service, dan WAHA dalam
H-05, memanggil model DS yang dilayani ai-service. Yang menulis database tetap apps/api. Ambang dan
aturan pemilihan perkiraan Q-05 yang lain tetap.

| Method dan route | Request | Respons |
|---|---|---|
| `POST /internal/forecast` | `as_of_date` (tanggal data terakhir, `YYYY-MM-DD`), `model?` = `hybrid` (bawaan) atau `sarimax`, `history[]` berisi 1–4000 baris `{ date, revenue }` | `as_of_date`, `model`, `forecasts[]`, `intervals[]`, `guidance` |

- Header `X-Internal-Key` wajib, sama seperti `/internal/interpret`.
- `history[].revenue` adalah omzet bersih harian dalam rupiah, berupa **integer JSON**. Ini pengecualian dari
  format string di bagian 1, karena jalur ini internal antarlayanan dan bukan untuk browser. `null` berarti hari
  tanpa data (bukan nol). Deret disusun dengan aturan sumber per hari yang sama dengan
  `GET /analytics/trends-forecast`.
- `forecasts[]` adalah baris siap simpan ke `revenue_forecasts`: `horizon` (`week` atau `month`), `period_from`,
  `period_to`, `revenue` (integer atau `null`), `status` (`available` atau `insufficient_data`), `method`,
  `reason`, `updated_at`. Periodenya minggu kalender (Senin–Minggu) dan bulan kalender sesudah `as_of_date`.
  Express memvalidasi baris ini dengan aturan impor yang sama sebelum menyimpan.
- `intervals[]` memuat rentang 80% (`omzet_rendah`, `omzet_tengah`, `omzet_tinggi`), `laba_perkiraan`,
  `keyakinan`, dan alasannya. `guidance` adalah panduan belanja stok berbentuk teks. Keduanya belum disimpan
  dan belum ditampilkan.
- Data kurang (gerbang Q-05: kurang dari 14 hari teramati dari 28 hari terakhir, atau kurang dari 60 hari
  historis; termasuk deret tanpa satu pun omzet) menghasilkan `200` dengan `status: insufficient_data`,
  `revenue: null`, dan `reason`. Ini bukan error.

| HTTP | Kode |
|---|---|
| `401` | `INTERNAL_KEY_INVALID`: header absen atau salah |
| `422` | Body tidak sesuai skema (validasi FastAPI), atau `FORECAST_INPUT_INVALID` bila model menolak masukan, misalnya tanggal di luar kalender libur (saat ini sampai 30 Juni 2027) |
| `500` | Kegagalan tak terduga, misalnya berkas model DS tidak ditemukan di `DS_DIR`; job mencatatnya sebagai error |

Job menulis log `forecast_refresh` dengan hasil `ok` atau `error`. Bila gagal, baris lama di `revenue_forecasts`
tetap dipakai dan dashboard tidak berubah.

### Konfirmasi dan penyimpanan

1. Untuk intent `catat_penjualan` dengan data lengkap dan semua produk `matched`, Express menyusun draf penjualan dari hasil terjemahan (penerima, sumber harga, jumlah, stok) memakai aturan yang sama dengan pratinjau penjualan di bagian 6, lalu mengirim ringkasannya ke pemilik lewat WhatsApp sebagai permintaan konfirmasi.
2. Penjualan hanya dibukukan setelah pemilik membalas menyetujui. Pembukuan memakai jalur simpan penjualan yang sama dengan dashboard, dengan `channel=whatsapp` dan kunci idempotensi berupa UUID versi 5 yang diturunkan dari `message_id` (tetap untuk pesan yang sama dan sah sebagai UUID menurut bagian 1), sehingga pengiriman ulang pesan yang sama oleh BSP tidak menggandakan transaksi.
3. Setelah tersimpan, Express membalas nomor transaksi, sisa stok, dan laba. Bila pemilik tidak menyetujui atau data kurang, tidak ada perubahan data.
4. Untuk intent `catat_barang_masuk` dengan data lengkap dan semua produk `matched`, Express menyusun satu draf barang masuk batch dari hasil terjemahan (seluruh produk, jumlah, satuan, stok sebelum dan sesudah tiap item) memakai aturan pembukuan batch yang sama dengan penerimaan manual di bagian 5, lalu mengirim satu ringkasannya ke pemilik lewat WhatsApp sebagai permintaan konfirmasi YA/BATAL atau poll. Balasan persetujuan mengikuti mekanisme yang sama dengan butir 2, termasuk daftar kata tetap dan masa berlaku draf 10 menit. Bila ada produk ambigu, tidak dikenal, terarsip, duplikat, satuan tidak cocok, atau jumlah tidak valid, Express tidak membuat draf yang dapat disimpan dan tidak mengubah stok item mana pun; pemilik diminta memperbaiki pesan atau mencatat lewat web.
5. Barang masuk hanya dibukukan setelah pemilik membalas menyetujui. Pembukuan memakai jalur simpan barang masuk batch yang sama dengan dashboard, sebagai satu transaksi atomik berisi seluruh item, dengan `source=pabrik`, `channel=whatsapp`, tanggal `business_date`, dan kunci idempotensi yang sama seperti butir 2 (UUID versi 5 dari `message_id`), sehingga pengiriman ulang pesan yang sama oleh BSP tidak menggandakan stok item mana pun.
6. Setelah tersimpan, Express membalas nomor transaksi dan stok terbaru tiap produk dalam batch. Bila pemilik tidak menyetujui, data kurang, ada produk ambigu/tidak dikenal/terarsip/duplikat, satuan tidak cocok, atau pesan menyebut tanggal selain `business_date`, tidak ada perubahan data dan pemilik diarahkan memperbaiki pesan atau mencatat lewat web.

Turunan kunci idempotensi (berlaku untuk butir 2 dan 5): namespace UUID adalah `6ba7b811-9dad-11d1-80b4-00c04fd430c8` (namespace URL menurut RFC 9562) dan namanya adalah `urn:sonysnacks:whatsapp:message:<message_id>`. Label operation pada tabel idempotensi: barang masuk lewat bot memakai `stock-in:whatsapp` (jalur web tetap `stock-in`) dan penjualan lewat bot memakai `sales:whatsapp`.

