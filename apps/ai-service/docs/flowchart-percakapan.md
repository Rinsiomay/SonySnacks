# Flowchart percakapan bot pemilik (AI-02)

**Status** Draf, menunggu persetujuan ketua tim. Definisi tiap intent ada di [definisi-intent.md](definisi-intent.md).
**Dasar** PRD FR-16, kontrak API §6 dan §12.

Pembagian peran mengikuti batas arsitektur repo: Express (`apps/api`) adalah satu-satunya gerbang WhatsApp dan satu-satunya penulis database. ai-service hanya menerjemahkan pesan dan membaca database.

## 1. Alur utama

```mermaid
flowchart TD
    A([Pemilik kirim pesan WhatsApp]) --> B[Express: POST /webhooks/whatsapp]
    B --> C{Tanda tangan webhook valid?}
    C -- tidak --> X1([Tolak. Tidak diteruskan, tidak ada perubahan data])
    C -- ya --> D{Nomor pengirim ada di whitelist pemilik?}
    D -- tidak --> X1
    D -- ya --> E{message_id sudah pernah diproses?}
    E -- ya --> X2([Abaikan pesan ulang dari BSP])
    E -- tidak --> F{Ada draf penjualan yang menunggu konfirmasi?}
    F -- ya --> K[Ke alur konfirmasi, bagian 2]
    F -- tidak --> G[Express: POST /internal/interpret ke ai-service]
    G --> H{intent}

    H -- cek_stok --> S1{Semua produk dikenali?}
    S1 -- tidak --> S2([Bot: produk X tidak dikenal, mohon perjelas])
    S1 -- ya --> S3[ai-service baca stok dari PostgreSQL]
    S3 --> S4([Bot: sisa stok per produk dengan satuan])

    H -- tanya_profil --> P1{RAG menemukan jawaban?}
    P1 -- ya --> P2([Bot: answer_text])
    P1 -- tidak --> P3([Bot: informasinya belum tersedia])

    H -- di_luar_konteks --> O1([Bot: tolak dengan sopan, arahkan ke dashboard web bila relevan])

    H -- catat_penjualan --> J1{Ada produk dengan matched=false?}
    J1 -- ya --> J2([Bot: produk X tidak dikenal, sebutkan nama yang ada di katalog])
    J1 -- tidak --> J3{missing_fields kosong?}
    J3 -- tidak --> J4([Bot: tanya bagian yang kurang: produk / jumlah / penerima])
    J3 -- ya --> J5{Penerima cocok dengan mitra aktif atau pembeli langsung?}
    J5 -- tidak --> J6([Bot: mitra tidak ditemukan, perjelas nama atau ketik 'langsung'])
    J5 -- ya --> J7[Express: POST /sales/calculate-preview]
    J7 --> J8{Pratinjau berhasil?}
    J8 -- stok kurang --> J9([Bot: stok X tinggal N satuan. Tidak ada data berubah])
    J8 -- harga tidak tersedia --> J10([Bot: harga X belum ada, catat lewat web])
    J8 -- ya --> J11[Express simpan draf + preview_token, berlaku 10 menit]
    J11 --> J12([Bot kirim ringkasan: produk, jumlah, penerima, harga dipakai, total. Balas YA untuk simpan atau BATAL])
```

## 2. Alur konfirmasi

```mermaid
flowchart TD
    K0([Pemilik membalas saat ada draf aktif]) --> K1{Draf sudah lewat 10 menit?}
    K1 -- ya --> K2([Bot: draf kedaluwarsa, kirim ulang pesan penjualan. Tidak ada data berubah])
    K1 -- tidak --> K3{Isi balasan}
    K3 -- ya / setuju / ok / simpan --> K4[Express: POST /sales, channel=whatsapp, Idempotency-Key dari message_id draf]
    K3 -- tidak / batal --> K5([Bot: dibatalkan. Tidak ada data berubah])
    K3 -- lainnya --> K6([Bot: balas YA untuk simpan atau BATAL untuk membatalkan])
    K4 --> K7{Hasil simpan}
    K7 -- 201 --> K8([Bot: nomor transaksi, sisa stok, dan laba])
    K7 -- 409 STOCK_INSUFFICIENT --> K9([Bot: stok berubah, tinggal N. Tidak tersimpan])
    K7 -- 409 PREVIEW_CHANGED / PREVIEW_EXPIRED --> K10([Bot: harga atau stok berubah, kirim ulang pesan penjualan])
```

## 3. Catatan

- **Tidak ada penyimpanan sebelum konfirmasi.** Satu-satunya titik tulis database adalah `POST /sales` di alur konfirmasi, dan itu dilakukan Express.
- **Pesan ulang dari BSP** dicegah dua kali: `message_id` dicek di awal, dan `Idempotency-Key` dipakai saat simpan (kontrak §12 butir 2).
- **Penanganan balasan konfirmasi oleh Express** adalah usulan Q-AI-2 di [definisi-intent.md](definisi-intent.md#5-pertanyaan-untuk-ketua-tim). Bila ketua tim memutuskan lain, bagian 2 diperbarui.
- **Kanal cadangan Telegram** memakai alur yang sama. Yang berbeda hanya gerbang masuk di Express (verifikasi token bot Telegram, whitelist chat ID pemilik).
- Kalimat balasan bot di diagram masih contoh. Teks finalnya disusun Express, dan bisa diselaraskan dengan bahasa yang biasa dipakai Mas Sony.
