# Definisi intent bot pemilik (AI-02)

**Status** Disetujui ketua tim 5 Des 2026. Enam pertanyaan di §5 sudah diputuskan (lihat §5).
**Revisi 9 Des 2026** Ketua tim memutuskan menambah intent `catat_barang_masuk` (lihat Q-AI-7 di §5). Keputusan ini merevisi batas jumlah intent pada Q-AI-1; isi Q-AI-1 selebihnya tetap berlaku.
**Revisi 14 Des 2026** Ketua tim mengesahkan penerjemah bot di Express yang memanggil Gemini langsung, menyimpang dari rekomendasi mentoring; FastAPI menjadi cadangan penerjemah dan penyaji peramalan. Intent `tanya_ringkasan` (rekap penjualan yang sudah terjadi), `daftar_mitra`, dan `bantuan` disahkan, merevisi Q-AI-1 secara terbatas; perkiraan dan koreksi tetap dashboard. Riwayat ke Gemini hanya pesan pengelola yang nama mitranya disamarkan, balasan bot berangka dilarang ikut terkirim. Penanganan diskon bot belum final saat itu, lihat Q-AI-4 di §5.
**Revisi 16 Des 2026** Q-AI-4 diputuskan ketua tim, opsi A: bot mencatat diskon dan harga khusus dengan benar lewat WhatsApp, bukan diarahkan ke web. Format yang didukung dan pagarnya ada di Q-AI-4 §5.
**Revisi 18 Des 2026** Ketua tim memutuskan satu pesan `catat_barang_masuk` boleh berisi beberapa produk dan dibukukan sebagai satu transaksi batch (FR-05, FR-16, kontrak §5 dan §12). Aturan lama satu produk per pesan dicabut.
**Dasar** PRD FR-16, kontrak API §12, `apps/ai-service/AGENTS.md`.
**Dataset contoh** [`../data/intent_dataset_v0.jsonl`](../data/intent_dataset_v0.jsonl). Nama produk di dataset memakai produk dummy dari seed (`apps/api/prisma/seed.js`), dan nama mitra memakai label generik (`toko A`, `toko B`, `sales C`). Tidak ada identitas toko atau sales asli.

## 1. Daftar intent

Label intent dikunci oleh kontrak API §12. Dokumen ini tidak menambah label baru. Usulan label baru ada di §5 dan hanya berlaku setelah ketua tim memutuskan.

| Intent | Arti | Data yang diambil dari pesan | Sumber jawaban |
|---|---|---|---|
| `catat_penjualan` | Pemilik ingin mencatat barang keluar ke pembeli. | `items[]` (produk, jumlah, satuan) dan `partner_name_raw` | Express menyusun draf dan meminta konfirmasi. Tidak ada penyimpanan sebelum pemilik setuju. |
| `catat_barang_masuk` | Pemilik ingin mencatat barang masuk dari pabrik, satu atau beberapa produk. | `items[]` (produk, jumlah, satuan) | Express menyusun satu draf untuk seluruh item dan meminta konfirmasi. Tidak ada penyimpanan sebelum pemilik setuju. Sumber selalu `pabrik`, tanggal selalu `business_date`. |
| `cek_stok` | Pemilik menanyakan sisa stok satu atau beberapa produk. | `items[]` (produk saja) | Stok terkini dibaca dari PostgreSQL (hanya baca), Express menyusun balasannya. |
| `tanya_ringkasan` | Pemilik menanyakan rekap penjualan yang sudah terjadi: jumlah terjual, omzet, laba, bisa per toko, per produk, per periode. | `period` dari ungkapan waktu pemilik | Angka dihitung Express dari PostgreSQL dengan rumus yang sama dengan rekap §9. Perkiraan dan koreksi tetap dashboard. |
| `daftar_mitra` | Pemilik menanyakan mitra yang terdaftar. | – | Nama mitra aktif saja, tanpa kontak. |
| `bantuan` | Salam, "kamu siapa", "bot ini bisa apa". | – | Perkenalan dan contoh cara pakai. |
| `tanya_profil` | Pertanyaan informasi statis: profil usaha, alamat, jam operasional, kontak, SOP. | – | RAG atas dokumen statis, dikembalikan sebagai `answer_text`. |
| `di_luar_konteks` | Apa pun di luar intent di atas, termasuk fitur yang hanya tersedia di web. | – | Express membalas penolakan sopan, dan bila relevan mengarahkan ke dashboard web. |

## 2. Aturan tiap intent

### `catat_penjualan`

Kata kunci yang biasa muncul: `ambil`, `kirim`, `keluar`, `jual`, `catat`, `laku`, `buat`, `ke` + nama penerima.

