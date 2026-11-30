# Aturan kerja repo SonySnacks

File ini aturan bersama untuk semua yang bekerja di repo ini, manusia maupun asisten AI. File ini hanya menunjuk ke dokumen di `docs/`. Isi dokumen tidak disalin ke sini, supaya kalau dokumen berubah cukup mengubah di satu tempat.

## Urutan baca sebelum mulai kerja

1. `docs/kontrak-antar-divisi.md` — kesepakatan antar divisi: siapa mengerjakan apa, serah terima antar divisi bentuknya apa, dan aturan bekukan kontrak. Ini jangkar repo ini.
2. `docs/PRD.md` — dokumen produk. Berlaku setelah PRD dibuat (di workflow tim ini PRD ditulis terakhir). Sebelum PRD ada, pegang `docs/papan-tugas.md`.
3. `docs/papan-tugas.md` — cari kode tugasmu. Kalau belum ada kode tugas untuk yang mau kamu kerjakan, berhenti dan tanya ketua tim dulu.
4. `docs/kontrak-api.md` — endpoint dan bentuk data yang jadi tanggung jawabmu.
5. `docs/erd.md` — tabel database dan relasinya.
6. `docs/git-workflow.md` — aturan branch, commit, dan Pull Request.
7. `AGENTS.md` di folder aplikasimu (`apps/web`, `apps/api`, atau `apps/ai-service`) — aturan lokal folder itu.

## Aturan bersama

- Kontrak API dan ERD versi 1 adalah hukum. Tidak boleh mengubah endpoint, bentuk data, atau skema database diam diam. Perubahan kontrak diusulkan ke ketua tim, dan dokumennya diperbarui sebelum kodenya berubah.
- Kerja hanya di folder aplikasimu. Menyentuh folder divisi lain harus seizin pemiliknya dan dicatat di PR.
- Setiap perubahan perilaku wajib memperbarui dokumen terkait di PR yang sama.
- Tidak ada kunci rahasia, token, atau file `.env` yang boleh ter-commit.
- Tidak ada data identitas toko atau sales yang boleh masuk repo. Dataset yang dibagikan hanya agregat harian atau mingguan.
- Satu branch untuk satu kode tugas. Tidak ada push langsung ke `main`. Aturan lengkap di `docs/git-workflow.md`.

## Batas arsitektur (tidak boleh dilanggar)

- Web hanya memanggil `apps/api`. Web tidak menyentuh database.
- `apps/api` adalah satu satunya yang menulis ke database, dan satu satunya gerbang pesan WhatsApp (validasi webhook dan whitelist nomor pemilik dilakukan di sini).
- `apps/ai-service` hanya membaca database. Semua operasi tulis dan hapus dilarang dari layanan ini.
- Data yang berubah ubah (stok, harga, omzet, laba) selalu diambil dari PostgreSQL, tidak dari RAG. RAG hanya untuk informasi statis seperti profil UMKM dan SOP.

## Urutan kebenaran kalau ada dokumen yang bertentangan

Project Plan dan Project Brief tim di atas PRD, PRD di atas dokumen teknis (`docs/kontrak-api.md`, `docs/erd.md`). Kalau menemukan pertentangan, tandai dan tanya ketua tim sebelum lanjut.
