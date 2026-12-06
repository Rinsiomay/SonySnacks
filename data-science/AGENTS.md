# Aturan lokal: data-science (Data Science)

Baca `AGENTS.md` di root repo dulu, lalu file ini.

## Wilayah

- Folder ini wilayah Data Science: dataset bersih dan kamus data dari catatan Sony Snack, eksperimen peramalan, dan bahan analitik. Pemilik: Ananta dan Rizki.
- `dataset/`: dataset final yang sudah dibersihkan beserta kamus datanya.
- `notebooks/`: notebook eksplorasi dan eksperimen.
- `hasil/`: laporan evaluasi dan keluaran peramalan yang diserahkan ke divisi lain.

## Aturan

- Yang masuk repo hanya dataset yang sudah dibersihkan. Kolom identitas toko dan sales (misalnya `nama_toko`, `daftar_toko`) wajib dibuang sebelum commit. Data mentah dari Sony tidak pernah masuk repo.
- Nilai 0 dan data hilang (NaN) adalah dua hal berbeda dan tidak boleh dicampur. Hari tanpa catatan bukan hari dengan penjualan 0.
- Bagian data yang catatannya hilang berurutan panjang tidak dipaksakan diisi; perlakuannya mengikuti keputusan sesi mentoring dan dicatat alasannya di laporan.
- Eksperimen peramalan dibandingkan pada potongan waktu kronologis yang sama, dengan MAE dan MAPE tercatat, pemenang dan alasannya tertulis di laporan evaluasi.
- Data contoh atau dummy wajib dilabeli dengan jelas sebagai data contoh.
- Hasil peramalan yang diserahkan ke Full-Stack mengikuti format yang disepakati pada tugas serah terima di papan tugas PRD §14 (kode `H`).
- Validasi isi file serah terima terhadap catatan sumber Sony adalah tugas Data Science. Impor ke database bukan wilayah folder ini: dilakukan Full-Stack lewat skrip seed/upsert dari CSV serah terima (Q-04 di `docs/PRD.md`).
