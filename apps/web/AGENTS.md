# Aturan lokal: apps/web (frontend Next.js)

Baca `AGENTS.md` di root repo dulu, lalu file ini.

## Wilayah

- Folder ini frontend: katalog publik, dasbor katalog pemilik, dasbor analitik penjualan.
- UI mengikuti UI Spec yang sudah disepakati ketua tim. Perubahan desain besar diusulkan dulu, tidak langsung diubah.

## Aturan

- Web hanya memanggil API di `apps/api`. Tidak ada akses database dari sini.
- Bentuk data yang diminta dan ditampilkan harus persis contoh di `docs/kontrak-api.md`. Kalau kontrak kurang, usulkan perubahan kontrak ke ketua tim, jangan mengarang bentuk data sendiri.
- Selama backend belum jadi, pakai data contoh yang bentuknya persis kontrak.
- Margin dan angka analitik datang dari api, bukan dihitung ulang di web.
- Katalog publik tidak boleh menampilkan data dasbor pemilik atau analitik privat.
- PR yang mengubah tampilan wajib menyertakan screenshot.
