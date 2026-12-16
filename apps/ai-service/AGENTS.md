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
- Definisi intent, aturan batas, dan dataset contoh pesan ada di `docs/definisi-intent.md` dan `data/intent_dataset_v0.jsonl`; alur percakapan di `docs/flowchart-percakapan.md` (AI-02). Jalankan `python apps/ai-service/scripts/validate_dataset.py` setiap kali dataset diubah.
- Bot v1 melayani 8 label intent kontrak §12 sesuai `docs/definisi-intent.md` §1: `catat_penjualan`, `catat_barang_masuk` (ditambahkan 9 Des 2026 lewat Q-AI-7), `cek_stok`, `tanya_ringkasan`, `daftar_mitra`, `bantuan`, `tanya_profil`, dan `di_luar_konteks`. Dataset ai-service (`data/intent_dataset_v0.jsonl`) hanya memuat 6 di antaranya; `daftar_mitra` dan `bantuan` ditangani mesin Express. Pertanyaan omzet, laba, dan perkiraan diarahkan ke dashboard Analitik (Q-AI-1, diputuskan 5 Des 2026), kecuali rekap penjualan yang sudah terjadi lewat `tanya_ringkasan` (revisi terbatas ketua tim 14 Des 2026, kontrak §12). Perkiraan tetap tidak dijawab bot. Bila nanti intent perkiraan ditambahkan lewat perubahan kontrak, angkanya diambil dari keluaran Data Science sesuai panduan serah terima `data-science/hasil/handoff/HANDOFF_GUIDE_FS_AE.md` dan keputusan perkiraan di Q-05 pada `docs/PRD.md`.
