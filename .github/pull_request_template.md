## Kode tugas
<!-- Contoh: FS-03. Ambil dari papan tugas di PRD §14. Tanpa kode tugas, PR tidak direview. -->

## Yang dikerjain
<!-- Satu PR satu tugas. Jelasin singkat: layar apa, endpoint apa, atau data apa. -->

## Layar / endpoint yang kena
<!-- Contoh: GET /products, halaman katalog. Kalau ubah kontrak, tulis di sini. -->

## Cara ngetes
<!-- Langkah yang kamu jalanin sendiri, biar reviewer tinggal ngulang. -->
<!-- Contoh: 1. Jalankan apps/web, 2. Buka halaman katalog, 3. Daftar produk muncul. -->

## Checklist pengirim (wajib centang semua)
- [ ] Satu PR ini cuma ngerjain satu kode tugas.
- [ ] Kodenya ngikutin kontrak API v1. Kalau kontrak berubah, docs/kontrak-api.md sudah diperbarui dan tim sudah dikabari.
- [ ] Data yang dikirim dan diterima bentuknya persis contoh di kontrak.
- [ ] Tidak ada kunci, token, atau password yang ikut ke-commit.
- [ ] Tidak ada data identitas toko atau sales (nama toko, daftar toko) yang ikut ke-commit atau ke-seed.
- [ ] Kalau ini nyentuh WhatsApp atau AI, cek bagian larangan di bawah sudah aman.
- [ ] Sudah dites sendiri dengan cara di atas, dan hasilnya ditulis.

## Larangan keras (kalau ada satu saja yang kena, PR ditolak)
- [ ] AI atau SQL Agent TIDAK nulis atau hapus data langsung ke database. Semua tulis lewat Express + Prisma.
- [ ] Pesan WhatsApp TIDAK lewat langsung ke FastAPI. Harus lewat Express dulu: validasi webhook + cek whitelist nomor pemilik.
- [ ] TIDAK pakai gateway tidak resmi di luar keputusan kanal: OpenWA tetap dilarang, WAHA adalah jalur produksi WhatsApp sejak Kapso resmi dinyatakan tidak dapat dipakai pada 15 Desember 2026, Telegram fallback terakhir (lihat kontrak §12).
- [ ] TIDAK pakai mode coexisting Kapso.
- [ ] RAG TIDAK dipakai buat data yang berubah ubah (stok, harga, omzet, laba). Data itu ambil dari PostgreSQL.
- [ ] Katalog publik TIDAK nampilin data dasbor admin atau analitik privat.
- [ ] Endpoint tulis TIDAK tanpa validasi Joi.

## Catatan buat reviewer
<!-- Hal yang perlu diperhatikan reviewer, kalau ada. Kosongkan kalau tidak ada. -->
