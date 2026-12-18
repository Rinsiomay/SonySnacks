# Flowchart percakapan bot pemilik (AI-02)

**Status** Disetujui ketua tim lewat merge PR AI-02 (16 Des 2026). Isi diselaraskan dengan kode `main` per 16 Des 2026. Definisi tiap intent ada di [definisi-intent.md](definisi-intent.md).
**Dasar** PRD FR-16, kontrak API §5, §6, dan §12.

Pembagian peran mengikuti batas arsitektur repo: Express (`apps/api`) adalah satu-satunya gerbang WhatsApp dan satu-satunya penulis database. Sejak keputusan ketua tim 14 Des 2026, penerjemah bawaan berjalan di Express dan memanggil Gemini langsung (`BOT_ENGINE=local`). ai-service (`POST /internal/interpret`) adalah mesin cadangan (`BOT_ENGINE=ai-service`) dan hanya membaca database. Kedua mesin mengembalikan bentuk hasil yang sama, jadi alur di bawah berlaku untuk keduanya.

## 1. Gerbang masuk

```mermaid
flowchart TD
    A([Pemilik kirim pesan]) --> B{Kanal}
    B -- WhatsApp produksi --> B1[Express: POST /webhooks/waha]
    B -- Telegram, fallback terakhir --> B2[Express: POST /webhooks/telegram]
    B1 --> C1{Header X-Webhook-Hmac sah?}
    B2 --> C2{Header X-Telegram-Bot-Api-Secret-Token sah?}
    C1 -- tidak --> X0([403, pesan dibuang, tidak ada perubahan data])
    C2 -- tidak --> X0
    C1 -- ya --> E0{Event message, bukan fromMe, bukan grup?}
    E0 -- tidak --> X1([200, diabaikan])
    E0 -- ya --> D{Pengirim ada di whitelist pemilik?}
    C2 -- ya --> D
    D -- tidak --> X1b([200, pesan dibuang diam-diam, tidak ada perubahan data])
    D -- ya --> E{message_id sudah pernah diproses?}
    E -- ya --> X2([Abaikan pengiriman ulang])
    E -- tidak --> F{Ada draf aktif untuk pengirim ini?}
    F -- draf penjualan atau barang masuk --> K[Ke alur konfirmasi, bagian 4]
    F -- klarifikasi harga --> H0[Ke alur diskon, bagian 3]
    F -- tidak ada --> G[Terjemahkan pesan: Gemini di Express, atau ai-service bila mesin cadangan dipilih]
    G -- gagal, timeout 8 detik, atau 429 di model utama dan cadangan --> X3([Bot: Layanan AI belum tersedia. Tidak ada data berubah])
    G --> H{intent}
    H --> I[Ke alur per intent, bagian 2]
```

Penjelasan singkat:

- Jalur Kapso lama (`POST /webhooks/whatsapp`) memakai pemeriksaan yang sama, tetapi tidak dipakai di produksi sejak 15 Des 2026.
- Riwayat yang ikut dikirim ke Gemini hanya pesan pengelola dengan nama mitra disamarkan (`MITRA_n`). Balasan bot tidak pernah ikut terkirim (kontrak §12, AI-03).

## 2. Alur per intent