- **Produk**: `product_name_raw` diisi persis seperti tertulis di pesan, misalnya `seblak`, `basreng`, `kacang atom`. Pencocokan ke katalog resmi dilakukan setelahnya lewat kamus nama (AI-03). Nama yang tidak dikenali tidak pernah ditebak: `matched=false`, `product_id=null`.
- **Jumlah**: angka dari pesan, termasuk angka yang ditulis dengan kata (`lima` → `5`). ai-service mengembalikan nilai yang terbaca. Validasi bilangan bulat `> 0` tetap dilakukan Express sesuai kontrak §1.
- **Satuan**: `pak`, `toples`, atau `bal`. Bila tidak disebut, `unit=null`. Karena tiap produk hanya punya satu satuan (PRD §3), satuan diisi dari katalog. Bila satuan yang disebut berbeda dari satuan produk di katalog, bot bertanya balik.
- **Penerima**:
  - Mitra disebut (`toko B`, `sales C`) → `partner_name_raw` diisi teks itu.
  - Pembeli langsung disebut eksplisit (`langsung`, `eceran`, `tanpa mitra`, `pembeli langsung`) → `partner_name_raw=null` dan `penerima` **tidak** masuk `missing_fields`.
  - Penerima tidak disebut sama sekali → `partner_name_raw=null` dan `missing_fields` berisi `penerima`. Bot bertanya: "Ke siapa? Ketik nama toko/sales, atau 'langsung' kalau tanpa mitra."
- **Data kurang**: `missing_fields` hanya memakai nilai `produk`, `jumlah`, `penerima`.
- **Beberapa produk** dalam satu pesan masuk sebagai beberapa entri `items[]`. Produk yang sama tidak boleh muncul dua kali, sesuai aturan penjualan web. Bila muncul dua kali, bot bertanya balik.

### `catat_barang_masuk`

Kata kunci yang biasa muncul: `masuk`, `datang`, `kiriman`, `restok`, `dari pabrik` + nama produk dan jumlah.

- **Produk**: sama seperti `catat_penjualan`. Nama dicocokkan ke katalog resmi lewat kamus nama; yang tidak dikenali tidak ditebak (`matched=false`, `product_id=null`).
- **Jumlah**: angka dari pesan, termasuk angka berbentuk kata. Validasi bilangan bulat `> 0` dilakukan Express.
- **Beberapa produk** dalam satu pesan masuk sebagai beberapa entri `items[]`, satu entri per sebutan dan urut seperti di pesan. Seluruhnya menjadi satu ringkasan konfirmasi dan satu transaksi.
- **Produk yang sama disebut dua kali** tetap dikembalikan sebagai dua entri. Penerjemah tidak menjumlahkan dan tidak membuang; Express menolak dan meminta pesan diperbaiki.
- **Sebutan ambigu** ("yang pedas", "keripik") disalin apa adanya dengan `matched=false`, tidak dipilihkan produknya.
- **Satuan**: `pak`, `toples`, atau `bal`. Satuan lain (`dus`, `karton`) dikembalikan sebagai `unit=null`; Express memeriksa teks asli dan menolaknya supaya "20 dus" tidak tercatat sebagai 20 bal.
- **Semua atau tidak sama sekali**: satu item tidak dikenal, ambigu, terarsip, duplikat, salah satuan, salah jumlah, atau kurang data membuat seluruh pesan ditolak tanpa draf. Baris yang hilang saat diterjemahkan juga menahan seluruh batch (`missing_fields` memuat `produk`).
- **Tanpa penerima dan tanpa harga**: `partner_name_raw` selalu `null`. Harga beli tidak dibaca dari pesan; pembukuan memakai harga beli tetap produk.
- **Tanggal**: hanya `business_date` yang dibukukan. Pesan yang menyebut tanggal lain (misalnya "kemarin masuk 20 bal") dikenali sebagai intent ini, tetapi Express tidak membukukannya dan mengarahkan pemilik mencatat lewat web, mengikuti pola Q-AI-3.
- **Batas dengan penjualan**: pesan barang masuk tidak punya penerima dan tidak mengurangi stok. Bila ada penerima atau kata kerja penjualan, maksudnya `catat_penjualan`.

### `cek_stok`

Kata kunci yang biasa muncul: `stok`, `sisa`, `ada`, `masih`, `tinggal`, `brp`/`berapa` + nama produk.

- `items[]` berisi produk yang ditanyakan. Penerjemah mengisi `product_id`, dan `stock` terkini dibaca dari PostgreSQL untuk produk yang `matched`.
- "Basreng ada?" dan "masih ada kerupuk?" termasuk `cek_stok`, bukan `catat_penjualan`, karena tidak ada jumlah dan penerima.
- Cek stok tidak pernah membuat penjualan atau mutasi.

### `tanya_profil`

