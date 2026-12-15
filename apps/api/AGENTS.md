# Aturan lokal: apps/api (backend Express)

Baca `AGENTS.md` di root repo dulu, lalu file ini.

## Wilayah

- Folder ini backend dan gerbang satu satunya sistem: webhook WhatsApp, otorisasi pengirim, dan semua akses tulis ke database PostgreSQL lewat Prisma.

## Aturan

- Setiap pesan WhatsApp yang masuk wajib divalidasi di sini: verifikasi webhook dan cek nomor pengirim ada di whitelist nomor pemilik UMKM. Pesan dari nomor tidak dikenal tidak diteruskan ke mana pun.
- Pesan tidak pernah diteruskan langsung dari WhatsApp ke ai-service tanpa lewat folder ini.
- Semua operasi tulis dan hapus ke database hanya dari sini, lewat Prisma, setelah parameter lolos validasi skema Joi.
- Kontrak dengan ai-service: api mengirim isi pesan lewat HTTP (Axios), ai-service mengembalikan hasil terjemahan terstruktur. Hasilnya dikonfirmasi balik ke pemilik sebelum disimpan.
- Jawaban API mengikuti bentuk di `docs/kontrak-api.md`, termasuk format errornya.
- Kanal WhatsApp mengikuti kontrak §12: Kapso resmi dinyatakan tidak dapat dipakai oleh ketua tim pada 15 Desember 2026, jadi WAHA adalah jalur produksi WhatsApp dan Telegram fallback terakhir. OpenWA tetap dilarang. Mode coexisting Kapso dilarang. Hosting produksi: frontend di Vercel, backend/bot/ai-service/WAHA di Google Cloud (tugas deploy H-05), database tetap Supabase.
- Pisahkan endpoint katalog publik dari endpoint dasbor dan analitik privat.
- Seri historis dan hasil perkiraan dari Data Science dikonsumsi mengikuti panduan serah terima `data-science/hasil/handoff/HANDOFF_GUIDE_FS_AE.md`. Keputusan perkiraan yang berlaku (data minimum, jadwal pembaruan, penanda method) tercatat di Q-05 pada `docs/PRD.md`.
- Impor seri historis ke `historical_daily_revenue` dilakukan lewat skrip seed/upsert dari CSV serah terima Data Science, aman dijalankan ulang karena unik `(date, source)`; setelah impor, validasi jumlah baris, total pendapatan, dan tampilan grafik (Q-04 di `docs/PRD.md`). Kontrak API v1 tidak menyediakan endpoint unggah CSV.