```mermaid
flowchart TD
    H{intent}

    H -- di_luar_konteks --> O1([Bot: tolak sopan, arahkan ke dashboard web untuk koreksi, perkiraan, rekap barang masuk, pertanyaan atau ubah harga acuan. Diskon dan harga khusus di pesan penjualan bukan di sini: dicatat lewat catat_penjualan, bagian 3])
    H -- bantuan --> BA([Bot: perkenalan dan contoh cara pakai])
    H -- daftar_mitra --> DM([Bot: nama mitra aktif saja, tanpa kontak])
    H -- tanya_profil --> P0[Ambil bagian profil/SOP: vektor FAISS di ai-service + kata kunci; vektor gagal = kata kunci saja]
    P0 --> P1{Gemini menemukan jawaban di bagian itu?}
    P1 -- ya, dengan sumber yang sah --> P2([Bot: jawaban + sumber])
    P1 -- tidak ada di catatan --> P3([Bot: info itu belum ada, tidak menebak])
    P1 -- Gemini gagal --> P4{Bagian teratas cocok kuat?}
    P4 -- ya --> P5([Bot: kutip bagian itu apa adanya])
    P4 -- tidak --> P3

    H -- cek_stok --> S1{Semua produk dikenali?}
    S1 -- tidak --> S2([Bot: produk X tidak dikenal, mohon perjelas])
    S1 -- ya --> S3([Bot: stok terkini dari PostgreSQL per produk dengan satuan; tanpa produk berarti semua])

    H -- tanya_ringkasan --> R1{Periode terbaca dari teks?}
    R1 -- tidak --> R2([Bot: periodenya belum jelas, beri contoh])
    R1 -- ya --> R3([Bot: jumlah terjual, omzet, laba dari PostgreSQL dengan rumus sales-summary])

    H -- catat_penjualan --> J0{Tanggal pesan = business_date?}
    J0 -- tidak --> J0x([Bot: penjualan lewat bot hanya hari ini, catat lewat web])
    J0 -- ya --> J0a{Nomor terikat ke akun admin?}
    J0a -- tidak --> J0b([Bot: nomor belum terikat akun admin, catat lewat web])
    J0a -- ya --> J0c{Hanya satu penerima di pesan?}
    J0c -- tidak, misalnya mitra dan non mitra --> J0d([Bot: satu transaksi satu penerima, kirim dua pesan terpisah. Tidak ada draf])
    J0c -- ya --> J1{Ada produk tidak dikenal?}
    J1 -- ya --> J2([Bot: produk X tidak dikenal, sebutkan nama di katalog])
    J1 -- tidak --> J3{missing_fields kosong?}
    J3 -- tidak --> J4([Bot: tanya yang kurang: produk / jumlah / penerima])
    J3 -- ya --> J5{Jumlah bulat, produk tidak dobel, satuan cocok katalog?}
    J5 -- tidak --> J5x([Bot: sebutkan yang salah. Tidak ada data berubah])
    J5 -- ya --> J6{Penerima mitra aktif, atau tanpa penerima = pembeli langsung?}
    J6 -- tidak cocok --> J6x([Bot: mitra tidak ditemukan, daftar mitra terdaftar, atau tulis langsung])
    J6 -- ya --> J7{Stok cukup?}
    J7 -- tidak --> J7x([Bot: stok X tinggal N. Tidak ada data berubah])
    J7 -- ya --> J3a{Pesan menyebut diskon atau harga khusus yang ambigu?}
    J3a -- ya --> H3[Ke alur diskon, bagian 3]
    J3a -- tidak --> J8[Express: pratinjau penjualan, aturan sama dengan POST /sales/calculate-preview]
    J8 -- harga tidak tersedia atau potongan melebihi basis --> J8x([Bot: sebutkan masalahnya, catat lewat web])
    J8 -- ok --> J9[Simpan draf penjualan + preview_token, berlaku 10 menit]
    J9 --> J10([Bot: ringkasan penjualan: produk, jumlah, penerima, sumber harga, harga normal, potongan, nominal tercatat. Balas YA atau BATAL])

    H -- catat_barang_masuk --> M0{Tanggal pesan = business_date?}
    M0 -- tidak --> M0x([Bot: barang masuk lewat bot hanya hari ini, catat lewat web])
    M0 -- ya --> M1{Ada produk tidak dikenal, ambigu, atau terarsip?}
    M1 -- ya --> M1x([Bot: produk X tidak dikenal, perbaiki pesan atau catat lewat web])
    M1 -- tidak --> M2{Produk dan jumlah semua item lengkap?}
    M2 -- tidak --> M2x([Bot: tanya produk / jumlah, atau catat lewat web])
    M2 -- ya --> M4{Semua item: jumlah bulat, produk tidak dobel, satuan cocok katalog?}
    M4 -- tidak --> M4x([Bot: sebutkan yang salah, catat lewat web])
    M4 -- ya --> M5{Nomor terikat ke akun admin?}
    M5 -- tidak --> M5x([Bot: nomor belum terikat akun admin, catat lewat web])
    M5 -- ya --> M6[Simpan satu draf barang masuk berisi seluruh item, berlaku 10 menit]
    M6 --> M7([Bot: satu ringkasan barang masuk: tiap produk, jumlah, satuan, stok sebelum dan sesudah. Balas YA atau BATAL, atau polling])
```

Catatan barang masuk: satu pesan boleh berisi beberapa produk dan dibukukan sebagai satu transaksi batch (diputuskan ketua tim 18 Des 2026). Satu item bermasalah menolak seluruh pesan tanpa draf, jadi YA tidak pernah menyimpan sebagian. Sumber selalu `pabrik`, tanpa penerima, dan harga tidak dibaca dari pesan. Pembukuan memakai harga beli tetap produk seperti penerimaan manual di kontrak §5.

## 3. Alur diskon dan harga khusus (FS-08, Q-AI-4 opsi A)