- Contoh: alamat gudang, jam buka, nomor kontak, cara pemesanan, SOP penerimaan barang, SOP retur.
- Jawaban hanya dari RAG. Bila dokumen RAG tidak memuat jawabannya, bot menyatakan tidak tahu dan **tidak mengarang**.
- Pertanyaan tentang angka yang berubah-ubah (stok, harga, omzet, laba) tidak pernah dijawab dari RAG.
- Dokumen RAG: `apps/api/src/bot/knowledge/profil-sop.md` (profil usaha dan SOP pengelola), ditambah alamat dan
  kontak dari konfigurasi `PUBLIC_*` yang sama dengan katalog publik. Mesin bawaan di Express mengambil 3 bagian
  terdekat lewat pencarian vektor ai-service (embedding Gemini + FAISS, `POST /internal/profile/search`), menambah
  bagian teratas pencarian kata kunci yang terlewat, lalu Gemini menyusun jawaban hanya dari bagian itu dan menyebut
  sumbernya. Bila ai-service gagal, pencarian kata kunci saja yang dipakai.
  Bila Gemini gagal, bot mengutip bagian teratas apa adanya, tetapi hanya bila pertanyaannya cocok kuat dengan
  judul atau kata kunci bagian itu. Rincian dan evaluasinya di README ai-service §3.
- `POST /internal/interpret` (mesin cadangan FastAPI) belum memakai dokumen ini dan tetap menjawab "informasi belum
  tersedia".

### `di_luar_konteks`

Mencakup dua jenis pesan:

1. **Benar-benar di luar topik**: cuaca, berita, pelajaran, obrolan umum, permintaan menulis puisi, dan sejenisnya.
2. **Topik usaha yang tidak dilayani bot v1**. Bot mengarahkan ke dashboard web:
   - koreksi atau pembatalan transaksi,
   - tambah atau ubah produk, mitra, dan harga acuan,
   - pertanyaan perkiraan pendapatan dan rekap barang masuk (rekap penjualan yang sudah terjadi dilayani `tanya_ringkasan`, lihat revisi Q-AI-1 di §5).

`items[]` selalu kosong untuk intent ini.

## 3. Aturan batas antarintent

| Pesan | Intent | Alasan |
|---|---|---|
| "basreng ada?" | `cek_stok` | Tidak ada jumlah dan penerima. |
| "ambil 5 bal basreng" | `catat_penjualan` + `missing_fields: [penerima]` | Ada kata kerja penjualan dan jumlah. |
| "toko B mau 10 bal kerupuk, stoknya cukup?" | `catat_penjualan` | Maksud akhirnya mencatat penjualan. Kecukupan stok dicek Express saat menyusun draf. |
| "masuk 20 bal basreng dari pabrik" | `catat_barang_masuk` | Pencatatan barang masuk dari pabrik (revisi 9 Des 2026). |
| "masuk 10 bal basreng sama 5 bal kerupuk" | `catat_barang_masuk` dengan dua `items[]` | Satu kiriman beberapa produk, satu transaksi batch (revisi 18 Des 2026). |
| "masuk 10 bal basreng, basreng 3 bal lagi" | `catat_barang_masuk`, tidak dibukukan | Produk sama disebut dua kali; tidak dijumlahkan diam-diam. |
| "kemarin masuk 20 bal basreng" | `catat_barang_masuk`, tidak dibukukan | Tanggal selain `business_date` diarahkan ke web (pola Q-AI-3). |
| "ambil 20 bal basreng buat toko B" | `catat_penjualan` | Ada penerima, jadi barang keluar, bukan barang masuk. |
| "batalin penjualan tadi" | `di_luar_konteks` | Koreksi hanya lewat web. |
| "harga basreng berapa?" | `di_luar_konteks` | Lihat Q-AI-4. Harga adalah data dinamis dan tidak boleh dari RAG. |
| "omzet hari ini berapa?" | `tanya_ringkasan` | Rekap penjualan yang sudah terjadi, revisi Q-AI-1 14 Des 2026. |
| "perkiraan omzet minggu depan?" | `di_luar_konteks` | Perkiraan tetap dashboard. |
| "alamat gudang di mana?" | `tanya_profil` | Informasi statis. |
| "ya" / "setuju" / "batal" | – (tidak sampai ke penerjemah) | Lihat Q-AI-2: balasan konfirmasi ditangani Express. |

## 4. Bentuk label di dataset

Satu baris JSON per contoh pesan:

```json
{
  "id": "cp-001",
  "text": "Ambil 5 bal seblak, toko B",
  "intent": "catat_penjualan",
  "items": [{ "product_name_raw": "seblak", "quantity": 5, "unit": "bal" }],
  "partner_name_raw": "toko B",
  "missing_fields": [],
  "catatan": "Contoh Project Plan. seblak tidak ada di katalog seed, jadi matched=false saat runtime."
}
```

