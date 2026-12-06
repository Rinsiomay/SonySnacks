# Kontrak antar divisi

Dokumen ini jangkar cara kerja tim di repo ini. Isinya kesepakatan tingkat divisi: siapa mengerjakan apa, serah terima antar divisi bentuknya apa, dan aturan main supaya tidak ada divisi yang harus menunggu divisi lain selesai.

Dokumen ini bukan kontrak API. Kontrak API (`docs/kontrak-api.md`) isinya rincian teknis: endpoint, data yang dikirim dan diterima, dan contoh bentuknya. Dokumen ini isinya kesepakatan di atasnya: pembagian wilayah dan janji antar divisi.

## Pembagian wilayah

- **Full-Stack, web** (`apps/web`): katalog publik, dasbor katalog pemilik, dasbor analitik penjualan. Pemilik: Rindra.
- **Full-Stack, api** (`apps/api`): backend Express, gerbang webhook WhatsApp, dan satu satunya penulis ke database.
- **Next-Gen AI** (`apps/ai-service`): layanan FastAPI, intent classifier dan LLM penerjemah pesan pemilik. Pemilik: Faried.
- **Data Science** (`data-science`): dataset bersih dan kamus data dari catatan Sony Snack, eksperimen peramalan, dan bahan analitik. Pemilik: Ananta dan Rizki.

Setiap divisi bekerja di foldernya. Menyentuh folder divisi lain harus seizin pemiliknya.

## Serah terima antar divisi

- **Web ke api**: web meminta data lewat endpoint di kontrak API. Web tidak menunggu api jadi untuk mulai, web memakai data contoh yang bentuknya persis kontrak.
- **Api ke ai-service**: api meneruskan isi pesan pemilik lewat HTTP dan menerima kembali hasil terjemahan terstruktur. Ai-service tidak pernah menerima pesan langsung dari WhatsApp.
- **Ai-service ke api**: hasil terjemahan selalu dikembalikan ke api. Ai-service tidak menyimpan apa pun ke database, semua penyimpanan dilakukan api setelah konfirmasi ke pemilik.
- **Data Science ke Full-Stack**: dataset bersih beserta kamus datanya, dalam format yang disepakati di papan tugas (kode `H`). Dataset yang dibagikan tidak memuat identitas toko atau sales, hanya agregat. Impor seri historis ke database dilakukan Full-Stack lewat skrip seed/upsert dari CSV serah terima ini (Q-04 di PRD): Data Science memvalidasi isi file terhadap catatan Sony, Full-Stack memvalidasi jumlah baris, total nilai, dan tampilan setelah impor.
- **Full-Stack ke Data Science**: akses baca ke data agregat di database untuk kebutuhan analitik dan peramalan.

Setiap serah terima yang ditunggu divisi lain dicatat sebagai tugas berkode `H` di papan tugas pada PRD §14, lengkap dengan ukuran selesainya.

## Aturan bekukan kontrak

- Kontrak API dan ERD diturunkan dari UI Spec, disepakati bersama, lalu dibekukan sebagai versi 1.
- Setelah dibekukan, semua divisi bekerja mengikuti versi itu dan mulai bersamaan memakai data contoh. Tidak ada divisi yang menunggu divisi lain selesai untuk memulai bagiannya.
- Perubahan kontrak hanya lewat ketua tim: divisi mengusulkan, ketua memutuskan, dokumen diperbarui, semua divisi dikabari. Mengubah kontrak diam diam dilarang.
- Bukti kontraknya benar adalah satu alur yang jalan ujung ke ujung (layar sampai database). Alur pertama yang dibuktikan adalah daftar produk di katalog.