```mermaid
flowchart TD
    D0([Pesan penjualan menyebut diskon, potongan, atau harga khusus]) --> D1{Cakupan dan nilainya jelas?}
    D1 -- ya --> D2[Teruskan ke pratinjau penjualan: diskon item, diskon transaksi, atau harga manual per unit]
    D2 --> D3([Ringkasan menampilkan harga normal, potongan, dan nominal tercatat])
    D1 -- tidak, misalnya potong 2 ribu total atau per item --> D4[Simpan status klarifikasi harga, belum ada draf yang bisa disimpan]
    D4 --> D5([Bot: tanya cakupan atau satuan harga, atau BATAL])
    D5 --> D6{Balasan pemilik}
    D6 -- BATAL atau lewat masa berlaku --> D7([Dibatalkan. Tidak ada data berubah])
    D6 -- cakupan jelas --> D2
    D6 -- penjualan baru yang lengkap --> D9[Hapus klarifikasi lama, proses sebagai penjualan baru lewat bagian 2]
    D9 --> D10([Bot: rincian harga sebelumnya diabaikan, lalu ringkasan penjualan baru])
    D6 -- belum cukup jelas --> D8([Bot: minta kirim ulang pesan penjualan lengkap dengan harga, atau catat lewat web])
```

- Diskon tidak pernah hilang diam-diam dan cakupannya tidak ditebak.
- Pesan yang menyebut harga diterjemahkan tanpa riwayat percakapan, dan tidak ikut jadi riwayat pesan berikutnya.
- Status klarifikasi hanya disimpan saat pertanyaannya diajukan. Pesan berharga yang gagal karena produk, data, penerima, atau stok tidak menahan pesan berikutnya.
- Bila draf penjualan masih aktif lalu pemilik mengirim harga baru, draf lama dibatalkan dan pemilik diminta mengirim ulang supaya ringkasan dan konfirmasinya baru.

## 4. Alur konfirmasi

```mermaid
flowchart TD
    K0([Pemilik membalas saat ada draf penjualan atau barang masuk]) --> K1{Draf sudah lewat 10 menit?}
    K1 -- ya --> K2([Bot: ringkasan kedaluwarsa, kirim ulang. Tidak ada data berubah])
    K1 -- tidak --> K3{Isi balasan}
    K3 -- ya / y / ok / oke / setuju / simpan --> K4{Jenis draf}
    K3 -- tidak / batal / gak / nggak --> K5([Bot: dibatalkan. Tidak ada data berubah])
    K3 -- lainnya --> K6([Bot: balas YA untuk simpan atau BATAL untuk membatalkan])
    K4 -- penjualan --> K7[Express: jalur simpan POST /sales, channel=whatsapp, Idempotency-Key UUID v5 dari message_id]
    K4 -- barang masuk --> K8[Express: jalur simpan POST /stock-in, source=pabrik, channel=whatsapp, tanggal business_date, Idempotency-Key UUID v5 dari message_id]
    K7 --> K9{Hasil}
    K9 -- tersimpan --> K10([Bot: nomor transaksi, sisa stok, dan laba])
    K9 -- STOCK_INSUFFICIENT / PREVIEW_CHANGED / PREVIEW_EXPIRED --> K11([Bot: stok atau harga berubah, kirim ulang. Tidak tersimpan])
    K8 --> K12{Hasil}
    K12 -- tersimpan --> K13([Bot: nomor transaksi dan stok terbaru produk])
    K12 -- ditolak --> K14([Bot: alasan, tidak ada data berubah, catat lewat web])
```

## 5. Catatan

- **Tidak ada penyimpanan sebelum konfirmasi.** Titik tulis database hanya jalur simpan penjualan dan barang masuk di alur konfirmasi, dan keduanya dijalankan Express.
- **Pengiriman ulang webhook** dicegah dua kali: `message_id` dicek di awal, dan kunci idempotensi dipakai saat simpan (kontrak §12, turunan kunci idempotensi).
- **Intent tulis** (`catat_penjualan`, `catat_barang_masuk`) hanya untuk nomor whitelist yang terikat ke akun admin, karena pembukuan membutuhkan `recorded_by`. Nomor yang tidak terikat tetap dapat memakai intent baca.
- **Penanganan balasan konfirmasi oleh Express** mengikuti Q-AI-2 di [definisi-intent.md](definisi-intent.md#5-pertanyaan-untuk-ketua-tim).
- **Kanal cadangan Telegram** memakai alur yang sama. Yang berbeda hanya gerbang masuk di bagian 1.
- Kalimat balasan bot di diagram diringkas. Teks finalnya ada di `apps/api/src/bot/conversation.js`.