- `product_id`, `matched`, dan `stock` **tidak** dilabeli di dataset karena nilainya ditentukan saat runtime dari katalog dan database.
- `product_name_raw` dan `partner_name_raw` wajib berupa potongan teks yang benar-benar ada di `text` (tidak peka huruf besar/kecil). Skrip [`../scripts/validate_dataset.py`](../scripts/validate_dataset.py) memeriksa aturan ini.
- Kasus yang sempat menunggu keputusan di §5 ditandai `Q-AI-n` pada `catatan`-nya; keenam keputusan itu sudah diputuskan 5 Des 2026.

## 5. Pertanyaan untuk ketua tim (DIPUTUSKAN 5 Des 2026, ditambah Q-AI-7 pada 9 Des 2026, Q-AI-1 dan Q-AI-4 direvisi 14 Des 2026, Q-AI-4 diputuskan opsi A 16 Des 2026)

| ID | Pertanyaan | Usulan |
|---|---|---|
| Q-AI-1 | `apps/ai-service/AGENTS.md` menyebut ringkasan perkiraan untuk chatbot, tetapi kontrak §12 hanya punya 4 intent. Apakah bot perlu menjawab omzet, laba, atau perkiraan? | Diputuskan 5 Des 2026: v1 tetap 4 intent, pertanyaan omzet/laba/perkiraan ke dashboard. **Direvisi terbatas 14 Des 2026:** intent `tanya_ringkasan` disahkan untuk rekap penjualan yang sudah terjadi (omzet dan laba), ditambah `daftar_mitra` dan `bantuan`. Perkiraan dan koreksi tetap dashboard. |
| Q-AI-2 | Balasan konfirmasi ("ya" / "tidak") ditangani siapa? | Express menyimpan draf yang menunggu konfirmasi per nomor pemilik. Selama ada draf aktif, balasan ya/tidak dicocokkan oleh Express dengan daftar kata tetap dan tidak diteruskan ke ai-service. Draf kedaluwarsa mengikuti masa berlaku pratinjau penjualan (10 menit, kontrak §6). |
| Q-AI-3 | Pesan dengan tanggal lain ("kemarin ambil 5 bal basreng"). Respons `/internal/interpret` tidak punya field tanggal. | v1 hanya mencatat pada `business_date` (hari ini). Pesan yang menyebut tanggal lain diminta dicatat lewat web. Perlu field `transaction_date` bila ingin didukung. |
| Q-AI-4 | Harga khusus atau diskon di pesan ("5 bal basreng 13rb", "diskon 10%"). Respons tidak punya field harga atau diskon. | Diputuskan 5 Des 2026 semula v1 memakai harga acuan/normal dan pesan berdiskon dicatat lewat web; sejak 14 Des 2026 dicatat tanpa diskonnya dilarang. **DIPUTUSKAN ketua tim 16 Des 2026, opsi A:** bot mencatat diskon dan harga khusus dengan benar lewat WhatsApp, bukan diarahkan ke web. Format yang didukung: diskon item dan diskon transaksi dalam rupiah atau persen, serta harga khusus manual. Ambiguitas cakupan total atau per item ditanyakan sebelum konfirmasi, tidak ditebak. Ringkasan konfirmasi menampilkan harga normal, potongan, dan nominal tercatat. Diskon yang melebihi basis ditolak, dan diskon hilang diam-diam dilarang. Frasa harga yang dieja tanpa kata kunci berada di luar format terdokumentasi. Pertanyaan harga ("harga basreng berapa?") masuk `di_luar_konteks`. |
| Q-AI-5 | "Stok semua?" tanpa menyebut produk. | `cek_stok` dengan `items[]` kosong berarti semua produk aktif. Express menyusun daftar ringkas. |
| Q-AI-6 | Isi dokumen RAG (profil usaha dan SOP) belum ada. | **Draf dibuat 16 Des 2026, disetujui ketua tim untuk dikerjakan, isinya menunggu persetujuan Mas Sony:** `apps/api/src/bot/knowledge/profil-sop.md` hanya memuat fakta yang sudah pasti (PRD dan keputusan Q-01 sampai Q-07) dan ditulis untuk pengelola. Alamat dan kontak diambil dari konfigurasi `PUBLIC_*`. Jam buka, cara pesan, cara bayar, aturan retur, dan asal pabrik belum diketahui, jadi tidak ditulis dan bot menjawab belum ada info. |
| Q-AI-7 | Apakah bot v1 melayani pencatatan barang masuk? | Diputuskan ketua tim 9 Des 2026: ya. Intent baru `catat_barang_masuk` dengan sumber selalu `pabrik`, konfirmasi mengikuti Q-AI-2, dan tanggal mengikuti pola Q-AI-3 (hanya `business_date`). Merevisi batas jumlah intent pada Q-AI-1. |
