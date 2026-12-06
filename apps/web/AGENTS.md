# Aturan lokal: apps/web (frontend Next.js)

Baca `AGENTS.md` di root repo dulu, lalu file ini.

## Wilayah

- Folder ini frontend: katalog publik, dasbor katalog pemilik, dasbor analitik penjualan.
- UI mengikuti UI Spec yang sudah disepakati ketua tim. Perubahan desain besar diusulkan dulu, tidak langsung diubah.

## Implementasi halaman dari Pencil

- Sebelum mengodekan halaman baru atau mengubah tampilan halaman yang ada, pastikan ada Node ID spesifik dari file `SonySnack.pen` untuk setiap halaman dan varian yang dikerjakan. Node ID harus diberikan oleh ketua tim; jika belum diberikan, BERHENTI dan minta, jangan menebak, mengganti dengan frame lain, atau mengarang tampilan. Baca node yang dirujuk melalui MCP Pencil sebelum menulis kode tampilan.
- Daftar layar resmi, jenisnya, dan statusnya ada di `docs/PRD.md` §14 (Daftar layar web). Layar utama memakai kerangka dashboard; alur wizard (desain tanpa sidebar, misalnya Tambah Produk, Catat Penjualan, Koreksi Transaksi) dibangun sebagai rute sendiri di dalam area dashboard TANPA kerangka sidebar, penjaga sesi tetap berlaku, dan selesai atau batal kembali ke layar induknya. Wizard tidak menjadi tujuan menu navigasi.
- Aturan Node ID ini berlaku untuk agent lokal ketua tim yang punya akses file `SonySnack.pen`. Agent lain yang tidak punya akses file itu bekerja dari `tokens.css`, komponen yang sudah ada, dan screenshot desain, dan tidak boleh mengklaim sudah membaca node desain.
- Rakit halaman dari komponen React. Cek `src/components/shared` dan `src/components/features` lebih dulu, lalu pakai komponen yang cocok. Simpan komponen baru yang dipakai lintas fitur di `src/components/shared` dan komponen khusus fitur di `src/components/features/<fitur>`. Gunakan `page.tsx` untuk menyusun komponen halaman.
- Gunakan frame `tbV9S` sebagai acuan komponen bersama dan `K5djp` sebagai acuan Design System. Ambil warna, tipografi, dan jarak dari `src/app/tokens.css`.

## Aturan

- Web hanya memanggil API di `apps/api`. Tidak ada akses database dari sini.
- Bentuk data yang diminta dan ditampilkan harus persis contoh di `docs/kontrak-api.md`. Kalau kontrak kurang, usulkan perubahan kontrak ke ketua tim, jangan mengarang bentuk data sendiri.
- Selama backend belum jadi, pakai data contoh yang bentuknya persis kontrak.
- Margin dan angka analitik datang dari api, bukan dihitung ulang di web.
- Katalog publik tidak boleh menampilkan data dasbor pemilik atau analitik privat.
- PR yang mengubah tampilan wajib menyertakan screenshot.
- Kartu perkiraan di dasbor analitik mengikuti panduan serah terima `data-science/hasil/handoff/HANDOFF_GUIDE_FS_AE.md`, termasuk label method dan status datanya. Keputusan perkiraan yang berlaku tercatat di Q-05 pada `docs/PRD.md`.
