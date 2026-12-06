# Aturan lokal: data-science (Data Science)

Baca `AGENTS.md` di root repo dulu, lalu file ini.

## Wilayah

- Folder ini wilayah Data Science: dataset bersih dan kamus data dari catatan Sony Snack, eksperimen peramalan, dan bahan analitik. Pemilik: Ananta dan Rizki.
- `dataset/`: dataset final yang sudah dibersihkan beserta kamus datanya.
- `docs/`: catatan asal-usul data, yaitu proses digitalisasi buku catatan sampai menjadi dataset (`docs/digitalisasi_foto.md`).
- `notebooks/`: notebook berurutan: `00` data wrangling (gathering, assessing, cleaning pada `v1`), `01` EDA, `02` eksperimen peramalan.
- `scripts/` dan `tests/`: skrip pembersihan data, eksperimen, dan ekspor serah terima, beserta pengujian otomatisnya.
- `hasil/`: laporan evaluasi dan keluaran peramalan yang diserahkan ke divisi lain.

## Aturan

- Yang masuk repo hanya dataset yang sudah dibersihkan. Kolom identitas toko dan sales (misalnya `nama_toko`, `daftar_toko`) wajib dibuang sebelum commit. Data mentah dari Sony tidak pernah masuk repo. Itu juga berlaku untuk foto buku catatan, file Excel, transkripsi, dan dataset `v0` yang memuat rincian per toko: semuanya disimpan lokal (`.gitignore` sudah menahannya).
- Dokumen dan notebook tidak boleh memuat nama toko, kode toko, atau angka per toko. Temuan tentang pembeli hanya boleh berupa agregat. Pengujian `test_no_per_store_codes_or_stale_paths_in_deliverables` memeriksanya.
- Nilai 0 dan data hilang (NaN) adalah dua hal berbeda dan tidak boleh dicampur. Hari tanpa catatan bukan hari dengan penjualan 0.
- Bagian data yang catatannya hilang berurutan panjang tidak dipaksakan diisi; perlakuannya mengikuti keputusan sesi mentoring dan dicatat alasannya di laporan.
- Eksperimen peramalan dibandingkan pada potongan waktu kronologis yang sama, dengan MAE dan MAPE tercatat, pemenang dan alasannya tertulis di laporan evaluasi.
- Data contoh atau dummy wajib dilabeli dengan jelas sebagai data contoh.
- Hasil peramalan yang diserahkan ke Full-Stack mengikuti format yang disepakati pada tugas serah terima di papan tugas PRD §14 (kode `H`). Isi `hasil/handoff/` dipakai divisi lain (path `HANDOFF_GUIDE_FS_AE.md` dirujuk dari `AGENTS.md` api, web, dan ai-service). Jangan mengganti nama file atau kolom di sana tanpa mengabari pemilik divisi itu.
- Perkiraan contoh di `hasil/handoff/` dibuat seolah-olah pada akhir Blok 1 (12 Oktober 2025), bukan perkiraan terkini. Setiap dokumen yang menyebutnya wajib menuliskan bahwa itu contoh.
- Dataset yang sudah dibagikan tidak ditimpa. Koreksi data menjadi versi baru dengan kamus data sendiri.
- Validasi isi file serah terima terhadap catatan sumber Sony adalah tugas Data Science. Impor ke database bukan wilayah folder ini: dilakukan Full-Stack lewat skrip seed/upsert dari CSV serah terima (Q-04 di `docs/PRD.md`).
