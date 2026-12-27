# PRD Sony Snack

**Status** Draft terkoreksi konteks tim (hasil mentoring 27 November 2026 dan keputusan workflow tim)  
**Versi** 0.3 · 1 Desember 2026  
**Produk** Katalog publik, pengelolaan inventori, dan analitik Sony Snack. Web mengutamakan HP dan mendukung desktop. Bot WhatsApp operasional mengikuti cakupan capstone di §3 dan §7.

[Alur pengguna](#5-alur-dan-navigasi) · [Kebutuhan inti](#6-kebutuhan-fungsional-p0) · [Analitik dan WhatsApp](#7-analitik-data-historis-dan-fitur-tambahan) · [Aturan bisnis](#8-aturan-bisnis-lintas-layar) · [Keputusan terbuka](#11-keputusan-terbuka) · [Jadwal dan hasil kerja](#12-jadwal-hasil-kerja-dan-validasi)

## 1. Masalah pengguna

Mas Sony dan ibunya mencatat penerimaan dari pabrik serta penjualan gudang dengan buku tulis dan menghitung laba dengan kalkulator. Harga beli per satuan tetap menjadi acuan modal, sedangkan harga jual dan diskon bisa berbeda tiap transaksi, sehingga pengelola perlu menelusuri lagi perubahan jumlah, stok, dan laba saat membuat rekap bulanan. Saat sales menanyakan produk lewat WhatsApp, pengelola juga perlu mengetahui stok yang tersedia untuk menjawab.

Calon pembeli perlu melihat contoh produk serta menemukan alamat dan kontak Sony Snack. Harga dan ketentuan penjualan dibicarakan langsung karena bisa berbeda untuk tiap pembeli.

## 2. Tujuan

| ID | Hasil yang diinginkan | Tanda berhasil |
|---|---|---|
| G-01 | Calon pembeli menemukan produk, lokasi, dan kontak Sony Snack tanpa akun. | Pengunjung di HP bisa membuka detail produk, Google Maps, dan WhatsApp dari tugas uji. Data privat tetap terlindungi. |
| G-02 | Pengelola mencatat satu penjualan gudang berisi beberapa produk, baik ke mitra maupun tanpa mitra. | Pengelola menyelesaikan kedua alur dari HP dan bisa menemukan transaksi tersimpan dari layar sukses atau riwayat. |
| G-03 | Stok tetap sesuai pencatatan saat transaksi diulang atau jumlah dikoreksi. | Uji perubahan stok menghasilkan tepat satu mutasi awal per item dan menerapkan selisih hanya saat koreksi berhasil. |
| G-04 | Pengelola mengetahui penjualan setelah potongan, modal barang terjual, dan laba untuk periode pilihannya. | Transaksi, dashboard untuk periode yang sama, rekap, dan cetak memakai definisi uang yang sama. Jumlah penjualan per produk tepat sama dengan total rekap. |
| G-05 | Pengelola memakai tren dan perkiraan pendapatan untuk membantu merencanakan pembelian ke pabrik. | Grafik dan tabel konsisten dengan sumbernya. Tim menguji proyeksi mingguan dan bulanan terhadap rata-rata bergerak. Dashboard menunjukkan status jika estimasi belum tersedia. |

## 3. Cakupan produk

**P0 · Wajib untuk MVP.** Katalog publik, dashboard privat, produk dan stok, mitra dan harga acuan, barang masuk, penjualan, riwayat transaksi dan mutasi stok, koreksi jumlah, serta rekap dan cetak. Project Plan juga mewajibkan digitalisasi data penjualan harian, dashboard tren, dan model perkiraan pendapatan mingguan serta bulanan. Tim dapat mengerjakan data dan model paralel dengan dashboard. Status kesiapan data menentukan angka yang dapat ditampilkan.

**Bot WhatsApp.** Bot adalah hasil kerja resmi capstone (prototipe bot WhatsApp di daftar hasil kerja Project Plan), bukan tambahan. Arah integrasinya sudah diputuskan pada sesi mentoring 27 November 2026: Sony Snack tidak memiliki NIB sehingga verifikasi bisnis Meta terkendala; jalur pengujian semula memakai BSP Kapso (instant setup, nomor digital untuk pengujian). Urutan prioritas kanal diputuskan ketua tim pada 9 Desember 2026: WhatsApp dulu, Kapso jalur pertama, WAHA jalur kedua bila Kapso tidak dapat dipakai (pengecualian yang disadari dari rekomendasi mentoring, dengan risiko pemblokiran nomor sebagai konsekuensinya), dan bot Telegram sebagai cadangan terakhir bila WhatsApp tidak dapat dipakai sama sekali. Pada 15 Desember 2026 ketua tim resmi menyatakan Kapso tidak dapat dipakai, jadi jalur WhatsApp produksi adalah WAHA sesuai prioritas itu, dengan risiko pemblokiran nomor yang disadari, dan Telegram tetap cadangan terakhir. Mode coexisting Kapso dan OpenWA tidak dipakai. Arsitektur dan pagar bot mengikuti §7 FR-16: Express adalah gerbang (validasi webhook dan whitelist nomor pemilik) sekaligus penerjemah pesan yang memanggil Gemini, layanan AI FastAPI menjadi cadangan penerjemah dan penyaji peramalan, dan tidak ada penyimpanan sebelum pemilik mengonfirmasi hasil terjemahan. Susunan ini disahkan ketua tim pada 14 Desember 2026, menyimpang dari rekomendasi mentoring 27 November 2026, dengan alasan bot yang sudah berjalan tidak diutak-atik menjelang demo dan jalur FastAPI tetap tersedia sebagai cadangan. Pencatatan melalui web tetap tersedia saat WhatsApp terkendala.

**P1 · Tambahan.** Peringatan stok minimum per produk. Fitur ini memiliki kriteria penerimaan di §7.

**Tidak ada tutup buku (diputuskan 1 Des 2026).** Sony mengonfirmasi langsung bahwa Sony Snack tidak punya praktik tutup buku. Yang ada hanya stok bulanan: hitung stok fisik, biasanya tanggal 1-7, dan itu praktik di luar sistem, bukan fitur aplikasi. Tidak ada periode terkunci, tidak ada aksi penutupan periode. Transaksi boleh ditulis dan dikoreksi kapan saja, dan rekap serta cetak memakai rentang tanggal bebas kapan saja. Idealnya stok di sistem cocok dengan hitungan fisik saat stok bulanan dilakukan; tidak ada fitur opname baru dalam cakupan ini, catatan ini hanya konteks.

### Di luar cakupan rilis inti

| Area | Batas cakupan |
|---|---|
| Toko online dan aplikasi untuk pembeli | Katalog berfungsi sebagai promosi dan mengarahkan komunikasi ke kontak Sony Snack. Keranjang, checkout, pembayaran, portal mitra, dan penerbitan nota otomatis berada di luar alur ini. Cetak rekap internal tetap tersedia. |
| Operasional eceran dan konversi satuan | Gudang memakai satu satuan per produk. Penjualan eceran dengan stok terpisah, konversi antarunit, dan pemindahan antarstok memerlukan alur sendiri. |
| Penagihan dan akuntansi lengkap | Ketentuan mitra disimpan sebagai catatan. Piutang, pelunasan, biaya operasional, dan laporan keuangan lengkap memerlukan pencatatan tambahan. |
| Pembatalan transaksi dan pengelolaan arsip | Koreksi bekerja pada jumlah item yang sudah tercatat. Refund, pembatalan total, arsip mitra, hapus permanen produk atau mitra, dan penghapusan harga acuan memerlukan aturan tersendiri. Pengecualian: arsip produk dan aktifkan kembali diputuskan ketua tim 17 Desember 2026 dan diatur di FR-03; produk tidak pernah dihapus permanen lewat aplikasi. |
| Integrasi dengan sistem eksternal | Sistem pabrik, marketplace, aplikasi kasir, dan integrasi layanan peta berada di luar cakupan. Alamat publik disertai tautan langsung ke Google Maps yang disetujui Sony. |

## 4. Pengguna dan kebutuhan mereka

| Pengguna | Peran dalam produk |
|---|---|
| Pengunjung publik | Melihat katalog tanpa akun. Calon mitra dan pembeli dapat menggunakan alamat, Maps, dan WhatsApp publik. |
| Pengelola Sony Snack | Mas Sony dan ibunya menggunakan dashboard dengan akses `admin` untuk mengelola produk dan mitra, mencatat dan mengoreksi transaksi, serta membuka laporan. Bot, bila terintegrasi, dipakai oleh pengelola yang diberi akses. |
| Mitra toko atau sales | Pihak yang dipilih saat penjualan. Pengelola menyimpan profil dan harga acuannya. |
| Pembeli langsung | Pihak dalam penjualan gudang tanpa mitra terdaftar. Pengelola dapat mencatat nama bila tersedia. |

### Pengunjung publik

- Sebagai calon pembeli, saya ingin melihat foto dan deskripsi camilan agar tahu apa yang bisa saya tanyakan ke Sony Snack.
- Sebagai calon mitra, saya ingin langsung membuka lokasi atau menghubungi Sony Snack agar bisa menanyakan harga dan ketentuan pemesanan.

### Pengelola Sony Snack

- Sebagai pengelola, saya ingin mencatat beberapa produk dalam satu penjualan agar pesanan dan riwayatnya bisa saya lihat sebagai satu transaksi.
- Sebagai pengelola, saya ingin harga acuan toko atau sales terisi otomatis dan masih bisa saya ubah untuk satu penjualan agar mudah mengikuti harga yang disepakati.
- Sebagai pengelola, saya ingin mencatat pembeli tanpa mitra dan memakai harga normal bila ada agar stok keluar tetap tercatat tanpa membuat profil mitra.
- Sebagai pengelola, saya ingin memberi potongan pada produk tertentu dan pada total penjualan agar harga akhir dan laba mengikuti transaksi sebenarnya.
- Sebagai pengelola, saya ingin mencatat stok baru dan memperbaiki jumlah yang salah agar stok sesuai perubahan aktual dan riwayatnya bisa ditelusuri.
- Sebagai pengelola, saya ingin mendapat penjelasan saat input, harga, atau stok bermasalah agar saya bisa memperbaikinya tanpa mengulang seluruh pengisian.
- Sebagai pengelola, saya ingin mencari satu transaksi dan mencetak rekap untuk periode yang saya pilih agar bisa memeriksa angka kapan saja.
- Sebagai pengelola, saya ingin menelusuri perubahan stok per produk agar bisa mengecek saldo sebelum dan sesudah pencatatan atau koreksi.
- Sebagai pengelola, saya ingin melihat tren dan perkiraan pendapatan agar bisa mempertimbangkan kapan perlu membeli stok dari pabrik.
- Sebagai pengelola, saya ingin bisa mengecek stok atau mencatat penjualan lewat WhatsApp agar dapat melakukannya dari kanal yang biasa saya pakai saat bekerja.

## 5. Alur dan navigasi

| Alur | Langkah dan hasil |
|---|---|
| Katalog publik | Landing → pilih produk → detail → tanya produk via WhatsApp. Lokasi & Kontak di landing → Google Maps atau WhatsApp. |
| Tambah produk | Informasi produk → Stok dan modal → Periksa & simpan → Lihat produk. |
| Barang masuk | Isi satu atau beberapa baris produk dan jumlah → tanggal dan catatan → Periksa & simpan → lihat transaksi. Dari Detail Produk, baris pertama sudah terisi produk itu dan pengelola dapat menambah baris produk lain. |
| Kelola harga acuan | Daftar Mitra → Detail Mitra → tambah atau kelola harga acuan → periksa dan simpan beberapa baris sekaligus. |
| Catat penjualan | Mitra atau pembeli langsung & tanggal → pilih produk, jumlah, harga, dan diskon item → periksa dampak dan isi diskon transaksi → simpan → Lihat transaksi. Dari Detail Produk, produk terkait sudah terpilih. |
| Catat penjualan lewat bot | Pengelola berizin mengirim pesan → Express memvalidasi webhook dan memeriksa nomor pengirim ada di whitelist pemilik → Express mengenali maksud dan menerjemahkan pesan lewat Gemini (jalur FastAPI sebagai cadangan) → bot mengirim kembali hasil terjemahan untuk dikonfirmasi pemilik → pemilik menyetujui → Express membukukan penjualan → bot mengirim nomor transaksi, sisa stok, dan laba → transaksi terlihat di dashboard. Tanpa konfirmasi pemilik, tidak ada data yang tersimpan. |
| Koreksi jumlah | Detail Transaksi → Ubah data → Periksa dampak → Selesai → kembali ke transaksi dengan nomor yang sama. |
| Rekap | Pilih tanggal awal/akhir → lihat ringkasan dan rincian → Lihat transaksi untuk rentang yang sama atau Cetak rekap → pratinjau A4. |

Di HP, halaman privat utama dan detail memakai navigasi bawah **Dashboard**, **Stok**, **Riwayat**, dan **Menu**. Dari Menu, pengelola membuka **Mitra**, **Rekap Penjualan**, dan **Analitik**. Form dan wizard memiliki aksi kembali dan tombol langkah yang sesuai. Pratinjau cetak memakai toolbar sendiri. Di desktop, sidebar menampilkan keenam bagian utama. Rujuk UI Screen Spec §1–2 dan Shared Components untuk tampilan, urutan kontrol, dan keadaan layar.

## 6. Kebutuhan fungsional P0

### FR-01 · Katalog, lokasi, dan kontak publik

Landing dan detail produk bisa dibuka tanpa akun. Landing memuat foto, nama, dan deskripsi singkat produk aktif, alamat usaha, tautan Google Maps, nama kontak, serta WhatsApp publik. Detail mengisi nama produk pada pesan WhatsApp awal. Sesuai permintaan langsung Sony yang dikonfirmasi ulang pada 3 Desember 2026, katalog publik hanya menampilkan foto, nama, dan deskripsi produk. Harga jual, harga beli, dan ketersediaan stok tetap privat dan tidak ditampilkan di katalog publik. Calon pembeli membicarakan harga dan ketentuan langsung dengan Sony karena penawaran dapat berbeda menurut pembeli dan transaksi.

**Kriteria penerimaan**

- [ ] Dari HP dan desktop, pengunjung dapat membuka katalog, memilih satu produk, dan kembali ke katalog.
- [ ] Tautan Maps membuka lokasi Sony Snack. CTA WhatsApp membuka nomor usaha yang disetujui Sony. Pesan dari detail membawa nama produk yang benar.
- [ ] Respons publik produk hanya berisi `id`, `name`, `description`, dan `photo_url`. Harga, modal, stok, status ketersediaan, dan data mitra/transaksi tidak dikirim ke browser publik. Produk aktif dengan stok nol masih dapat dipromosikan.
- [ ] Untuk produk nonaktif atau ID yang tidak ditemukan, respons `404` ditangani dengan pesan yang memberi jalan kembali ke katalog.
- [ ] Landing menampilkan animasi basreng mengikuti scroll dan memulai reff setelah pengguna mengaktifkan suara dan basreng pecah. Jika Kurangi Gerakan aktif atau WebGL gagal, landing menampilkan gambar statis, dengan katalog tetap bisa diakses.

**Rujukan** Desain landing kontributor yang disetujui untuk FS-02. API §2. Project Plan §D dan §F untuk alur dan skenario publik, dengan aturan visibilitas terbaru di atas.

### FR-02 · Akses pengelola dan dashboard

Pengelola masuk dengan username dan kata sandi. Dashboard membuka akses cepat ke Catat Penjualan, Barang Masuk, dan Tambah Produk. Ringkasan menampilkan periode, jumlah produk aktif saat ini, omzet, dan laba. Aktivitas terbaru menunjukkan maksimal lima transaksi menurut waktu pencatatan, dengan informasi yang sesuai untuk penjualan dan barang masuk.

**Kriteria penerimaan**

- [ ] Kredensial yang benar membuka Dashboard. Kredensial salah menampilkan pesan di login. Kontrol tampil/sembunyikan kata sandi bekerja dan status menunggu terlihat saat permintaan berjalan.
- [ ] Sesi yang tidak berlaku mengarahkan pengguna ke login dan akses API privat ditolak. Logout mengakhiri sesi server.
- [ ] Pintasan **Tambah Produk** di Dashboard membuka wizard tambah produk yang juga bisa dibuka dari Produk & Stok.
- [ ] Setelah sesi pengelola terverifikasi, judul dan navigasi sesuai layar tampil selama konten dimuat. Di desktop, sidebar tetap tersedia. Di HP, layar dengan navigasi bawah tetap menampilkannya. Wizard menampilkan header dan navigasi wizard.
- [ ] Indikator memuat tampil di tengah area konten jika belum ada hasil. Saat layar dan filter yang sama dibuka ulang dalam sesi pada tab yang sama, hasil terakhir langsung tampil sambil mengambil data terbaru. Isian yang bergantung pada data terbaru dapat diedit setelah pembaruan selesai.
- [ ] Ringkasan awal memakai awal bulan berjalan sampai hari ini dalam zona usaha. Masa tanpa penjualan menunjukkan omzet dan laba `Rp0`. Jumlah produk aktif tetap mengikuti data produk.
- [ ] Aktivitas penjualan menunjukkan nomor, penerima, waktu, dan nilai penjualan setelah diskon. Barang masuk menunjukkan identitas produk dan jumlah bersatuan. Tautan riwayat dan analitik membuka tujuan yang sesuai.

**Rujukan** UI `ADM-01–02`. API §2–3. ERD `users`, `auth_sessions`, `transactions`.

### FR-03 · Daftar dan detail produk gudang

Pengelola dapat mencari produk berdasarkan nama, melihat stok bersatuan, modal per satuan, dan nilai stok tiap produk, lalu membuka Detail Produk. Detail juga menampilkan harga jual normal bila ada dan riwayat transaksi produk. Halaman Produk & Stok memiliki tab **Aktif** dan **Arsip**: tab Aktif adalah tampilan awal, tab Arsip menampilkan produk yang diarsipkan. Produk tidak dihapus permanen; produk yang tidak lagi dijual diarsipkan (diputuskan ketua tim 17 Desember 2026). Tampilan daftar pada halaman ini diubah mengikuti permintaan Sony menjelang pemakaian aplikasi pada awal Januari 2027 dan diputuskan ketua tim 27 Desember 2026: kategori tidak lagi ditampilkan atau dipakai menyaring di halaman ini, kolom Aksi dihapus, dan ringkasan nilai stok ditambahkan. Perubahan ini hanya tampilan halaman Produk & Stok; data kategori tetap ada di sistem dan tetap tampil serta terpakai di Detail Produk, wizard Tambah dan Edit Produk, dan bagian Kelola pilihan produk (FR-19). Kontrak API dan database tidak berubah karena perubahan ini.

**Kriteria penerimaan**

- [ ] Daftar produk di desktop menampilkan kolom **Foto & nama**, **Stok**, **Harga beli / satuan**, dan **Nilai stok**, ditambah tanda panah kecil di ujung baris. Kartu produk di HP menampilkan nama, SKU, stok, harga beli per satuan, dan nilai stok. Kategori dan filter kategori tidak tampil di halaman ini, baik di desktop maupun HP; tautan lama yang masih membawa parameter kategori dibuka tanpa penyaringan kategori, supaya tidak ada penyaringan yang tidak terlihat pengelola.
- [ ] Pencarian nama tetap bekerja di tab Aktif dan Arsip. Saat hasil pencarian kosong, pengelola dapat membersihkan pencarian. Stok `0` tampil sebagai angka valid dengan satuan.
- [ ] **Nilai stok** satu produk adalah stok saat ini dikali harga beli per satuan produk itu, ditampilkan dalam rupiah; stok `0` menghasilkan nilai stok `Rp0`. Nilai stok adalah modal yang tertanam di stok yang tersisa, bukan pemasukan dan bukan pengeluaran, dan halaman memberi penjelasan singkat itu di dekat ringkasannya supaya angkanya tidak salah dibaca. Pemasukan tetap berasal dari penjualan tercatat dan pengeluaran dari barang masuk.
- [ ] Di atas daftar produk tampil ringkasan dua bagian: **Total nilai stok** dan **Stok tersedia**. Keduanya dihitung dari seluruh produk aktif, lintas seluruh halaman paginasi, bukan hanya baris yang sedang tampil dan bukan hasil pencarian nama; pencarian dan perpindahan tab tidak mengubah angkanya, dan label ringkasan menyebut cakupan produk aktif itu, termasuk saat tab Arsip dibuka. Produk arsip tidak ikut dihitung. Total nilai stok adalah jumlah nilai stok seluruh produk aktif dalam rupiah. Stok tersedia dirinci per satuan (misalnya bal dan pak ditampilkan terpisah), tidak digabung menjadi satu angka lintas satuan, karena sistem tidak mengenal konversi antar satuan (FR-19). Bila belum ada produk aktif, total nilai stok tampil `Rp0` dan stok tersedia tampil kosong atau `0` tanpa satuan gabungan.
- [ ] Tidak ada kolom **Aksi** dan tidak ada tombol **Lihat detail** atau **Edit produk** di daftar. Seluruh baris produk di desktop dan seluruh kartu produk di HP dapat diklik atau diketuk untuk membuka Detail Produk, dengan tanda panah kecil dan perubahan tampilan saat kursor melewati baris sebagai penanda, dan tetap dapat dijangkau serta diaktifkan lewat keyboard. Edit produk dilakukan dari tombol **Edit produk** di Detail Produk, untuk produk aktif maupun arsip.
- [ ] Detail memuat foto bila ada, nama, SKU, kategori, deskripsi, stok saat ini, satuan, harga beli, dan harga jual normal bila terisi. Aksi edit, barang masuk, dan penjualan membawa konteks produk yang benar.
- [ ] Riwayat di Detail Produk hanya berisi transaksi yang memuat produk tersebut. Setiap transaksi muncul sekali dengan jumlah terbaru untuk produk itu. Tautan detail membuka transaksi lengkap, termasuk item lain.
- [ ] Produk tanpa transaksi memiliki keadaan riwayat kosong. Pengelola juga dapat membuka **Riwayat mutasi stok** per produk untuk melihat kejadian awal dan selisih koreksi. Sediakan jalur dari Detail Produk di HP dan desktop. Letak kontrol mengikuti Q-06.
- [ ] Riwayat mutasi menampilkan arah, jumlah, saldo sebelum dan sesudah, waktu pencatatan, serta nomor transaksi dengan tautan ke detail. Mutasi koreksi diberi penanda. Setelah penjualan `5 → 4` dikoreksi, riwayat menunjukkan mutasi awal `keluar 5` dan mutasi koreksi `masuk 1`, sedangkan daftar transaksi produk menampilkan kuantitas penjualan terkini `4`.
- [ ] Detail Produk produk aktif menampilkan tombol **Arsipkan produk** sebaris dengan Barang masuk, Catat penjualan, Edit produk, dan Sesuaikan stok. Menekan tombol itu membuka peringatan konfirmasi sebelum apa pun berubah; peringatan menyebutkan produk akan hilang dari katalog publik, daftar produk aktif, bot, serta pemilih penjualan dan barang masuk baru, riwayat transaksi dan mutasi tetap tersimpan, produk dapat diaktifkan kembali, dan stok yang masih ada ikut tersembunyi (tidak dihapus dan tidak berubah jumlahnya). Pengelola dapat membatalkan dari peringatan itu tanpa perubahan apa pun.
- [ ] Produk arsip tampil di tab **Arsip** pada halaman Produk & Stok, dengan pencarian nama yang sama seperti tab Aktif dan kolom serta kartu yang sama, termasuk nilai stoknya; kategori tetap tidak tampil di daftar ini dan produk arsip tetap tidak masuk ringkasan total produk aktif. Dari tab Arsip pengelola dapat membuka Detail Produk dan menekan **Aktifkan kembali**; sesudah aktif kembali produk tampil lagi di daftar aktif, katalog publik, bot, dan pemilih transaksi, dengan stok, harga, foto, dan harga acuan mitra seperti sebelum diarsipkan.
- [ ] Selama terarsip, produk tidak tampil di katalog publik, jumlah produk aktif dashboard, katalog dan cek stok bot, dan tidak dapat dipilih untuk penjualan, barang masuk, atau penyesuaian stok baru. Detail, riwayat transaksi, riwayat mutasi, koreksi transaksi lama, dan harga acuan mitra tetap dapat diakses dan tidak berubah. Nama produk arsip tetap tidak dapat dipakai produk lain, dan kategori serta satuan yang dipakainya tetap terkunci selama produk arsip itu memakainya.

**Rujukan** Project Plan §D alur admin. UI `INV-01`, `INV-03`, `D-05`. API §3 dan §7, termasuk `GET /products/{id}/stock-movements`. ERD `products`, `transaction_items`, `stock_movements`. Canvas sekarang menggambar daftar transaksi. Tampilan mutasi per kejadian perlu dirancang menggunakan data audit yang sudah ada di kontrak.

### FR-04 · Tambah dan edit produk

Wizard Tambah Produk menyimpan nama, kategori, satuan, stok awal, dan harga beli per satuan. Deskripsi, foto, serta harga jual normal bersifat opsional. Pengelola memeriksa nilai yang akan disimpan sebelum menuntaskan wizard. Pada Edit Produk, satuan dan stok ditampilkan sebagai informasi baca saja. Perubahan stok di luar barang masuk dan penjualan berjalan lewat penyesuaian stok (FR-19), bukan lewat edit produk.

**Kriteria penerimaan**

- [ ] Nama dan kategori wajib, dipilih dari daftar pilihan tersimpan yang dikelola pengelola (FR-19). Isi awal satuan pada daftar itu `pak`, `toples`, dan `bal`. Stok awal berupa bilangan bulat minimal nol. Nilai `2,5` untuk jumlah dan harga negatif ditolak pada field terkait.
- [ ] SKU dibuat sistem. Nama produk duplikat setelah trim dan pencocokan tanpa beda kapital ditolak. Produk yang tersimpan dapat langsung dibuka dari konfirmasi.
- [ ] Stok awal `0` menghasilkan produk tanpa transaksi stok awal. Stok awal positif menghasilkan produk, transaksi barang masuk awal, item, dan mutasi sekaligus. Bila simpan gagal, seluruh perubahan batal.
- [ ] Pengelola dapat menambah, mengganti, atau mengosongkan foto sesuai kontrak. Unggahan menerima JPEG, PNG, atau WebP hingga 5 MiB.
- [ ] Perubahan harga beli atau harga normal berlaku untuk transaksi berikutnya. Harga, modal, dan satuan yang sudah tercatat pada transaksi sebelumnya tetap mengikuti snapshot.

**Rujukan** UI `INV-02`, `INV-04`. API §1 dan §3. ERD `products`, `transactions`, `transaction_items`, `stock_movements`.

### FR-05 · Barang masuk

Pengelola mencatat penerimaan manual dari pabrik sebagai satu transaksi yang dapat berisi satu atau beberapa produk (batch), diputuskan ketua tim 18 Desember 2026 untuk kasus kiriman truk berisi banyak item beragam. Wizard meminta satu atau beberapa baris produk dan jumlah diterima, satu tanggal transaksi, dan satu catatan opsional untuk seluruh penerimaan. Pengelola dapat menambah dan menghapus baris sebelum memeriksa. Stok sebelum dan sesudah tiap produk terlihat saat diperiksa, lalu diperbarui sesuai hasil pembukuan. Seluruh batch dibukukan atomik: semua item berhasil atau tidak ada item yang berubah.

**Kriteria penerimaan**

- [ ] Dari Detail Produk, wizard mulai dengan satu baris terisi produk itu. Pengelola dapat mengganti produk baris tersebut, menambah baris produk lain, dan menghapus baris tambahan. Baris terakhir yang tersisa tidak dapat dihapus sehingga batch selalu berisi minimal satu item.
- [ ] Setiap produk hanya boleh muncul sekali dalam satu batch dan harus berstatus aktif. Produk duplikat, produk arsip, produk tidak dikenal, atau baris kosong ditolak dengan penjelasan per baris dan tanpa perubahan stok apa pun.
- [ ] Jumlah tiap item wajib berupa bilangan bulat positif dalam satuan produknya. Input desimal atau nol ditolak. Satu tanggal transaksi berlaku untuk seluruh batch, tanggal masa depan ditolak, dan tanggal transaksi serta waktu pencatatan tersimpan terpisah.
- [ ] Jika stok saat simpan `36 pak` dan penerimaan `20 pak`, hasil simpan menunjukkan `56 pak`, nomor barang masuk, dan catatan mutasi `+20`. Pada batch beberapa produk, layar sukses menunjukkan nomor transaksi yang sama dan stok sesudah tiap produk. Jika stok berubah selama pengisian, layar sukses memakai nilai aktual yang dibukukan server.
- [ ] Bila satu item saja tidak valid saat simpan, seluruh batch batal: tidak ada transaksi, item, mutasi, atau perubahan stok dari item lain yang ikut tersimpan.
- [ ] Barang masuk manual berlabel asal pabrik. Barang masuk otomatis dari Tambah Produk berlabel stok awal. Keduanya muncul di riwayat tanpa nilai penjualan. Batch manual tampil sebagai satu entri riwayat dengan seluruh itemnya, dan filter salah satu produk tetap membuka transaksi lengkap.
- [ ] Koreksi jumlah transaksi lama tetap bekerja per item yang sudah ada, termasuk batch yang sudah tersimpan. Koreksi tidak menambah atau menghapus baris produk.

**Rujukan** UI `INV-05`, `TRX-02–03`. API §3, §5, dan §7. ERD `transactions`, `transaction_items`, `stock_movements`.

### FR-06 · Profil mitra

Pengelola dapat mencari nama, menyaring jenis **Toko** atau **Sales**, serta menambah, membuka, dan mengedit profil. Nama dan jenis wajib. Kontak telepon/email dan catatan ketentuan bersifat opsional.

**Kriteria penerimaan**

- [ ] Sistem membuat kode mitra. Nama yang sama setelah trim dan pencocokan tanpa beda kapital ditolak. Mitra tersimpan bisa dipilih saat mencatat penjualan selama aktif.
- [ ] Daftar menampilkan nama, kode, jenis, dan kontak. Tampilkan **Belum ada kontak** bila kosong. Daftar yang belum berisi mitra menawarkan aksi Tambah Mitra.
- [ ] Edit mitra mengubah data master. Nama mitra pada penjualan lama tetap memakai nama yang tercatat pada penjualan tersebut.

**Rujukan** UI `MTR-01–03`. API §4 dan §7. ERD `partners`, `transactions`.

### FR-07 · Harga acuan beberapa produk untuk satu mitra

Editor harga acuan menyimpan beberapa produk untuk satu mitra dalam satu aksi. Setiap pasangan mitra dan produk memiliki satu harga jual per satuan. Editor menampilkan satuan otomatis dan memperbolehkan pengelola mengubah harga baris lama serta menambah baris produk lain.

**Kriteria penerimaan**

- [ ] Pada HP dan desktop, pengelola bisa mengubah harga produk lama dan menambah harga produk lain dalam batch yang sama. Produk baris tersimpan tetap, dan produk yang sudah ada tidak bisa dipilih ulang di baris baru.
- [ ] Jika ada baris duplikat, harga kosong, atau nilai tidak valid, tampilkan kesalahan pada baris tersebut dan jangan simpan perubahan pada baris mana pun.
- [ ] Harga yang tidak dikirim dalam batch, harga milik mitra lain, dan transaksi lama tetap mengikuti data masing-masing.
- [ ] Form HP bisa digulir saat keyboard terbuka. Pengelola tetap bisa melihat dan mengedit baris yang ditandai bermasalah.

**Rujukan** UI `MTR-02`, `MTR-04`. API §4. ERD `partner_prices`, `partners`, `products`.

### FR-08 · Pembeli, item, dan harga pada Catat Penjualan

Setiap stok keluar dalam alur gudang dicatat sebagai penjualan. Pengelola memilih **Mitra terdaftar** atau **Tanpa mitra**, mengisi tanggal, dan menambahkan satu atau lebih produk aktif. Setiap produk hanya muncul sekali dalam satu transaksi dan memiliki jumlah bilangan bulat positif.

| Kondisi | Harga yang ditawarkan |
|---|---|
| Mitra punya acuan untuk produk | Pakai harga mitra sebagai nilai awal. Opsi harga normal tersedia jika produk memiliki harga normal. Pengelola juga dapat mengisi harga manual. |
| Mitra belum punya acuan untuk produk | Pakai harga normal jika tersedia. Jika kosong, minta harga manual. |
| Tanpa mitra | Pakai harga normal jika tersedia, atau isi harga manual. Nama pembeli boleh kosong. |

**Kriteria penerimaan**

- [ ] Cabang mitra mewajibkan toko atau sales aktif. Cabang tanpa mitra menerima nama opsional dan tidak membuat data master baru. Nama kosong tampil sebagai **Pembeli langsung** di tampilan transaksi.
- [ ] Pintasan **Catat Penjualan** pada daftar Produk & Stok membuka wizard yang sama dengan pintasan Dashboard. Tombol kembali menuju halaman tempat wizard dibuka.
- [ ] Satu transaksi dapat memiliki item dengan sumber harga berbeda. Tampilkan sumber harga yang benar-benar dipakai. Bila harga tidak bisa ditentukan, tandai item yang perlu diisi sebelum lanjut.
- [ ] Edit harga pada satu penjualan hanya mengubah harga transaksi tersebut. Jumlah, satuan, modal, harga jual, dan sumber harga tercatat per item.
- [ ] Pratinjau menampilkan penerima, tanggal, produk, jumlah, stok sebelum dan sesudah, serta ringkasan angka. Kembali atau Ubah mempertahankan isian. Konfirmasi menyajikan nomor penjualan, total akhir, hasil stok aktual, dan tautan Lihat transaksi.

**Rujukan** UI `TRX-01`, `D-04`, `D-06`. API §6–7. ERD `partner_prices`, `transactions`, `transaction_items`.

### FR-09 · Diskon item, diskon transaksi, dan laba

Sony dapat memakai diskon item dan diskon transaksi secara bersamaan. Pada item, pengelola dapat memasukkan nominal Rp atau persen. Nominal Rp memotong satu baris untuk seluruh jumlah item. Pada langkah pemeriksaan transaksi, pengelola dapat memasukkan diskon tambahan Rp atau persen dari subtotal setelah diskon item.

**Kriteria penerimaan**

- [ ] Ringkasan menampilkan subtotal awal, potongan item, subtotal setelah potongan item, potongan transaksi, total akhir, modal, dan laba. Rincian potongan tetap tersedia dalam data transaksi agar angka dapat ditelusuri dari Detail dan Rekap.
- [ ] Laba tiap produk pada Detail Transaksi sama dengan penjualan produk setelah alokasi diskon dikurangi modal barang terjualnya. Jumlah laba seluruh item harus sama dengan laba transaksi. Sebagai kasus uji dari Project Plan, penjualan `20 bal` dengan margin `Rp15.000` per bal dan tanpa diskon menghasilkan laba `Rp300.000`. Uji juga produk atau mitra dengan harga jual berbeda.
- [ ] Diskon yang melebihi dasar potongan ditolak pada editor yang bersangkutan. Nilai hasil terkait belum tersedia sampai input kembali valid. `110%` pada diskon transaksi ditolak.
- [ ] Potongan tingkat transaksi dibagikan ke item secara proporsional setelah diskon item. Jumlah bagian yang dibagikan tepat sama dengan potongan transaksi dan total per produk tepat sama dengan total penjualan.
- [ ] Pratinjau, hasil simpan, detail, dan rekap memakai perhitungan server yang sama. Fixture `TRX-025` pada §8 menjadi contoh uji integrasi.

**Rujukan** UI `TRX-01`, `TRX-03`, `D-01–02`. API §6–7, §10–11. ERD `transactions`, `transaction_items`. Aturan diskon untuk pembeli langsung, transaksi nol, dan jual rugi masih mengikuti keputusan terbuka Q-02.

### FR-10 · Penyimpanan transaksi dan pemulihan saat gagal

Penjualan baru dan koreksi dibukukan setelah server memeriksa kembali angka yang disetujui, stok aktual, dan versi transaksi yang relevan. Proses simpan menulis transaksi, item, dan mutasi stok sebagai satu kesatuan. Pratinjau penjualan dan koreksi berlaku 10 menit sesuai kontrak serta tidak mencadangkan stok.

**Kriteria penerimaan**

- [ ] Jika pengelola meminta 3 bal saat stok hanya 2 bal, tampilkan produk yang bermasalah beserta batas 2 bal. Isian lain tetap tersedia dan tidak ada stok atau transaksi yang berubah sebagian.
- [ ] Bila harga, proyeksi stok, atau dampak koreksi berubah sejak ditinjau, tampilkan pratinjau terbaru dan minta pengelola meninjaunya lagi sebelum simpan. Jika pratinjau kedaluwarsa sebelum transaksi tersimpan, buat pratinjau baru dari isian yang masih ada.
- [ ] Bila dua sesi mencoba menjual stok terakhir, hanya penjualan yang masih memenuhi stok yang dapat dibukukan. Stok tidak boleh negatif.
- [ ] Pengiriman ulang data dan kunci permintaan yang sama setelah respons hilang mengembalikan hasil simpan yang sama dalam 24 jam, termasuk jika pratinjau awal sudah kedaluwarsa. Uji tambah produk, barang masuk, penjualan, dan koreksi. Stok hanya berubah sekali. Gunakan kunci baru ketika pengelola mengubah isian atau menyetujui pratinjau baru.

**Rujukan** UI `TRX-01`, `TRX-04`, `D-09`. API §1, §5–6, dan §8–10. ERD `idempotency_requests`, `stock_movements`.

### FR-11 · Riwayat dan detail transaksi

Riwayat menampilkan penjualan dan barang masuk dari pencatatan operasional. Pengelola bisa menyaring rentang tanggal, jenis transaksi, produk, dan nama mitra. Detail menampilkan satu transaksi lengkap serta menyediakan aksi koreksi jumlah.

**Kriteria penerimaan**

- [ ] Satu penjualan dengan dua produk tampil sebagai satu entri. Filter salah satu produk tetap membuka seluruh transaksi. Rentang tanggal mencakup tanggal awal dan akhir. Hasil kosong menampilkan aksi Reset filter.
- [ ] Pencarian nama mitra memakai nama pada saat transaksi dicatat. Penjualan pembeli langsung tampil dengan nama yang dicatat atau **Pembeli langsung**. Kontrak sekarang menyediakan filter nama mitra saja.
- [ ] Detail penjualan memuat penerima, tanggal, nomor, catatan jika tersedia, jumlah, satuan, harga yang dipakai, modal, dan laba. Untuk transaksi berdiskon, rincian dan total cocok dengan hasil simpan. Posisi dan bentuk rincian diskon perlu ditambahkan pada desain detail.
- [ ] Detail barang masuk memuat asal serta seluruh produk, jumlah, dan konteks stok sebelum/sesudah tiap item saat pembukuan. Batch beberapa produk tetap satu transaksi dan satu nomor. Detail Produk menyediakan angka stok terkini. Penjualan dan barang masuk yang dikoreksi menampilkan jumlah dan nilai terbaru dengan nomor yang sama.

**Rujukan** UI `TRX-02–04`, `D-02`, `D-06`. API §7–8. ERD `transactions`, `transaction_items`, `stock_movements`.

### FR-12 · Koreksi jumlah penjualan dan barang masuk

Pengelola dapat mengoreksi jumlah item yang sudah ada. Sebelum menyimpan, ia melihat jumlah sebelumnya dan jumlah baru, selisih stok, serta perubahan penjualan, modal, dan laba bila relevan. Koreksi mempertahankan tanggal, produk, pembeli, dan harga yang tercatat. Nomor transaksi dan ID tetap sama.

**Kriteria penerimaan**

- [ ] Koreksi penjualan `5 → 4` menambah `1` pada stok aktual. Koreksi penerimaan `20 → 18` mengurangi stok aktual sebesar `2`. Jika stok aktual hanya `1`, koreksi penerimaan tersebut ditolak dan revisi tetap berlaku.
- [ ] Satu simpan koreksi menaikkan satu revisi dan membuat satu log sebelum/sesudah untuk perubahan itu, dengan pencatat dan waktu. Setiap item yang berubah mendapat satu mutasi selisih. Mutasi asli tetap dapat ditelusuri.
- [ ] Jumlah akhir harus positif. Input tanpa perubahan ditolak. Jika transaksi sudah dikoreksi dari sesi lain, pengelola perlu melihat revisi terbaru sebelum mengirim ulang koreksi.
- [ ] Diskon persen dan pembagian potongan transaksi dihitung ulang dengan harga snapshot. Potongan Rp tetap dipakai jika masih muat dalam dasar potongan baru. Jika melebihi dasar, pengelola menyesuaikan potongan di alur koreksi yang sama dan koreksi hanya tersimpan setelah potongan muat (Q-03, diputuskan 5 Des 2026).
- [ ] Koreksi yang berhasil memperbarui Detail Produk, Riwayat, Detail Transaksi, dan laporan sesuai konteks layar. Jumlah pesanan di rekap tetap satu dan transaksi tetap mengikuti tanggal penjualan awal.

**Rujukan** UI `TRX-04`, `D-03`. API §8–11. ERD `correction_logs`, `stock_movements`, `transactions`, `transaction_items`.

### FR-13 · Rekap penjualan dan cetak

Pengelola memilih rentang tanggal bebas dan melihat jumlah transaksi, total penjualan setelah potongan, modal barang terjual, laba, serta rincian jumlah, satuan, dan penjualan per produk. Rekap memakai penjualan operasional yang berlaku pada rentang itu dan tersedia kapan saja dengan rentang tanggal bebas; tidak ada periode terkunci.

**Kriteria penerimaan**

- [ ] Ringkasan menghitung transaksi per pesanan. Rincian dikelompokkan per produk dan satuan. Barang masuk serta agregat pendapatan historis tidak ikut membentuk rekap penjualan.
- [ ] **Lihat transaksi** membuka riwayat dengan tanggal awal, tanggal akhir, dan jenis **Penjualan** yang sama. Koreksi yang sudah tersimpan tercermin di hasil rekap yang dimuat ulang.
- [ ] Rentang tanpa penjualan menampilkan jumlah `0`, penjualan, modal dan laba `Rp0`, serta rincian kosong. Kontrak saat ini membolehkan cetak untuk rentang kosong.
- [ ] **Cetak rekap** membuka pratinjau A4 potret dengan nama usaha, periode, tanggal cetak, angka ringkasan, rincian produk, dan nomor halaman. Hasil cetak memuat angka dan periode yang sedang ditinjau. Opsi simpan PDF mengikuti dukungan dialog cetak perangkat.
- [ ] Di desktop dan HP, pratinjau menampilkan lembar A4 dalam satu kolom di tengah. Jumlah halaman tampil di atas lembar, dengan tombol **Kembali** dan **Cetak** di toolbar.
- [ ] Pada laporan panjang, kepala tabel muncul lagi pada halaman berikutnya dan toolbar tidak ikut tercetak. Uji hasil cetak dari browser desktop dan pratinjau pada HP.

**Rujukan** UI `REP-01–02`, `D-07`. API §9. ERD `transactions`, `transaction_items`.

## 7. Analitik, data historis, dan fitur tambahan

### FR-14 · Tren pendapatan dan digitalisasi data (P0)

Pengelola memilih rentang dan pengelompokan harian, mingguan, atau bulanan. Grafik dan tabel menampilkan seri pendapatan yang sama. Pendapatan analitik berarti penjualan setelah diskon sebelum modal. Setiap tanggal memakai satu sumber yang berlaku, sesuai cakupan histori dan tanggal mulai operasional yang ditetapkan tim.

**Kriteria penerimaan**

- [ ] Grafik, tabel, dan total agregat memakai rentang serta kelompok yang sama. Minggu mulai Senin. Kelompok awal dan akhir mengikuti batas tanggal yang dipilih.
- [ ] Sebelum tanggal mulai operasional, sistem memakai satu sumber histori yang disetujui dan punya definisi pendapatan sepadan. Sejak tanggal mulai operasional, sistem memakai transaksi operasional. Satu tanggal tidak terhitung ganda.
- [ ] Hari operasional tanpa penjualan bernilai nol jika cakupannya terverifikasi. Jika cakupan sebuah kelompok tidak lengkap, grafik menunjukkan jeda dan tabel menunjukkan angka belum tersedia. Total rentang juga belum tersedia bila ada celah cakupan.
- [ ] Data dummy hanya tampil di demo dan diberi label **Data simulasi** pada layar. Data historis agregat tidak membentuk transaksi, data mitra, stok, atau rincian produk.
- [ ] Kartu **Tren Penjualan** di Dashboard menampilkan seri mingguan dari tanggal 1 bulan berjalan sampai hari ini dalam WIB. Tautan **Lihat Analitik** membuka tanggal dan pengelompokan yang sama.

#### Persiapan dan pembaruan data harian

Project Plan menyebut data historis Sony periode 2023–2025 berupa catatan buku, nota, dan kuitansi, dengan total pendapatan harian tanpa rincian produk atau identitas pembeli. Tim data memprioritaskan 3–6 bulan terakhir yang catatannya paling lengkap dari sumber yang tersedia. Dataset akhir menyimpan tanggal, nilai rupiah, sumber, definisi pendapatan, dan status dummy. Kamus data dan catatan transformasi menyertai dataset.

**Hasil audit dataset (sesi mentoring 27 November 2026, wajib diikuti tim data).** Dataset berbentuk satu variabel: tanggal dan satu nilai target (omzet atau laba harian). Nilai `0` dan data kosong (NaN) berbeda arti: `0` berarti tercatat nol, NaN berarti tidak ada catatan, tutup, atau tidak terfoto, dan alasan tiap kekosongan ditelusuri lalu didokumentasikan. Lembar `Cek_Harian` mencakup 1.183 hari (31 Juli 2023 sampai 25 Oktober 2026) dalam tiga blok. Blok 1 (31 Juli 2023 sampai 12 Oktober 2025) hampir lengkap. Blok 2 (13 Oktober 2025 sampai 24 Mei 2026) foto catatannya tidak ada, jadi blok ini tidak dipaksakan menjadi data latih. Blok 3 (25 Mei sampai 25 Oktober 2026) cakupannya sebagian. Lembar `Rekap_Harian` dibandingkan dengan `Cek_Harian`: 28 hari di Blok 3 yang terisi 0 atau "libur" padahal seharusnya kosong dikembalikan menjadi NaN. Kolom identitas toko dan sales (`nama_toko`, `daftar_toko`) dihapus sebelum dataset dibagikan ke mana pun; yang disimpan hanya agregat dan jumlah toko sebagai angka bila diperlukan. Dataset final selesai paling lambat **3 Desember 2026**.

- [ ] Cocokkan total yang sudah didigitalkan dengan rekap Sony untuk tanggal yang sama jika pembanding tersedia. Catat selisih, duplikasi, tanggal yang hilang, dan keputusan perbaikannya. Nilai yang belum diketahui tetap ditandai sebagai data absen.
- [ ] Data analitik historis dimuat dan diperbarui lewat skrip seed/upsert ke tabel `historical_daily_revenue` dari CSV serah terima Data Science (Q-04, diputuskan 5 Des 2026); kontrak API v1 tidak menyediakan endpoint unggah. Pengulangan impor untuk sumber dan tanggal yang sama tidak menambah nilai rangkap. Setelah pembaruan, grafik dan tabel memakai data terbaru yang sudah divalidasi.
- [ ] Bila data Sony kurang, dataset sintetis berlabel **DUMMY** dapat mendukung demo, riset, atau pengujian. Data ritel publik yang digunakan sebagai pembanding dicatat sumbernya. Dokumentasikan cara pembuatan atau pemilihan data pengganti. Pendapatan aktual Sony dan metrik operasional hanya memakai sumber aktual yang telah disetujui.

**Rujukan** Project Plan §B, §D–F. UI `REP-03`, `D-08`. API §9, §11. ERD `historical_daily_revenue`, `transactions`, `transaction_items`. Dataset, metode impor, dan tanggal mulai operasional sudah diputuskan di Q-04.

### FR-15 · Perkiraan pendapatan dan evaluasi model (P0)

Pengelola melihat perkiraan total pendapatan untuk minggu dan bulan terdekat yang periodenya belum berakhir, menurut zona waktu usaha. Kartu menampilkan periode, nilai rupiah saat tersedia, dan waktu pembaruan. Input model adalah seri pendapatan agregat. Perkiraan ini membantu keputusan pembelian ke pabrik dan tidak menghasilkan rekomendasi kuantitas per produk.

**Kriteria penerimaan**

- [ ] Nilai hanya muncul dengan status `available`. Tampilkan label **Perkiraan**, tanggal periode masing-masing horizon, serta waktu pembaruan.
- [ ] Di Dashboard dan Analitik, tampilkan pengingat “Angka ini adalah estimasi. Pendapatan aktual bisa berbeda.” saat setidaknya satu horizon memiliki nominal.
- [ ] Untuk `insufficient_data` atau `not_configured`, tampilkan alasan dan kosongkan nilai perkiraan. Tren dari data yang tersedia tetap tampil.
- [ ] Tim data menjalankan dua eksperimen sesuai arahan mentoring 27 November 2026 dan membandingkannya pada data yang sama: (1) pendekatan sadar data hilang, dengan baseline rata-rata bergerak 7 hari yang sadar cakupan dan model SARIMAX atau state-space; (2) pendekatan imputasi berpola, dengan Kalman smoother atau state-space dan interpolasi berbasis STL, hanya mengisi celah catatan yang hilang dan bukan hari libur resmi. Perbandingan memakai potongan data berdasarkan urutan waktu (data latih lebih lama dari data uji) dan metrik MAE serta MAPE. Pilih MAE sebagai metrik utama saat nilai aktual nol membuat MAPE tidak dapat dihitung.
- [ ] Target Project Plan adalah galat model lebih rendah dari baseline. Jika model belum unggul dan baseline masih layak, tampilkan rata-rata historis sebagai **perkiraan awal**, dengan label sumber estimasi yang jelas dan hasil evaluasi tetap dicatat. Bila data tidak memadai untuk keduanya, gunakan status perkiraan belum tersedia.
- [ ] Dashboard menerima perkiraan yang sudah dihitung untuk periode, nilai, waktu pembaruan, dan status yang benar. Tim perlu menyepakati bagaimana informasi baseline ditampilkan dan dikirim, karena respons perkiraan yang sekarang belum punya field khusus untuk metode.

**Rujukan** Project Plan §B, §D–F. UI `REP-03`, `D-08`. API §9, §11. Pilihan model, data minimum, periode evaluasi, dan jadwal pembaruan mengikuti Q-05.

### FR-16 · Bot WhatsApp pemilik (hasil kerja capstone)

Bot menerima pesan teks dari pengelola berizin untuk mengecek stok, mencatat penjualan, mencatat barang masuk, atau menanyakan rekap penjualan yang sudah terjadi (omzet dan laba periode berjalan, disahkan ketua tim 14 Desember 2026 merevisi Q-AI-1 secara terbatas). Perkiraan pendapatan dan koreksi transaksi tetap lewat dashboard. Contoh Project Plan adalah "Ambil 5 bal seblak, toko B". Data modal, laba, dan stok hanya dibalas ke pengelola berizin. Tautan kontak WhatsApp di katalog tetap dipakai untuk pertanyaan calon pembeli dan tidak terhubung ke bot ini.

**Arsitektur dan pagar (keputusan mentoring 27 November 2026, direvisi ketua tim 14 Desember 2026).**

- Kanal WhatsApp produksi memakai WAHA. Kapso dengan instant setup dan nomor digital semula jalur pengujian karena Sony Snack belum memiliki NIB untuk verifikasi bisnis Meta, tetapi pada 15 Desember 2026 ketua tim resmi menyatakan Kapso tidak dapat dipakai, jadi WAHA menjadi jalur produksi sesuai urutan prioritas kanal 9 Desember 2026, sebagai pengecualian yang disadari dari rekomendasi mentoring 27 November 2026 dengan risiko pemblokiran nomor sebagai konsekuensinya. Mode coexisting Kapso tidak dipakai (risiko privasi dan tetap butuh verifikasi) dan OpenWA tetap dilarang. Bila WhatsApp tidak dapat dipakai sama sekali, cadangan terakhirnya adalah bot Telegram lewat BotFather. Format webhook WAHA diatur di kontrak API §12.
- Express (`apps/api`) adalah gerbang satu satunya: ia memvalidasi webhook dan memeriksa nomor pengirim terhadap whitelist nomor pemilik sebelum pesan diteruskan. Pesan dari nomor di luar whitelist ditolak dan tidak diteruskan.
- Penerjemahan pesan dilakukan Express (`apps/api`) yang memanggil Gemini langsung, disahkan ketua tim 14 Desember 2026. Ini menyimpang dari rekomendasi mentoring 27 November 2026 yang menempatkan penerjemah di layanan AI terpisah (`apps/ai-service`, FastAPI); jalur FastAPI tetap dipertahankan sebagai cadangan penerjemah dan penyaji peramalan. Pertanyaan statis (profil UMKM, SOP) dijawab dari RAG. Data yang berubah ubah (stok, harga, omzet, laba) selalu diambil dari PostgreSQL, tidak dari RAG.
- Riwayat percakapan yang dikirim ke Gemini hanya berisi pesan pengelola yang nama mitranya sudah disamarkan. Balasan bot yang memuat harga, stok, omzet, atau laba tidak boleh ikut terkirim sebagai riwayat. Data usaha Sony tidak keluar ke penyedia model di luar keputusan ini.
- Penerjemah, di Express maupun FastAPI, tidak pernah menulis, mengubah, atau menghapus data secara langsung. Semua penyimpanan dilakukan Express lewat Prisma setelah validasi Joi, dengan aturan transaksi yang sama seperti pencatatan lewat web.
- **Konfirmasi sebelum simpan adalah langkah wajib.** Bot mengirim kembali hasil terjemahan (produk, jumlah, penerima, harga yang dipakai) ke pemilik, dan penjualan hanya dibukukan setelah pemilik menyetujui. Nama produk bahasa sehari hari dicocokkan ke katalog resmi lewat kamus nama; nama yang tidak dikenali tidak ditebak, bot bertanya balik.
- Q-AI-4 DIPUTUSKAN ketua tim 16 Desember 2026, opsi A: bot mencatat diskon dan harga khusus dengan benar lewat WhatsApp, bukan diarahkan ke web. Format yang didukung: diskon item dan diskon transaksi dalam rupiah atau persen, serta harga khusus manual. Ringkasan konfirmasi menampilkan harga normal, potongan, dan nominal tercatat; ambiguitas cakupan total atau per barang ditanyakan sebelum konfirmasi, tidak ditebak. Diskon yang melebihi basis ditolak. Pesan penjualan yang menyebut diskon atau harga khusus tidak boleh dicatat dengan diskon yang hilang diam-diam. Frasa harga yang dieja tanpa kata kunci berada di luar format terdokumentasi.
- Pencatatan barang masuk lewat bot mengikuti pagar yang sama dan dapat berisi beberapa produk dalam satu pesan sebagai satu batch, diputuskan ketua tim 18 Desember 2026: sumber selalu `pabrik`, hanya untuk tanggal hari berjalan, dan hanya dibukukan setelah pemilik mengonfirmasi ringkasan seluruh itemnya. Produk yang sama tidak boleh muncul dua kali. Produk ambigu, tidak dikenal, terarsip, satuan tidak cocok, jumlah tidak valid, atau data yang kurang membuat seluruh batch tidak dibukukan dan tidak ada stok yang berubah sebagian. Pesan barang masuk dengan tanggal lain diarahkan ke pencatatan lewat web.
- Alur percakapan digambar sebagai flowchart sebelum pengkodean. Evaluasi bot didokumentasikan di README repo, termasuk pengujian pertanyaan di luar konteks (minimal 10 pertanyaan) dan ukuran kesesuaian jawaban.

**Kriteria penerimaan**

- [ ] Pesan dari nomor di luar whitelist ditolak tanpa diteruskan dan tanpa perubahan data. Pesan cek stok dari nomor berizin menampilkan saldo produk tanpa membuat penjualan atau mutasi.
- [ ] Pesan penjualan dengan data lengkap dan stok cukup menghasilkan ringkasan terjemahan yang dikirim balik untuk konfirmasi. Penjualan hanya tercatat setelah pemilik menyetujui, memakai kanal `whatsapp`, dan balasan bot memuat nomor transaksi, sisa stok, dan laba.
- [ ] Pesan barang masuk satu atau beberapa produk dengan data lengkap menghasilkan satu ringkasan terjemahan berisi seluruh item, jumlah, satuan, dan stok sebelum/sesudah untuk dikonfirmasi lewat YA/BATAL atau poll. Barang masuk hanya tercatat setelah pemilik menyetujui, sebagai satu transaksi batch memakai kanal `whatsapp` dan sumber `pabrik`, dan balasan bot memuat nomor transaksi serta stok terbaru tiap produk. Pengiriman ulang pesan yang sama dari gateway tidak menggandakan stok item mana pun.
- [ ] Pesan yang ambigu, kurang data, memuat produk tak dikenal, atau stoknya kurang tidak mengubah data apa pun; bot meminta pemilik melengkapi atau memperbaiki.
- [ ] Pertanyaan rekap dari nomor berizin dijawab dari data penjualan yang sudah terjadi. Pertanyaan perkiraan dan permintaan koreksi diarahkan ke dashboard.
- [ ] Penjualan dari bot dapat dibuka di Riwayat dan tercermin di stok serta rekap setelah data dimuat ulang. Pengiriman ulang pesan yang sama dari gateway tidak menggandakan transaksi atau mengurangi stok dua kali.
- [ ] Pengelola tetap dapat memakai Catat Penjualan di web ketika kanal WhatsApp bermasalah, dan perilaku cadangan Telegram (bila diaktifkan) mengikuti pagar yang sama.

**Rujukan** Project Plan §A–F. Notulensi mentoring 27 November 2026. UI `D-10`. ERD `transactions.channel` menyediakan nilai `whatsapp`. Bentuk pesan antara Express dan ai-service diatur di kontrak API bagian Express ke FastAPI (lihat Lampiran A).

### FR-17 · Peringatan stok minimum (P1)

Pengelola dapat mengatur batas minimum per produk. Dashboard privat memberi peringatan ketika saldo stok aktual berada di bawah batas produk tersebut.

**Kriteria penerimaan**

- [ ] Batas minimum dapat disimpan sebagai bilangan bulat nonnegatif dengan satuan produk. Jika batas dikosongkan, produk tidak menghasilkan peringatan.
- [ ] Untuk batas `5 bal`, stok `4 bal` menampilkan peringatan dan stok `5 bal` atau lebih tidak menampilkannya. Barang masuk, penjualan, atau koreksi memperbarui hasil setelah data dimuat ulang.
- [ ] Peringatan mengidentifikasi produk, stok aktual bersatuan, dan batasnya di dashboard privat. Katalog publik tetap mengikuti visibilitas FR-01.

**Rujukan** Project Plan §B menandai fitur ini sebagai tambahan. ERD memiliki `products.minimum_stock`. Pengaturan batas dan penyajian peringatan belum ditentukan di UI Screen Spec dan kontrak API. Detail penempatan mengikuti Q-09.

### FR-18 · Kemampuan yang bisa dibahas untuk versi berikutnya (P2)

| Kemampuan | Syarat penerimaan jika masuk cakupan versi berikutnya |
|---|---|
| Arsip mitra dan penghapusan acuan harga | Data lama tetap terbaca dari snapshot. Perilaku pemilih transaksi dan acuan harga setelah arsip mitra atau penghapusan acuan diverifikasi. Arsip produk sudah diputuskan ketua tim 17 Desember 2026 dan diatur di FR-03, jadi tidak lagi berada di tabel ini; hapus permanen produk tetap di luar cakupan. |
| Penerimaan manual beberapa produk | Satu penerimaan bisa menyimpan beberapa produk, masing-masing dengan jumlah, satuan, dan mutasi. Jika satu baris gagal, seluruh penerimaan batal. |

Tidak ada tutup buku (Q-01 diputuskan 1 Des 2026: Sony tidak punya praktik tutup buku). Koreksi harga/diskon mengikuti Q-03.

### FR-19 · Kelola pilihan produk dan penyesuaian stok

Diputuskan ketua tim bersama Sony, 6 Des 2026 (lihat Q-07). Kategori dan satuan tidak lagi daftar tetap di kode, melainkan daftar pilihan tersimpan yang dikelola pengelola dari bagian Kelola pilihan produk di halaman Produk & Stok. Wizard Tambah Produk dan Edit Produk membaca pilihan dari daftar yang sama. Sejak keputusan ketua tim 27 Desember 2026 (FR-03), daftar di halaman Produk & Stok tidak lagi menampilkan kategori dan tidak lagi menyediakan filter kategori, tetapi pilihan kategori tersimpan tetap dikelola dari bagian ini dan tetap terpakai di kedua wizard serta tampil di Detail Produk.

**Kriteria penerimaan**

- [ ] Pengelola dapat menambah kategori dan satuan baru. Nama yang sama setelah trim dan pencocokan tanpa beda kapital ditolak sebagai duplikat.
- [ ] Kategori atau satuan hanya dapat diubah namanya atau dihapus selama jumlah produk yang memakainya nol (`product_count = 0`). Selama masih dipakai produk mana pun, perubahan nama dan penghapusan ditolak, supaya produk dan riwayat tidak kehilangan rujukannya. Bila produk terakhir yang memakainya dipindahkan ke pilihan lain, pilihan itu bebas diubah namanya atau dihapus kembali.
- [ ] Satuan dipilih saat produk dibuat dan terkunci untuk produk itu selamanya. Satuan adalah label per produk, bukan konversi: sistem tidak mengetahui isi kemasan (misalnya berapa pak dalam satu bal), dan pemecahan kemasan tetap dicatat manual sebagai penyesuaian pada masing-masing produk.
- [ ] Penyesuaian stok adalah wizard dari tombol Sesuaikan stok pada Detail Produk (induk: Produk & Stok). Pengelola memasukkan jumlah hasil hitung fisik dan alasan wajib (`selisih_hitung_fisik`, `pecah_kemasan`, `rusak`, atau `kedaluwarsa`); sistem menghitung selisihnya terhadap stok tercatat. Hasil penyesuaian tidak boleh negatif, dan jumlah yang sama dengan stok tercatat ditolak sebagai tidak ada perubahan.
- [ ] Penyesuaian tersimpan sebagai transaksi jenis `penyesuaian_stok` beserta mutasinya, tampil di Riwayat dan di riwayat produk dengan stok sebelum dan sesudah. Catatan transaksi lama tidak pernah diubah oleh penyesuaian.

- [ ] Bila stok berubah setelah langkah Periksa (misalnya ada penjualan yang tersimpan lebih dulu), simpan penyesuaian ditolak dan pengelola diarahkan memeriksa ulang hasil hitungnya terhadap stok terbaru sebelum menyimpan.

**Rujukan** API §3 (Kelola pilihan produk, Penyesuaian stok) dan §7. ERD `product_categories`, `product_units`, `transactions`, `stock_movements`.

## 8. Aturan bisnis lintas layar

### Uang dan perhitungan

| Nilai | Cara menghitung |
|---|---|
| Subtotal awal item | Jumlah × harga jual per satuan yang dicatat. |
| Subtotal setelah diskon item | Subtotal awal item − potongan item. Jumlah seluruh subtotal ini menjadi dasar diskon transaksi. |
| Penjualan setelah potongan per item | Subtotal setelah diskon item − bagian potongan transaksi yang dialokasikan ke item. |
| Penjualan setelah potongan per transaksi | Jumlah penjualan setelah potongan dari semua item. Ini juga nilai penjualan yang dipakai untuk omzet dashboard dan rekap pada periode yang sesuai. |
| Modal barang terjual | Jumlah terjual × harga beli per satuan yang tercatat saat transaksi, lalu dijumlahkan sesuai kebutuhan. |
| Nilai stok | Stok saat ini × harga beli per satuan produk itu. Total nilai stok adalah jumlah nilai stok seluruh produk aktif. Nilai stok adalah modal yang tertanam di stok tersisa, bukan pemasukan atau pengeluaran (FR-03). |
| Laba penjualan | Penjualan setelah potongan − modal barang terjual. Perhitungan ini mencakup modal produk yang terjual. Biaya operasional usaha berada di luar cakupan laporan. |

Sesuai kontrak, potongan persen dibulatkan ke rupiah terdekat dengan nilai setengah dibulatkan naik. Potongan tingkat transaksi dibagi sesuai porsi subtotal setelah potongan item. Bulatkan jatah ke bawah, lalu bagikan sisa rupiah mulai dari pecahan terbesar. Jika pecahan sama, gunakan urutan `product_id`. Server mengembalikan breakdown untuk UI dan menggunakan rupiah eksak. UI memformat angka dalam rupiah, sementara API mengirim jumlah rupiah sebagai string bilangan bulat dan input persen sebagai string desimal hingga dua angka pecahan.

**Fixture QA `TRX-025`** untuk satu penjualan dua produk. Samakan satuan dan harga pada data uji di seluruh layar. Gunakan Rp85.500 sebagai nilai penjualan akhir pada fixture ini.

| Produk | Jumlah × harga jual | Kotor | Diskon item | Alokasi diskon transaksi | Penjualan setelah potongan |
|---|---:|---:|---:|---:|---:|
| Basreng | 5 bal × Rp14.000 | Rp70.000 | Rp5.000 | Rp6.500 | Rp58.500 |
| Kerupuk | 3 bal × Rp10.000 | Rp30.000 | Rp0 | Rp3.000 | Rp27.000 |
| Total | 1 transaksi | Rp100.000 | Rp5.000 | Rp9.500 | Rp85.500 |

Diskon transaksi 10% dihitung dari Rp95.000. Modal fixture Rp76.000 menghasilkan laba Rp9.500. Nilai Rp100.000 adalah subtotal kotor. Di data uji, kedua produk memakai `bal`. Tim dapat memakai mode harga normal secara eksplisit untuk Kerupuk jika data uji mitra juga menyimpan acuan lain.

### Tanggal, stok, dan riwayat

- **Tanggal usaha** memakai `Asia/Jakarta`. Rekap membaca tanggal transaksi dengan kedua batas inklusif. Waktu pencatatan dipakai untuk aktivitas terbaru, audit, dan urutan kejadian. Kontrak saat ini mengizinkan tanggal hari ini atau tanggal sebelumnya. Tidak ada periode tertutup.
- **Mutasi stok** mencatat setiap perubahan yang dibukukan. Barang masuk manual dan stok awal positif menambah stok. Penjualan mengurangi stok. Koreksi menerapkan selisih berdasarkan arah transaksi asal. Nilai stok sesudah harus sama dengan stok sebelum ditambah atau dikurangi kuantitas mutasi.
- **Snapshot transaksi** mempertahankan nama produk, satuan, harga beli, harga jual dan sumbernya, serta nama mitra bila dipakai. Perubahan master tidak menghitung ulang nominal lama. Koreksi jumlah memakai snapshot tersebut dan membuat revisi baru pada transaksi yang sama. SKU diambil dari master produk karena SKU bersifat tetap.
- **Dua tampilan stok** memiliki tujuan berbeda. Detail Produk menunjukkan saldo stok saat ini dan daftar transaksi dengan kuantitas terkini untuk produk tersebut. Ledger menunjukkan kronologi mutasi asli dan selisih koreksi, lengkap dengan saldo sebelum dan sesudah tiap kejadian.
- **Tidak ada tutup buku.** Tidak ada periode yang dikunci, jadi penjualan bertanggal mundur dan koreksi transaksi boleh dilakukan kapan saja. Rekap, riwayat, dan cetak tetap dapat dibaca kapan saja. Stok bulanan tanggal 1-7 adalah hitung stok fisik di luar sistem.

## 9. Kebutuhan lintas perangkat dan sistem

| ID | Kebutuhan | Pemeriksaan penerimaan |
|---|---|---|
| NFR-01 | HP sebagai perangkat utama dan desktop tetap didukung. Pakai komponen bersama, token `asah.*`, dan pola halaman di UI Screen Spec. | Uji alur inti pada lebar acuan HP 390 px dan desktop. Form panjang, keyboard ponsel, navigasi bawah, dan safe area tetap memberi akses ke field, kesalahan, dan tombol tindakan. |
| NFR-02 | Kontrol bisa digunakan dengan sentuhan, keyboard desktop, dan pembaca layar. | Target sentuh utama minimal 44 × 44 px sesuai acuan desain. Kontrol ikon diberi nama yang dapat dibaca. Fokus terlihat, label dan pesan melekat ke input, dan status bisa dibedakan melalui teks atau bentuk. |
| NFR-03 | Keadaan memuat, kosong, gagal, dan berhasil terlihat di alur yang membutuhkannya. | Bedakan daftar kosong, filter tanpa hasil, kegagalan koneksi, dan sukses. Error item menunjuk baris yang harus diperbaiki. Isian tetap ada saat kembali antarlangkah dan saat penyimpanan gagal selama alur masih terbuka. Persistensi draft saat halaman ditutup belum ditetapkan. |
| NFR-04 | Data privat hanya dapat ditarik oleh sesi pengelola yang sah. | Uji akses tanpa sesi ke daftar produk gudang, harga acuan, transaksi, rekap, dan analitik. Cookie sesi memakai `HttpOnly`, `Secure`, `SameSite=Lax`, dan masa berlaku maksimal 24 jam. Respons privat memakai `no-store` dan permintaan perubahan data memeriksa asalnya sesuai kontrak. |
| NFR-05 | Penyimpanan tahan konflik, klik ganda, dan respons yang hilang. | Uji pengiriman ulang, dua penjualan bersamaan, perubahan harga sejak pratinjau, konflik revisi, dan kegagalan batch. Periksa bahwa setiap hasil konsisten di transaksi, stok, dan ledger. |

## 10. Ukuran keberhasilan

Target di bawah ini adalah **usulan untuk uji coba**, karena belum ada pengukuran waktu atau tingkat keberhasilan pencatatan sebelumnya. Tim dapat menguji alur dengan Sony dan operator yang ditunjuk, mencatat jumlah percobaan, lalu menilai hasil bersama. Metrik penggunaan hanya memakai transaksi gudang yang termasuk cakupan proyek.

| Metrik | Cara ukur dan waktu evaluasi | Target awal | Target lanjutan |
|---|---|---|---|
| Tugas katalog selesai | Uji dari HP pada pekan pertama. Satu tugas berhasil bila peserta menemukan produk, membuka Maps, dan membuka WhatsApp sesuai skenario. | 9 dari 10 percobaan | 10 dari 10 |
| Penjualan gudang berhasil dicatat | Uji 10 percobaan di HP dengan variasi mitra, tanpa mitra, dua produk, dan diskon. Percobaan berhasil bila pengelola menyimpan dan membuka detail tanpa bantuan tester. | 9 dari 10 percobaan pada pekan pertama | 10 dari 10 |
| Waktu mencatat pesanan dua produk | Ukur median dari membuka Catat Penjualan sampai layar sukses. Gunakan skenario dengan produk dan data harga sudah disiapkan. | Maksimal 2 menit pada pekan pertama | Maksimal 90 detik setelah satu bulan uji coba |
| Proporsi penjualan gudang tercatat | Bandingkan transaksi valid di dashboard dengan daftar penjualan gudang yang dikonfirmasi Sony selama empat minggu pertama. Laporkan pembilang dan penyebutnya. | Minimal 90% | 100% |
| Kecocokan rekap dengan transaksi | Setiap pekan selama empat minggu pertama, cocokkan satu rekap pilihan Sony dengan rincian transaksi yang sama dan pratinjau cetaknya. | 4 dari 4 tanpa selisih | Pertahankan setiap pekan selama uji coba |

### Pemeriksaan penerimaan capstone

- Perlindungan data privat, stok nonnegatif, pencegahan transaksi ganda, dan hitungan uang wajib lulus pada seluruh kasus uji inti. Uji laba dengan perbandingan hitungan manual untuk produk dan mitra dengan harga berbeda.
- Untuk tanggal yang punya pembanding, total data harian cocok dengan rekap Sony setelah selisih diselesaikan atau hari tersebut ditandai belum tervalidasi. Laporan data mencatat cakupan aktual dan sumber demo secara terpisah.
- Laporan evaluasi menyajikan galat model dan baseline rata-rata bergerak untuk masing-masing horizon saat data uji cukup. Target Project Plan adalah galat model lebih rendah. Jika target belum tercapai, catat hasilnya dan terapkan keadaan baseline atau belum tersedia sesuai FR-15.
- Mas Sony mencoba alur penting secara langsung. Tim mencatat hasil tugas, bagian yang menyulitkan, dan kesesuaian output dengan kebutuhan lapangan.

## 11. Keputusan terbuka

| ID | Keputusan yang dibutuhkan | Penanggung jawab yang diusulkan | Kapan diperlukan |
|---|---|---|---|
| Q-01 — DIPUTUSKAN 1 Des 2026 | Project Plan menyebut tutup buku bulanan tanggal 5. Sony mengonfirmasi langsung (1 Des 2026): tidak ada tutup buku, hanya stok bulanan berupa hitung stok fisik, biasanya tanggal 1-7. Akibatnya: tidak ada fitur penguncian periode, tabel `closing_periods` dihapus dari ERD, dan kode `PERIOD_CLOSED` dihapus dari kontrak API. | Sony Snack + product + backend | Sudah diputuskan. |
| Q-02 — DIPUTUSKAN 11 Des 2026 | Sony fleksibel dan tidak punya kebiasaan diskon khusus, jadi aturan permisif yang berlaku dipertahankan: diskon untuk mitra dan pembeli langsung, sampai gratis, penjualan di bawah modal diperbolehkan, peringatan hanya di tingkat total, penyimpanan tetap berhasil. Tidak perlu ditanyakan lagi ke Sony dan tidak ada perubahan kode. | Sony Snack + product | Sudah diputuskan. |
| Q-03 — DIPUTUSKAN 5 Des 2026 | Pengelola BOLEH menyesuaikan potongan Rp dalam alur koreksi yang sama bila koreksi jumlah membuat potongan melebihi dasar baru. Koreksi hanya tersimpan setelah potongan muat dalam dasar baru; perubahan jumlah dan potongan tercatat di log koreksi sebagai satu revisi. Bila potongan tidak disesuaikan dan tetap melebihi dasar, koreksi tetap ditolak. Alasan: sistem hanya dipakai 2 pengguna dan keduanya pemilik usaha; disetujui ketua tim dan Sony, 5 Des 2026. | Sony Snack + product + desain | Sudah diputuskan. |
| Q-04 — DIPUTUSKAN 5 Des 2026 | Kelengkapan mengikuti audit DS-01: Blok 1 (805 hari) utuh dan dipakai, Blok 2 (224 hari) jeda dan tidak dipakai, Blok 3 (154 hari) sebagian. Definisi nilai: biasanya setelah diskon (konfirmasi Sony, 4 Des 2026). Tanggal mulai operasional: go-live pencatatan transaksi nyata di web (Des 2026), kanal dashboard dan WhatsApp bila bot aktif; celah 26 Okt 2026 sampai go-live tampil sebagai jeda (data absen), bukan nol. Cara impor: skrip seed/upsert oleh Full-Stack lewat Prisma ke `historical_daily_revenue` dari CSV serah terima Data Science, aman dari rangkap karena unik `(date, source)`; kontrak API v1 tidak menyediakan endpoint unggah CSV. Validator: Data Science memvalidasi isi file terhadap catatan Sony; Full-Stack memvalidasi jumlah baris, total pendapatan, dan tampilan grafik setelah impor. Usulan Data Science, disetujui ketua tim 5 Des 2026. **DITAMBAH 9 Des 2026:** dataset versi berikutnya terbit sebagai versi baru dengan label sumber baru (dataset yang sudah dibagikan tidak ditimpa); skrip impor memakai pola ganti sumber, yaitu baris label lama dihapus dan baris label baru dimasukkan dalam satu transaksi saat konfigurasi berpindah sumber, agar tidak ada tanggal sisa dari versi lama. | Sony Snack + tim Data Science + backend | Sudah diputuskan. |
| Q-05 — DIPUTUSKAN 5 Des 2026 | Data minimum: ramalan tampil bila ≥14 dari 28 hari terakhir teramati; model penuh Hybrid mensyaratkan ≥60 hari historis total; di bawah 14/28 status `insufficient_data`; ≥14/28 tetapi total <60 hari boleh fallback Perkiraan Awal. Jendela rata-rata bergerak resmi: Coverage MA-7 (harian), Weekly MA-4 (mingguan), Daily MA-28 (bulanan), komponen adaptif Hybrid MA-56. Periode uji kronologis: Train 31 Jul 2023–27 Apr 2025, Val 28 Apr–20 Jul 2025, Test 21 Jul–12 Okt 2025 (9 minggu penuh), plus Expanding Backtest 7 bulan 2025. Pembaruan tabel `revenue_forecasts`: **DIPUTUSKAN 16 Des 2026:** job peramalan harian otomatis buatan Faried disahkan ketua tim sebagai jalur pembaruan perkiraan produksi, menggantikan proses mingguan DS serah berkas dan Ridho impor. Job berjalan di Google Cloud bersama api, ai-service, dan WAHA dalam H-05, menulis `revenue_forecasts`. Tim DS dikabari, bukan lagi penentu persetujuan. Ambang dan aturan pemilihan perkiraan Q-05 yang lain tetap. Metrik utama: MAE (Rp), didampingi WAPE, MAPE operasional, dan MdAPE. Penanda `method`: `Stage2_Hybrid_SARIMAX_MA56_Kal4Fase` (model utama), `baseline_rata_rata_bergerak` (fallback Perkiraan Awal), `null` saat `insufficient_data`. Usulan Data Science di PR #6 (DS-03), disetujui ketua tim 5 Des 2026. | Tim AI, Data Science + product + backend | Sudah diputuskan. |
| Q-06 | Di mana akses Riwayat mutasi stok di Detail Produk serta rincian diskon di Detail Transaksi untuk HP dan desktop? Apakah pencarian pembeli langsung dan field catatan penjualan dibutuhkan? | Sony Snack + desain + frontend | Saat finalisasi layar. Kontrak sudah menyediakan data mutasi dan potongan, serta menerima catatan opsional. |
| Q-07 — DIPUTUSKAN 16 Des 2026 | Bagian kategori DIPUTUSKAN: kategori dan satuan menjadi daftar pilihan tersimpan yang dikelola pengelola sendiri (FR-19); daftar awal kategori diisi dari daftar Sony saat pengisian data awal, satuan diisi awal `pak`, `toples`, dan `bal`, dan keduanya dapat ditambah pengelola setelah aplikasi berjalan. Bagian alamat, URL Maps, nama, dan nomor kontak publik diterima dari ketua tim 16 Des 2026. Nilainya hanya disimpan di env API (`PUBLIC_*`), tidak ditulis di repo. Pengembangan tetap memakai data uji yang ditandai. | Sony Snack + product | Sudah diputuskan. Pengisian env mengikuti deploy H-05. |
| Q-08 | ~~Bentuk demo dan integrasi bot WhatsApp~~ **SUDAH DIPUTUSKAN** pada mentoring 27 November 2026: pengujian lewat Kapso instant setup dengan nomor digital, cadangan bot Telegram, akses lewat whitelist nomor pemilik di Express, dan konfirmasi pemilik wajib sebelum simpan. Lihat FR-16. **DITAMBAH 9 Desember 2026:** urutan prioritas kanal ditegaskan ketua tim, yaitu WhatsApp dulu (Kapso jalur pertama, WAHA jalur kedua sebagai pengecualian yang disadari dari rekomendasi mentoring, Telegram cadangan terakhir). **DITAMBAH 14 Desember 2026:** penerjemah bot di Express yang memanggil Gemini disahkan ketua tim, FastAPI menjadi cadangan dan penyaji peramalan, intent rekap penjualan yang sudah terjadi disahkan terbatas, dan riwayat ke Gemini tidak boleh memuat balasan bot berangka. Hosting resmi: frontend web di Vercel; backend API, bot, ai-service, dan WAHA di Google Cloud (akun Ridho) memakai kredit trial 300 dolar; database tetap Supabase region Singapura dengan pemegang Ridho dan tidak pindah ke Cloud SQL, diputuskan ketua tim 15 Desember 2026. **DITAMBAH 15 Desember 2026 malam:** ketua tim resmi menyatakan Kapso tidak dapat dipakai, jadi jalur WhatsApp produksi adalah WAHA sesuai prioritas kanal di atas, dengan risiko pemblokiran nomor yang disadari, dan Telegram tetap cadangan terakhir. Web meneruskan panggilan API dan foto produk ke Express lewat proxy satu alamat yang sudah ada, jadi cookie sesi tetap satu alamat dan tanpa CORS. Staging EC2 yang sudah berjalan bersifat sementara untuk uji sebelum pindah, dan dokumentasi API di staging tidak boleh terbuka publik. | Tim AI + Full-Stack | Selesai. |
| Q-09 | Di bagian mana pengelola mengatur batas stok minimum dan membaca peringatannya? | Sony Snack + desain + tim web | Sebelum mengerjakan fitur tambahan stok minimum. |
| Q-10 | Apakah istilah *income/outcome* di Project Plan cukup dilayani oleh rekap penjualan, modal barang terjual, laba, dan riwayat barang masuk? Jika Sony juga membutuhkan ringkasan uang pembelian stok pada periode tersebut, sepakati metrik dan tampilan privatnya. | Sony Snack + product + backend | Saat validasi isi laporan. Rekap periode bebas yang sekarang tetap dapat dibangun. |

## 12. Jadwal, hasil kerja, dan validasi

### Jangkar tanggal dan hasil kerja

Jadwal rinci di Project Plan bersifat arahan, bukan janji; tim menyesuaikan urutan kerja dengan ketersediaan masing masing anggota. Yang mengikat adalah jangkar program dan hasil mentoring berikut:

| Tanggal | Jangkar |
|---|---|
| 3 Desember 2026 | Dataset final tim Data Science selesai (batas dari sesi mentoring). |
| 4–6 Desember 2026 | Laporan Kemajuan program. |
| 10 Desember 2026 | Target satu alur jalan ujung ke ujung: web, api, database, dan jalur bot sesuai FR-16. |
| 20 Desember 2026 | Final Deliverables: MVP, dataset dan kamus data final, model dan laporan evaluasi, prototipe bot, panduan, dan dokumentasi. |

Di antara jangkar itu, pekerjaan dipecah kecil kecil di papan tugas §14 supaya bisa diambil kapan pun tanpa menunggu rantai panjang. Sinkronisasi tim dilakukan seminggu sekali untuk membongkar tabrakan kontrak; sisanya berjalan lewat Pull Request.

### Hasil kerja dan bukti penerimaan

| Hasil kerja | Bukti yang disiapkan tim | Penanggung jawab di Project Plan |
|---|---|---|
| MVP web dan kode sumber | Katalog, dashboard privat, pencatatan, rekap, serta analitik dapat dijalankan. Data produk awal terisi dan alur utama sudah diuji di HP serta desktop. | Rindra (dashboard dan kalkulasi) dan Rizky Fajar (database dan API stok). |
| Dataset dan kamus data | Dataset pendapatan harian yang sudah dibersihkan, sumber dan cakupan per tanggal, hasil pencocokan ke rekap Sony, dan penjelasan untuk data **DUMMY** bila digunakan. | Ananta dan Rizki Utama. |
| Model dan hasil evaluasi | Kode atau artefak model yang dapat dijalankan ulang, keluaran mingguan dan bulanan ketika data mencukupi, tabel perbandingan dengan baseline, serta keputusan nilai yang ditampilkan di dashboard. | Faried, dengan data yang disiapkan tim Data Science. |
| Laporan analisis tren harian | Dokumen untuk Mas Sony berisi periode, sumber, temuan, batasan data, serta rekomendasi untuk operasional dan pembelian stok. Rekap A4 di aplikasi tetap berisi angka penjualan untuk rentang yang dipilih. | Ridho. |
| Prototipe bot WhatsApp | Cara menjalankan, cakupan demo, skenario pesan, dan hasil uji. Jalur produksi WAHA (Kapso resmi dinyatakan tidak dapat dipakai 15 Desember 2026), cadangan Telegram, dan pagar FR-16 didokumentasikan. Web tetap menjadi jalur pencatatan bila kanal bermasalah. | Faried untuk integrasi. Bentuk demo mengikuti FR-16. |
| Panduan, dokumentasi teknis, dan laporan uji | Panduan pengelola mencakup penerimaan, penjualan, baca laba, rekap, dan analitik. Dokumentasi teknis menjelaskan cara menjalankan proyek, data, dan integrasinya. Laporan mencatat skenario, hasil aktual, status, bug, penanggung jawab perbaikan, waktu uji ulang, serta umpan balik demo Mas Sony. | Seluruh tim. |

### Skenario uji bersama tim

| Skenario | Hasil yang diharapkan |
|---|---|
| Penerimaan, penjualan, dan koreksi lewat web | Penerimaan `+50 bal` mengubah stok dan ledger. Penjualan `10 bal` ke Toko A menyimpan penerima dan mengurangi stok sekali. Input kosong, negatif, desimal, teks, dan stok kurang ditolak. Koreksi menerapkan selisih terhadap stok aktual. |
| Harga, laba, dan laporan bulanan | Uji beberapa produk dengan margin berbeda. Cocokkan laba `Rp300.000` pada contoh tanpa diskon dan fixture `TRX-025` yang memakai dua tingkat diskon. Jumlahkan manual satu periode dan cocokkan dengan rekap dan cetak. |
| Katalog dan login | Dari HP dan desktop, uji nama, foto, deskripsi, Maps, dan kontak. Periksa respons publik bebas harga, stok, dan laba. Uji login salah, login benar, serta akses privat tanpa sesi. |
| Tren dan perkiraan | Gunakan fixture 30 hari untuk memeriksa pengelompokan, dua sumber pada tanggal tumpang tindih, hari kosong, dan label dummy. Uji model pada periode dengan aktual diketahui serta keadaan saat data belum cukup. |
| Bot sesuai cakupan demo | Uji cek stok, pesan valid, format salah, produk tak dikenal, pesan berulang, dan pengirim tanpa izin. Jika integrasi aktif, cocokkan transaksi, sisa stok, dan laba dengan dashboard. |

Project Plan menempatkan pengujian sejak pengembangan tiap fitur. Tim mencatat hasil di lembar uji bersama, mencatat bug di GitHub Issues, lalu menjalankan ulang kasus yang diperbaiki sebelum demo dan pengumpulan.

## 13. Rujukan lintas dokumen

`[Asah 2026] Project Plan - A26-CS134.pdf` menjadi acuan cakupan capstone dan hasil kerja. UI Screen Spec menjadi acuan tampilan dan alur web. Kontrak API dan ERD menjadi acuan pertukaran data, relasi, snapshot, dan audit. Untuk harga dan stok publik, diskon dua tingkat, serta akses rekap, PRD mengikuti konfirmasi Sony setelah Project Plan terbit.

| Bagian Project Plan | Penerapan di PRD |
|---|---|
| §A–B · Ringkasan, fitur, dan hasil kerja (halaman PDF 3–7) | Prioritas wajib tren dan model, digitalisasi data, prototipe bot, serta fitur tambahan integrasi dan peringatan stok minimum. |
| §C · Jadwal (halaman PDF 8–9) | Milestone integrasi 10 Desember dan tahap pengujian, demo, dokumentasi, serta pengumpulan. |
| §D–E · Sistem, sumber data, dan risiko (halaman PDF 10–15) | Kanal WhatsApp privat, mutasi stok, data agregat, baseline prediksi, fallback web dan estimasi. Tanggal 5 dicatat sebagai konteks yang menunggu konfirmasi. |
| §F · Pengujian (halaman PDF 16–18) | Uji stok, margin, rekap bulanan, validasi formulir, tren, forecast, dan skenario bot. Skenario katalog memakai aturan terbaru pada FR-01. |

| Area | UI Screen Spec Sony Snack.md | API contract - Sony Snack.md | ERD Sony Snack.mmd |
|---|---|---|---|
| Publik, login, dashboard | `PUB-01–02`, `ADM-01–02` | §2–3 | `users`, `auth_sessions`, `products`, `transactions`. Profil publik berasal dari konfigurasi sesuai kontrak. |
| Produk, stok awal, barang masuk | `INV-01–05` | §3, §5, §7, §10 | `products`, `transactions`, `transaction_items`, `stock_movements` |
| Mitra dan acuan harga | `MTR-01–04` | §4, §6 | `partners`, `partner_prices`, `products` |
| Penjualan, riwayat, koreksi | `TRX-01–04` | §6–8, §10–11 | `transactions`, `transaction_items`, `stock_movements`, `correction_logs`, `idempotency_requests` |
| Rekap, cetak, analitik | `REP-01–03` | §9–11 | `transactions`, `transaction_items`, `historical_daily_revenue` |
| Bot WhatsApp | UI web hanya memuat kontak publik. `D-10` mencatat bot belum tergambar. | Memuat kanal transaksi dan aturan penjualan. Akses pengelola lewat WhatsApp, gerbang Express, dan kontrak Express ke FastAPI mengikuti FR-16 dan Lampiran A. | `transactions.channel`, `users`, `stock_movements`, `idempotency_requests` |
| Peringatan stok minimum | Belum ada rancangan kontrol. | Belum menjabarkan pengaturan batas atau peringatan. | `products.minimum_stock` |

## 14. Papan tugas

Papan tugas resmi tim tinggal di bagian ini: kode tugas, pemilik, yang ditunggu, dan ukuran selesai. Tugas dianggap selesai hanya bila ukuran selesainya terbukti. Kode: `FS` Full-Stack, `AI` Next-Gen AI, `DS` Data Science, `H` serah terima antar divisi.

| Kode | Tugas | Pemilik | Menunggu | Selesai jika |
|---|---|---|---|---|
| H-01 | Bekukan ERD dan kontrak API versi 1 dari UI Spec, termasuk kontrak Express ke FastAPI (Lampiran A) | Rindra (pemilik kontrak), semua divisi usul | - | Dokumen di repo, semua divisi menyatakan bisa mulai dari dokumen itu |
| FS-01 | Database PostgreSQL + skema Prisma dari ERD + data seed sementara | Ridho | H-01 | Skema jalan dari ERD, seed terisi tanpa data identitas toko atau sales |
| FS-02 | Katalog publik (alur bukti pertama, ujung ke ujung) | Rindra | FS-01 | Daftar produk tampil dari database lewat API. Respons publik tanpa harga dan stok. Landing memakai desain kontributor yang disetujui, termasuk animasi 3D dan audio opsional. |
| FS-03 | Login pengelola dan dashboard privat | Ridho, Rizky | FS-01 | Sesi yang sah membuka dashboard, akses tanpa sesi ditolak |
| FS-04 | Produk, stok, dan barang masuk. Tambahan 17 Desember 2026: arsip produk dan aktifkan kembali (FR-03, kontrak API §3). Tambahan 18 Desember 2026: barang masuk batch banyak item satu transaksi (FR-05, kontrak API §5). Tambahan 27 Desember 2026: tampilan daftar Produk & Stok tanpa kategori dan tanpa kolom Aksi, kolom Nilai stok, dan ringkasan total nilai stok serta stok per satuan produk aktif (FR-03) | Ridho, Rizky | FS-03 | Tambah produk dan barang masuk mengubah stok dan tercatat di mutasi. Barang masuk batch: wizard multi-baris tambah/hapus baris dan satu transaksi atomik untuk seluruh item. Arsip produk: tombol Arsipkan produk di Detail Produk dengan peringatan konfirmasi, tab Arsip di Produk & Stok, dan Aktifkan kembali bekerja sesuai FR-03 tanpa menghapus riwayat. Daftar Produk & Stok 27 Desember 2026: kategori dan filter kategori tidak tampil di halaman itu, kolom Nilai stok dan ringkasan total dari seluruh produk aktif tampil benar lintas paginasi dan tidak berubah oleh pencarian atau tab, baris dan kartu produk membuka Detail Produk, dan edit produk berjalan dari Detail Produk sesuai FR-03 |
| FS-10 | Kelola pilihan produk (kategori dan satuan tersimpan) dan penyesuaian stok | Ridho, Rizky (api), Rindra (web) | FS-03 | Kategori/satuan tersimpan dapat ditambah dan terpakai di wizard Tambah dan Edit Produk setelah login ulang (filter kategori di daftar Produk & Stok dihapus 27 Desember 2026, FR-03); penyesuaian stok tercatat sebagai transaksi jenis `penyesuaian_stok` dan tampil di riwayat produk (FR-19) |
| FS-11 | Impor data histori DS ke basis data dan endpoint analitik | Ridho, Rizky | DS-03 | 857 baris `historical_daily_revenue` terimpor dan terverifikasi (jumlah baris dan total pendapatan cocok dengan serahan DS), `GET /analytics/trends-forecast` membalas sesuai kontrak §9 |
| FS-05 | Mitra dan harga acuan | Rizky | FS-03 | Harga acuan per mitra tersimpan dan terpakai sebagai nilai awal penjualan. Frontend memakai frame Pencil `AJACk` (desktop) dan `yFijd` (HP). |
| FS-06 | Catat penjualan, diskon dua tingkat, dan laba | Rindra, Ridho | FS-04, FS-05 | Fixture TRX-025 cocok: bersih Rp85.500, modal Rp76.000, laba Rp9.500 |
| FS-07 | Riwayat, koreksi jumlah, rekap, dan cetak | Rizky, Rindra | FS-06 | Koreksi 5 ke 4 mengembalikan stok 1, rekap cocok dengan rincian transaksi |
| AI-01 | Uji Kapso instant setup dengan nomor digital pengujian; siapkan cadangan bot Telegram. **Selesai:** ketua tim resmi menyatakan Kapso tidak dapat dipakai pada 15 Desember 2026, jalur WhatsApp produksi beralih ke WAHA (lihat Q-08 dan kontrak API §12), Telegram tetap cadangan terakhir | Faried | - | Hasil uji Kapso tertulis dan keputusan kanal produksi tercatat |
| AI-02 | Flowchart alur percakapan bot dan definisi intent | Faried | - | Flowchart disetujui ketua tim sebelum pengkodean |
| AI-03 | Intent classifier dan penerjemah pesan bot (sejak 14 Des 2026 jalur utama di Express memanggil Gemini, FastAPI cadangan dan penyaji peramalan) | Faried | AI-02, H-01 | Contoh pesan Project Plan diterjemahkan ke data terstruktur, nama tak dikenal dikembalikan sebagai tak dikenali |
| FS-08 | Gerbang webhook WhatsApp di Express: validasi, whitelist nomor pemilik, terjemahkan pesan, konfirmasi, simpan | Ridho | AI-03, AI-01 | Pesan luar whitelist ditolak, penjualan dan barang masuk satu atau beberapa item tersimpan hanya setelah konfirmasi pemilik; batch barang masuk atomik dan produk ambigu/duplikat/arsip ditolak tanpa tulis |
| DS-01 | Audit dan bersihkan dataset: bedakan 0 dan NaN, perbaiki 28 hari Blok 3, hapus kolom identitas | Ananta, Rizki | - | Dataset final dan kamus data selesai paling lambat 3 Desember 2026 |
| DS-02 | Eksplorasi data dan seri pendapatan untuk analitik | Ananta, Rizki | DS-01 | Seri harian tersedia dengan status cakupan per tanggal |
| DS-03 | Dua eksperimen perkiraan (sadar data hilang dan imputasi berpola) + laporan evaluasi | Ananta, Rizki | DS-02 | MAE dan MAPE kedua pendekatan tercatat pada potongan waktu yang sama, pemenang dan alasannya tertulis |
| DS-04 | Dokumentasi asal data dan rapikan dokumen DS | Ananta, Rizki | DS-03 | Dokumen asal data tersedia, README/kamus data/panduan serah terima konsisten dengan hasil, tanpa data toko |
| H-02 | Hasil perkiraan tersimpan dan terbaca dashboard | Faried, Rindra | DS-03 | Kartu perkiraan menampilkan nilai dengan pengingat estimasi atau status belum tersedia. Dashboard menampilkan tren mingguan bulan berjalan dengan tautan ke Analitik. |
| H-03 | Laporan Kemajuan | Seluruh tim | - | Terkumpul pada rentang 4 sampai 6 Desember 2026 |
| H-04 | Paket Final Deliverables | Seluruh tim | Semua tugas di atas | MVP, dataset, laporan evaluasi, prototipe bot, panduan, dan dokumentasi siap pada 20 Desember 2026 |
| H-05 | Deploy backend, bot, ai-service, WAHA, dan job peramalan harian ke Google Cloud (akun Ridho); database tetap Supabase, frontend tetap Vercel. Cabang mengikuti aturan git yang berlaku | Ridho | FS-08 | Alamat HTTPS backend hidup, web Vercel tersambung ke backend, bot WAHA menjawab pesan nomor whitelist, dan dokumentasi API tidak terbuka publik |

### Daftar layar web

Papan di atas tersusun per fitur. Daftar ini memetakan pekerjaan layar web di dalam tugas-tugas itu, supaya setiap layar punya konteks desain dan data yang jelas. Kepemilikan layar mengikuti pemilik kode tugasnya; daftar ini tidak memindahkan kepemilikan, hanya memetakan bagian web di dalamnya (layar dikerjakan Rindra, endpoint oleh pemilik api-nya).

| Layar | Jenis | Node desain | Melayani tugas | Sumber data (kontrak-api) | Status |
| --- | --- | --- | --- | --- | --- |
| Landing dan detail katalog publik | Utama (publik) | Desain kontributor yang disetujui untuk desktop dan HP | FS-02 | Daftar dan detail produk publik, profil usaha (§2) | Selesai (PR #51, logo PR #50). Produk tanpa foto memakai ilustrasi per jenis camilan (disetujui ketua tim 16 Des 2026). `GET /public/business-profile` tersedia di Express dari konfigurasi env. Situs live masih memakai produk contoh sampai backend H-05 tersambung dan env `PUBLIC_*` diisi. |
| Login | Utama (publik) | `yZe0Z` (desktop), `TrFmx` (HP) | FS-03 | Bagian auth (§2), `src/lib/session.ts` | Selesai, tersambung API (PR #10, integrasi PR #35) |
| Dashboard | Utama | `EgPOp` (desktop), `yslgb` (HP), `NZ8Ih` (menu HP) | FS-03 | `GET /dashboard/overview` (§3), `src/lib/dashboard.ts` | Selesai, tersambung API (PR #10, PR #11, integrasi PR #35) |
| Produk & Stok (termasuk Detail Produk dan bagian Kelola pilihan produk, menyatu di page yang sama) | Utama | Daftar `SQw7r`/`Nhj6b`, filter `tTitB`/`FjrCX` (HP juga `T4As2Z`), hasil kosong `YFfAd`/`atAf8`, paginasi tertutup/terbuka `ukLjh`/`Xcwd2` (desktop) dan `rBpOO`/`YZRNw` (HP). FS-10 (desktop/HP): pemicu Kelola `Z8set`/`wYGhD`, terisi `pRDwt`/`hO4Hf`, kosong `tEHhX`/`TOlU8`, tambah kategori `B0EAvY`/`FtoWE`, tambah satuan `xaesr`/`U00m5P`, duplikat `P4GROv`/`MvPAd`, terkunci `P2PrF`/`Jt4O2`, ubah nama `h7vcDD`/`mD2GU`, konfirmasi hapus `HF3xn`/`G90V8f`, Detail dengan riwayat `ykmXE`/`SZtuF` (asal `N9fsOW`/`a9dzy`), Detail tanpa riwayat `c4o8fw`/`tYgro` (asal `cMSqi`/`KjZ7g`). FS-04 arsip (desktop/HP, disetujui 17 Desember 2026): tab Aktif `axAjQ`/`m5FT3`, tab Arsip terisi `MFhPY`/`OXn2W`, Arsip kosong `dmMNI`/`Lm7DU`, pencarian Arsip tanpa hasil `LXR6j`/`g9JID6`, Detail dengan tombol Arsipkan `B8sU3z`/`obxEv`, konfirmasi arsipkan `b4GaHU`/`LCFI5`, konfirmasi memproses `ANga1`/`ygHKi`, konfirmasi gagal `eSnch`/`kxLzO`, Detail produk arsip `Wubjl`/`MZBeB`, gagal mengaktifkan `LX0l8`/`uqVkz` | FS-04, FS-10 | Produk, stok dan pilihan tersimpan (§3), riwayat per produk (§7), `src/lib/products.ts` | Selesai, tersambung API (integrasi PR #36). Tab Arsip, tombol Arsipkan produk di Detail Produk, peringatan konfirmasi, dan Aktifkan kembali diputuskan 17 Desember 2026 (FR-03). Semuanya sudah terimplementasi di API dan web. Perubahan daftar 27 Desember 2026 (FR-03: tanpa kategori dan kolom Aksi di halaman ini, kolom Nilai stok, ringkasan total produk aktif) belum mempunyai frame Pencil baru; jangan mengarang Node ID. Tampilannya disusun dari komponen yang sudah ada dan hasil visualnya wajib dicek ketua tim sebelum dianggap final |
| Mitra & harga acuan (termasuk Detail Mitra dan form Tambah Mitra, menyatu di page yang sama) | Utama | Frame desktop/HP `AJACk`/`yFijd`: daftar dan filter `I8Lauq`/`r9y1XH`, belum ada mitra `CEydk`/`Jrrlu`, detail terisi `UYCCZ`/`J7FvR`, detail tanpa harga acuan `EbWXj`/`hdVna`, tambah `jz6pv`/`pcxtp`, edit `J9lNU`/`mhqh1`, validasi form `Z0Fnro`/`ve9mP`, editor batch `ZbSLT`/`Vkh0l`, baris atau harga kosong `Tbf8i`/`qZm0j`. Hasil filter tanpa kecocokan dan paginasi mengikuti pola Produk & Stok. | FS-05 | Mitra dan harga acuan (§4), `src/lib/partners.ts` | Selesai, tersambung API (integrasi PR #37) |
| Riwayat & detail transaksi (menyatu di page yang sama) | Utama | Desktop/HP: frame induk `bgxA8`/`VdQ8C`, daftar `Gdnyv`/`OtSAy`, filter `r4nne6`/`Xivgg`, hasil kosong `asFoT`/`gLtmm`, detail penjualan `AXfFD`/`UrYsz`, barang masuk `yNLcf`/`qgMkq` dengan slot pilih foto `VOQGc`/`Qn7mi`, penyesuaian stok `r0WDHl`/`sS8gz`. | FS-07 | Riwayat dan detail (§7), `src/lib/transactions.ts` | Selesai, tersambung API (integrasi PR #53) |
| Rekap & cetak | Utama | Desktop/HP: frame induk `H5ZDFG`/`vte54`, rekap terisi `BG5E1`/`F21pj`, tanpa penjualan `b23h2`/`A9nCO`, pratinjau cetak `Oqv6y`/`KexhY` dengan lembar A4 `Zv3Id`/`SW9Ow`. Rentang kosong memakai frame pratinjau yang sama. | FS-07 | Rekap dan cetak (§9), `src/lib/reports.ts` | Selesai, tersambung API (integrasi PR #53) |
| Analitik, kartu Perkiraan, dan kartu Tren Penjualan di Dashboard | Utama | Desktop/HP: induk Analitik `I1pVT6`/`SQrgn`, Analitik terisi dengan pengingat `q90zH`/`oBkIZ`, Analitik berjeda `IdLPf`/`Js4mb`, Analitik belum tersedia `y1W2XS`/`m11WNk`. Dashboard `G0B5bI`/`Y4Fmu9` dengan varian tren berjeda `sZuxO`/`oh1Fd` dan belum tersedia `sNZMx`/`CQ8rY`. Panel Perkiraan tersedia tanpa label demo `xMPCe`/`Dx6eW` dan belum tersedia `R9doCI`/`fsv4D`. Varian horizon `Womdc`: Hybrid `qolBA`, Perkiraan Awal `aH1ZR`, data belum cukup `AmNuI`, belum dikonfigurasi `iIv5Y`. | H-02 | Analitik (§9), `src/lib/analytics.ts` | Selesai, tersambung API (integrasi PR #39) |
| Tambah Produk (induk: Produk & Stok, pemicu: tombol Tambah produk) | Wizard | Desktop `R7RfV`: informasi `ddeQ6`, stok dan modal `h4sYJm`, periksa `cnwfJ`, berhasil `mH7rV`. HP `JJv2P`: informasi `l2MYQO`, stok dan modal `p893Z`, validasi stok `RmSwp`, periksa `ZXIjD`, berhasil `x2ssGo`. | FS-04 | Produk (§3), `src/lib/product-writes.ts` | Selesai, tersambung API (integrasi PR #36) |
| Edit Produk (induk: Produk & Stok, pemicu: tombol Edit produk di Detail Produk; sejak 27 Desember 2026 tidak ada tombol edit di daftar) | Wizard | Desktop/HP: Formulir `tR5wu`/`tfHzA`, validasi harga beli `xxul7`/`PRQoo`, tanpa foto `YD9W3`/`VjRyN`, gagal simpan `q2IcF`/`gx97r`, Detail setelah simpan `H5D2m`/`eSr9d`. | FS-04 | `PATCH /products/{id}` dan unggah foto (§3), `src/lib/product-writes.ts` | Selesai, tersambung API (integrasi PR #36) |
| Barang Masuk (induk: Dashboard/Produk & Stok, termasuk Detail Produk, pemicu: tombol Barang masuk) | Wizard | Desktop/HP frame lama satu produk: Pilih produk `sdfOm`/`fzN8j`, Jumlah & tanggal `K2SnE`/`rOl5N`, dari Detail Produk `YCqZZ`/`ICovU`, jumlah tidak valid `UZKH5`/`x6BGB7`, Periksa `SKzNF`/`QckwT`, Berhasil `JNxQ2`/`BcCVQ`, tanpa produk aktif `L1NT6t`/`dNW3l`. Indikator langkah `eQ8Px`. Dashboard terisi `yA2Yb`/`k9Ul3u`, baris barang masuk `Ic9p5`/`E61ov`. Frame wizard multi-baris batch (tambah/hapus baris, periksa banyak item) belum ada; jangan mengarang Node ID. Tampilan batch disusun dari komponen yang sudah ada dan disesuaikan bila framenya keluar | FS-04 | `POST /stock-in` batch (§5), Dashboard (§3), riwayat per produk (§7), `src/lib/product-writes.ts` | Wizard satu produk selesai tersambung API (integrasi PR #36); batch banyak item diputuskan 18 Desember 2026: API, bot, dan tampilan batch di Riwayat, Detail, Koreksi, dan wizard multi-baris selesai; desain wizard multi-baris menunggu frame Pencil |
| Penyesuaian Stok (induk: Produk & Stok pada Detail Produk, pemicu: tombol Sesuaikan stok) | Wizard | Desktop/HP: Isi `TM2N0`/`D6LFy`, pilihan alasan `IDQde`/`AAGcS`, jumlah tidak valid `u8UBNq`/`Zox7x`, alasan wajib `HJobL`/`v72Aup`, tanpa perubahan `d4z23N`/`H7fLb3`, siap diperiksa `VnmRv`/`HPx2k`, Periksa `Day4r`/`D3hvT5`, stok berubah `FTrAB`/`r7CDW`, Berhasil `IPoOx`/`Q3g88k`. Indikator langkah bersama `eQ8Px` | FS-10 | Penyesuaian stok (§3), riwayat per produk (§7), `src/lib/product-writes.ts` | Selesai, tersambung API (integrasi PR #36) |
| Catat Penjualan (induk: Dashboard, atau Produk & Stok dan Detail Produk bila dibuka dari sana, pemicu: tombol Catat penjualan) | Wizard | Desktop `pbjGZ`, HP `mPRt6`. Mitra desktop/HP `xxyQn`/`ngDCw`, `taWDd`/`B1lxo`, `CVrhE`/`lNrK6`. Tanpa mitra `ZpoDG`/`qtv6d`, `MJ3yH`/`V7hDq`, `s1LBJr`/`j2fVG`. Berhasil untuk kedua pembeli `gOlo3`/`XR7up`. Harga manual `u22RA`/`V6X6j`. Diskon item dan transaksi HP `y2wIu`, `z2jbcR`. Pesan stok kurang `kCLzC`. Peringatan, pemulihan pratinjau, dan varian field lain menyatu dalam langkah terkait. | FS-06 | Catat penjualan (§6), `src/lib/sale-writes.ts` | Selesai, tersambung API (integrasi PR #52) |
| Koreksi Transaksi (induk: Riwayat/detail transaksi, pemicu: aksi Koreksi) | Wizard | Desktop/HP pada `bgxA8`/`VdQ8C`: penjualan Ubah `cFWwr`/`mj5h7`, Periksa `CsG8N`/`psc8H`, Selesai `cZeW2`/`vdnI9`; barang masuk Ubah `ZPZtF`/`nA0TX`, Periksa `rSzEZ`/`g7SsG`, Selesai `RkAgS`/`j1FdO`; diskon item `ZWZPq`/`VBsoz`, diskon transaksi `rBkMV`/`t5D1O7`, jumlah tidak valid `wJFtX`/`AznSH`, tanpa perubahan `grOTL`/`C9CRP`, stok tidak cukup `Q9ZV9`/`WIn4m`, periksa ulang `p4o9Ui`/`hSMwY`, revisi berubah `r9EUjY`/`g5TcJb`. | FS-07 | Koreksi jumlah (§8), `src/lib/transaction-corrections.ts` | Selesai, tersambung API (integrasi PR #53) |

#### Keadaan memuat (FS-03)

Acuan Pencil ada di halaman `O0x8KX` dengan komponen keadaan memuat `C6OQ0T`.

| Layar | Desktop | HP |
| --- | --- | --- |
| Dashboard | `GRJtV` | `H5sOB` |
| Produk & Stok | `wc3jY` | `pGcMD` |
| Detail Produk | `TgsJJ` | `i11paB` |
| Kelola pilihan produk | `skXSG` | `ZdrXj` |
| Mitra | `q9XMos` | `PzlCU` |
| Mitra saat kunjungan ulang | `UZB2x` | `weXsd` |
| Detail Mitra | `k1edQx` | `RrvOr` |
| Tambah Mitra | `dwi2A` | `V4vG66` |
| Edit Mitra | `yVnwx` | `IQCuo` |
| Kelola Harga Acuan | `NkUmd` | `e6iGuC` |
| Analitik | `ZFiKj` | `JqBoH` |
| Tambah Produk | `jiEAI` | `A74ct` |
| Edit Produk | `v7Zlyv` | `g19lK` |
| Barang Masuk | `AH3yH` | `pUgdD` |
| Penyesuaian Stok | `V3xUUM` | `lPJQd` |
| Catat Penjualan, langkah item | `gMlak` | `sQz2p` |

Aturan eksekusi layar (ditetapkan ketua tim 6 Des 2026):

1. **Gerbang Node ID.** Tidak ada layar atau alur yang boleh dibangun sebelum ketua tim memberikan Node ID yang tepat untuk layar/alur itu, tiap varian desktop dan HP. Agent wajib meminta dan berhenti menunggu; tidak boleh menebak, mengganti dengan frame lain, atau mengarang tampilan. Node ID yang diberikan dicatat ke tabel ini.
2. **Dua jenis layar.** Layar utama memakai kerangka dashboard (sidebar desktop, navigasi HP) dan menjadi tujuan menu navigasi. Alur wizard adalah desain tanpa sidebar: alur langkah terfokus yang terbuka dari tombol aksi tertentu di layar induknya. Wizard dibangun sebagai rute sendiri yang masih di dalam area dashboard tetapi dirender tanpa kerangka sidebar, persis desainnya; penjaga sesi tetap berlaku, dan selesai atau batal kembali ke layar induk. Wizard tidak dibungkus kerangka dashboard dan tidak menjadi tujuan menu navigasi. Form pendek yang butuh konteks daftar (contoh: Tambah Mitra) menyatu di page induknya, bukan wizard.
3. **Ukuran selesai layar web.** Layar dinyatakan selesai jika: (a) tampilannya persis frame desainnya, termasuk keadaan kosongnya (nilai nol, daftar kosong, dan teks keadaan kosong sesuai desain); (b) data mock-nya berbentuk persis jawaban endpoint kontraknya; (c) datanya mengalir lewat satu modul data khusus layar itu, sehingga penyambungan API asli cukup mengganti isi modul tersebut. Kerangka tanpa isi desain tidak lolos ukuran ini.

## Lampiran A · Koreksi wajib untuk ERD dan kontrak API

Koreksi berikut berlaku sebelum kedua dokumen dibekukan sebagai versi 1:

1. **Kontrak Express ke FastAPI ditambahkan ke kontrak API.** Isinya minimal: bentuk pesan yang dikirim Express ke ai-service (isi pesan, nomor pengirim yang sudah terverifikasi, konteks produk), bentuk hasil terjemahan yang dikembalikan (maksud, produk, jumlah, penerima, status nama produk dikenali atau tidak), dan bentuk jawaban baca untuk cek stok. Tanpa bagian ini divisi AI tidak punya kontrak untuk dikerjakan. Catatan 10 Desember 2026: butir ini sudah terwujud sebagai bagian 12 kontrak API dengan bentuk final yang lebih sempit dan disengaja: nomor pengirim berhenti di Express (Express yang memverifikasi identitas, ai-service tidak membutuhkan nomor pemilik) dan konteks produk diselesaikan dari katalog resmi, jadi request ke ai-service hanya memuat `message_id`, `text`, dan `business_date`. Yang berlaku adalah bagian 12.
2. **Satu bahasa untuk nama field.** ERD memakai nama Indonesia (`nama`, `satuan`, `harga_beli`, tabel `pihak`) sedangkan kontrak API memakai nama Inggris (`name`, `unit`, `purchase_price`, `partners`). Pilih satu bahasa untuk nama tabel dan kolom sebelum skema Prisma dibuat, dan samakan kedua dokumen. Nama di kontrak API yang menghadap web dan nama di database tidak harus sama huruf per huruf, tetapi pemetaannya harus tertulis, bukan ditebak.
3. **Tabel hasil perkiraan ditambahkan ke ERD**, misalnya `perkiraan_pendapatan` berisi horizon, periode, nilai, status, alasan, dan waktu pembaruan, supaya respons `forecasts[]` di kontrak API punya sumber data.
4. **Kolom `pedes` pada tabel products dihapus.** Kolom itu tidak berasal dari Project Plan maupun UI Spec dan tidak dipakai kebutuhan mana pun di PRD ini.
5. **Kolom yang belum dipakai ditandai jelas sebagai cadangan**: `products.minimum_stock` menunggu FR-17 dikerjakan dan tidak boleh dianggap fitur aktif. Tabel `periode_tutup_buku` (`closing_periods`) sudah DIHAPUS dari ERD menyusul keputusan Q-01 tanggal 1 Des 2026 (Sony tidak punya tutup buku).

