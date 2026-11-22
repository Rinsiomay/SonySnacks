# SonySnacks

Repo capstone tim A26-CS134.

Sony Snack adalah distributor makanan ringan. Selama ini stok dicatat di buku tulis dan laba bersih dihitung manual pakai kalkulator tiap akhir bulan. Kami membuat aplikasi web supaya pencatatan itu pindah ke sistem: stok tercatat setiap ada barang masuk dan keluar, dan margin tiap produk terhitung dari harga beli dan harga jualnya.

## Isi repo

- `apps/web`, frontend Next.js + React + Tailwind. Isinya halaman katalog untuk pelanggan, dasbor katalog untuk pemilik, dan dasbor analitik penjualan.
- `apps/api`, backend Node.js + Express dengan database PostgreSQL (Supabase). Bot WhatsApp terhubung ke backend ini.
- `docs`, tempat Project Brief, ERD, dan kontrak API.

Frontend dan backend jalan terpisah. Web meminta data ke api, api yang mengambilnya dari database.

## Rules

- Jangan push langsung ke `main`. Kerja di branch sendiri, misalnya `feat/dasbor-katalog`, lalu buka Pull Request.
- PR direview dulu sebelum merge, dan template PR-nya diisi.
- File `.env` tidak boleh ikut ter-commit, isinya kunci rahasia masing masing. `node_modules` sudah ditangani `.gitignore`.

## Status

Project Plan kami sudah diterima pada 19 November 2026. Catatan asesor kami bahas bersama tim dan hasilnya kami tulis di Project Brief.

Periode pembangunan 20 November sampai 20 Desember 2026. Cara menjalankan aplikasi akan ditulis di sini setelah kodenya dibuat.
