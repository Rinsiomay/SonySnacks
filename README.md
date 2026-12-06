# SonySnacks

Repo capstone tim A26-CS134 (program Asah 2026).

Sony Snack adalah distributor makanan ringan. Selama ini stok dicatat di buku tulis dan laba bersih dihitung manual pakai kalkulator tiap akhir bulan. Kami membuat aplikasi web supaya pencatatan itu pindah ke sistem: stok tercatat setiap ada barang masuk dan keluar, margin tiap produk terhitung dari harga beli dan harga jualnya, dan pemilik bisa mencatat penjualan cukup lewat chat WhatsApp.

## Yang dibangun

- **Katalog publik** untuk pelanggan: daftar produk berupa foto, nama, dan deskripsi. Harga dan stok tidak ditampilkan karena privat, sesuai permintaan Sony.
- **Dasbor pemilik**: kelola produk dan stok, lihat catatan penjualan.
- **Dasbor analitik penjualan**: omzet, laba, dan produk terlaris, plus prediksi sederhana dari data historis.
- **Chatbot WhatsApp khusus pemilik**: pemilik mencatat stok dan penjualan dengan bahasa sehari hari, sistem menerjemahkannya jadi data terstruktur. Chatbot ini untuk pencatatan pribadi pemilik, bukan untuk pelanggan memesan.

## Arsitektur

Tiga bagian, jalan terpisah, ngomong lewat API:

- `apps/web`, frontend Next.js. Isinya katalog publik, dasbor katalog pemilik, dan dasbor analitik.
- `apps/api`, backend Node.js + Express. Ini gerbang satu satunya: menerima webhook WhatsApp, memeriksa nomor pengirim adalah nomor pemilik, dan satu satunya bagian yang menulis ke database PostgreSQL (lewat Prisma, validasi Joi).
- `apps/ai-service`, layanan AI Python + FastAPI. Isinya intent classifier dan LLM yang menerjemahkan pesan pemilik jadi data terstruktur. Layanan ini hanya membaca database, tidak pernah menulis atau menghapus data.
- `data-science`, wilayah Data Science. Isinya dataset bersih dan kamus data, notebook eksperimen peramalan, dan hasil evaluasi. Data mentah dari Sony tidak masuk repo ini.

Alurnya: pesan WhatsApp masuk ke api, api memeriksa pengirimnya, lalu meneruskan isi pesan ke ai-service untuk diterjemahkan. Hasil terjemahan dikonfirmasi balik ke pemilik, dan hanya api yang menyimpan hasilnya ke database. Web meminta data ke api, api yang mengambilnya dari database. Web dan ai-service tidak menyentuh database secara langsung untuk menulis.

## Isi repo

- `docs/kontrak-antar-divisi.md`, kesepakatan pembagian wilayah dan serah terima antar divisi, jangkar cara kerja tim.
- `docs/PRD.md`, dokumen produk. Papan tugas tim ada di dalamnya, di §14.
- `docs/kontrak-api.md`, daftar endpoint dan bentuk data antar bagian.
- `docs/erd.md`, tabel database dan relasinya.
- `docs/git-workflow.md`, aturan branch, commit, dan Pull Request.
- `AGENTS.md` di root dan di tiap folder aplikasi: aturan kerja untuk asisten AI dan anggota tim. File ini hanya menunjuk ke dokumen di `docs/`, isinya tidak disalin ulang.

## Tim

Tim A26-CS134:

- Rindra Satriatama Putra (Full-Stack, ketua tim)
- Muhammad Ridho Al Ghifahri (Full-Stack)
- Muhammad Rizky Fajar (Full-Stack)
- Ananta Galih Mahardhika (Data Science)
- Rizki Utama Fauzi (Data Science)
- Muhammad Faried Risky Feriawan (Next-Gen AI)

## Cara kerja tim

- Kontrak API dan ERD diturunkan dari UI Spec, disepakati bersama, lalu dibekukan sebagai versi 1. Perubahan kontrak hanya lewat ketua tim.
- Semua divisi mulai bersamaan memakai data contoh yang bentuknya persis kontrak, jadi tidak ada divisi yang menunggu divisi lain selesai.
- Jangan push langsung ke `main`. Satu tugas satu branch, namanya `divisi/kode-tugas-ringkasannya`, lalu buka Pull Request dengan template yang tersedia.
- Setiap PR direview ketat dulu sebelum merge. Yang merge ke `main` hanya ketua tim.
- File `.env` tidak boleh ikut ter-commit, isinya kunci rahasia masing masing. `node_modules` sudah ditangani `.gitignore`.
- Data identitas toko dan sales tidak boleh masuk repo. Dataset yang dibagikan hanya agregat harian atau mingguan.

Aturan lengkapnya ada di `docs/git-workflow.md`.

## Status

Project Plan kami sudah diterima pada 19 November 2026. Sesi mentoring pertama dengan advisor sudah berjalan pada 27 November 2026, arah arsitektur dan kanal WhatsApp di repo ini mengikuti hasil sesi tersebut.

Periode pembangunan 20 November sampai 20 Desember 2026. Cara menjalankan aplikasi akan ditulis di sini setelah kodenya dibuat.
