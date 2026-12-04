# Aturan lokal: apps/ai-service (FastAPI, Python)

Baca `AGENTS.md` di root repo dulu, lalu file ini.

## Wilayah

- Folder ini layanan AI: intent classifier, LLM, dan pengambilan data baca untuk menjawab kebutuhan chatbot WhatsApp pemilik.

## Aturan

- Layanan ini HANYA membaca database. Menulis, mengubah, atau menghapus data dari sini dilarang keras. Semua penyimpanan dilakukan `apps/api`.
- Pesan hanya diterima dari `apps/api`, tidak pernah langsung dari WhatsApp.
- Alur pesan ditentukan intent classifier yang menghasilkan label intent singkat, lalu percabangan if/elif/else di aplikasi. Pertanyaan di luar konteks ditolak atau diarahkan dengan sopan.
- RAG hanya untuk informasi statis: profil UMKM dan SOP. Data stok, harga, omzet, dan laba selalu diambil dari PostgreSQL lewat query baca.
- Hasil terjemahan pesan pemilik harus terstruktur (nama produk, jumlah, tujuan) dan nama produk dicocokkan ke katalog resmi. Nama yang tidak dikenali tidak boleh ditebak, kembalikan sebagai tidak dikenali supaya api bisa meminta konfirmasi.
- Evaluasi layanan (termasuk pengujian pertanyaan di luar konteks) didokumentasikan di README repo.
- Ringkasan perkiraan untuk chatbot (rentang perkiraan dan estimasi laba) diambil dari keluaran Data Science sesuai panduan serah terima `data-science/hasil/handoff/HANDOFF_GUIDE_FS_AE.md`. Keputusan perkiraan yang berlaku tercatat di Q-05 pada `docs/PRD.md`.
