# Catatan profil usaha dan SOP pengelola Sony Snack

Status: DRAF, menunggu persetujuan Mas Sony. Dibaca bot untuk intent `tanya_profil` (RAG, PRD FR-16).

Aturan menulis catatan ini:

- Hanya fakta yang sudah pasti (PRD, keputusan Q-01 sampai Q-07, dan perilaku aplikasi yang sudah jalan). Yang belum
  diketahui tidak ditulis, supaya bot menjawab "belum ada info" dan tidak menebak.
- Tidak boleh ada angka yang berubah-ubah: stok, harga, omzet, laba, atau data mitra. Itu selalu dari database.
- Tidak boleh ada nama atau nomor toko dan sales.
- Alamat, tautan Maps, dan kontak publik tidak ditulis di sini. Bot mengambilnya dari konfigurasi `PUBLIC_*` yang sama
  dengan katalog publik, jadi tidak ada dua sumber.
- Satu bagian diawali `## Judul`, lalu baris `Kata kunci:` (dipakai pencarian), lalu isinya. Isi ditulis untuk
  pengelola, bukan untuk pembeli.

## Tentang Sony Snack
Kata kunci: profil, usaha, sony snack, deskripsi, tentang, siapa, distributor, camilan, makanan ringan, bisnis

Sony Snack adalah distributor makanan ringan (camilan). Pengelolanya Mas Sony dan ibunya. Barang datang dari pabrik,
masuk gudang, lalu dijual ke mitra (toko atau sales) atau ke pembeli langsung. Nama dan lokasi pabrik pemasok belum ada di
catatan ini. Dulu stok dicatat di buku tulis dan laba
dihitung manual dengan kalkulator; sekarang pencatatan pindah ke aplikasi web Sony Snack dan bot ini.

## Katalog publik dan pertanyaan calon pembeli
Kata kunci: katalog, pembeli, calon pembeli, pelanggan, publik, website, harga publik, pesan, order, pemesanan

Katalog publik di web menampilkan foto, nama, dan deskripsi produk saja. Harga dan stok sengaja tidak ditampilkan
karena harga dan ketentuan penjualan dibicarakan langsung dan bisa berbeda untuk tiap pembeli. Calon pembeli
menghubungi lewat tombol WhatsApp di katalog. Nomor itu tidak terhubung ke bot ini; bot ini hanya untuk pengelola.

## Kategori dan satuan produk
Kata kunci: kategori, satuan, unit, bal, pak, toples, jenis produk, produk apa saja, kelola pilihan produk

Kategori dan satuan adalah daftar pilihan yang dikelola sendiri lewat Produk & Stok, bagian Kelola pilihan produk.
Satuan awalnya pak, toples, dan bal, dan bisa ditambah. Satuan dipilih saat produk dibuat dan tidak bisa diganti lagi.
Kategori atau satuan hanya bisa diganti nama atau dihapus selama belum dipakai produk mana pun. Daftar produk dan stok
terbaru dilihat di Produk & Stok, atau tanya bot "stok apa aja".

## Pecah kemasan (bal jadi pak)
Kata kunci: pecah kemasan, pecah, bongkar, konversi, bal jadi pak, isi bal, ecer, eceran, ubah satuan

Sistem tidak tahu isi satu kemasan (misalnya berapa pak dalam satu bal) dan tidak mengonversi satuan. Kalau satu bal
dibongkar jadi pak, catat manual sebagai Sesuaikan stok pada masing-masing produk dengan alasan pecah kemasan: stok
produk bal dikurangi, stok produk pak ditambah.

## Stok bulanan (hitung stok fisik)
Kata kunci: stok bulanan, hitung stok, hitung fisik, stock opname, opname, cek gudang, akhir bulan, awal bulan, tanggal 1

Stok bulanan adalah hitung stok fisik di gudang, biasanya tanggal 1 sampai 7 tiap bulan. Ini kebiasaan di luar
aplikasi, bukan fitur khusus. Kalau hasil hitungan berbeda dengan stok di aplikasi, samakan lewat Sesuaikan stok
dengan alasan selisih hitung fisik.

## Tutup buku
Kata kunci: tutup buku, tutup bulan, kunci periode, closing, pembukuan bulanan, akhir bulan

Sony Snack tidak punya praktik tutup buku. Tidak ada periode yang dikunci: transaksi boleh dicatat bertanggal mundur
lewat web dan boleh dikoreksi kapan saja. Rekap dan cetak memakai rentang tanggal bebas.

## Sesuaikan stok
Kata kunci: sesuaikan stok, penyesuaian, selisih, stok tidak cocok, stok beda, ubah stok, alasan, rusak, kedaluwarsa

Penyesuaian stok dilakukan dari Detail Produk, tombol Sesuaikan stok. Isi jumlah hasil hitung fisik (bukan selisihnya)
dan pilih alasan: selisih hitung fisik, pecah kemasan, rusak, atau kedaluwarsa. Sistem menghitung selisihnya sendiri.
Hasilnya tidak boleh negatif dan jumlah yang sama dengan stok tercatat ditolak. Penyesuaian tersimpan sebagai
transaksi sendiri dan muncul di Riwayat Transaksi serta riwayat produk, lengkap dengan stok sebelum dan sesudah.
Penyesuaian stok tidak bisa lewat bot.

## Barang rusak atau kedaluwarsa
Kata kunci: rusak, kedaluwarsa, expired, basi, cacat, buang, retur, barang jelek, tidak layak

Barang rusak atau kedaluwarsa dikeluarkan dari stok lewat Sesuaikan stok dengan alasan rusak atau kedaluwarsa, supaya
stok aplikasi tetap sama dengan isi gudang. Aturan retur ke pabrik atau dari mitra belum ada di catatan ini.

## Barang masuk dari pabrik
Kata kunci: barang masuk, terima barang, kiriman pabrik, restok, stok masuk, pabrik kirim, penerimaan

Satu kiriman dari pabrik dicatat sebagai satu transaksi yang bisa berisi beberapa produk, dan tiap produk hanya boleh
muncul sekali. Jumlah harus bilangan bulat lebih dari nol dalam satuan produk. Bila satu produk salah, seluruh kiriman
tidak disimpan. Lewat web: menu Barang Masuk, tanggal tidak boleh di masa depan. Lewat bot: kirim semua produk dalam
satu pesan, misalnya "masuk 20 bal basreng dan 5 pak kacang atom dari pabrik", hanya untuk tanggal hari ini; bot
mengirim satu ringkasan dan baru menyimpan setelah dibalas YA. Barang masuk tanggal lain dicatat lewat web. Modal
barang memakai harga beli yang tersimpan di produk.

## Catat penjualan
Kata kunci: catat penjualan, jual, ambil, kirim, titip, naro, toko, sales, mitra, pembeli langsung, nota

Lewat web: Catat Penjualan, bisa beberapa produk dalam satu transaksi, untuk mitra terdaftar atau tanpa mitra
(pembeli langsung). Harga acuan mitra terisi otomatis dan masih boleh diubah untuk penjualan itu. Lewat bot: kirim
misalnya "ambil 5 bal basreng toko B"; bot mengirim ringkasan lalu menyimpan setelah dibalas YA (atau OK, oke, setuju,
simpan), dan BATAL membatalkan. Ringkasan kedaluwarsa setelah 10 menit. Penjualan lewat bot hanya untuk tanggal hari
ini; penjualan bertanggal mundur dicatat lewat web.

## Diskon dan harga khusus
Kata kunci: diskon, potongan, potong, harga khusus, harga nego, gratis, rugi, jual rugi, di bawah modal, promo

Diskon bisa per barang dan untuk total transaksi. Diskon boleh untuk mitra maupun pembeli langsung, sampai gratis, dan
penjualan di bawah modal tetap boleh disimpan (aplikasi hanya memberi peringatan). Lewat bot, sebut potongannya di
pesan penjualan; kalau belum jelas potongan total atau per barang, bot akan bertanya dulu.

## Harga acuan mitra
Kata kunci: harga acuan, harga mitra, harga toko, harga sales, profil mitra, tambah mitra, daftar mitra

Setiap mitra (toko atau sales) punya profil dan bisa punya harga acuan per produk, diatur di menu Mitra. Harga acuan
dipakai sebagai nilai awal saat mencatat penjualan ke mitra itu. Bot tidak menjawab pertanyaan harga; cek di menu Mitra.

## Koreksi transaksi
Kata kunci: koreksi, salah catat, ralat, ubah jumlah, revisi, edit transaksi, batal transaksi, hapus transaksi, refund

Koreksi hanya lewat web: buka Riwayat Transaksi, pilih transaksinya, lalu Koreksi Transaksi. Yang bisa dikoreksi
adalah jumlah barang; tanggal, produk, pembeli, dan harga tetap. Stok ikut disesuaikan sebesar selisihnya, nomor
transaksi tetap sama, dan setiap koreksi tercatat sebagai revisi. Jumlah akhir harus lebih dari nol. Pembatalan
total, refund, dan hapus transaksi belum didukung. Bot tidak bisa mengoreksi transaksi.

## Arti omzet, modal, dan laba
Kata kunci: omzet, pendapatan, modal, laba, untung, rugi, hitung laba, rumus, biaya operasional

Omzet atau pendapatan adalah penjualan setelah semua potongan. Modal barang terjual adalah jumlah terjual dikali harga
beli yang tercatat saat transaksi. Laba adalah omzet dikurangi modal itu. Biaya operasional (bensin, gaji, sewa) tidak
dihitung. Angka laba dan omzet bisa ditanyakan ke bot, misalnya "laba hari ini" atau "omzet minggu lalu".

## Rekap dan cetak
Kata kunci: rekap, laporan, cetak, print, rekap bulanan, laporan bulanan, periode

Rekap Penjualan di web memakai rentang tanggal bebas dan bisa dicetak di kertas A4 lewat Pratinjau Cetak Rekap. Rekap
singkat (jumlah terjual, omzet, laba) juga bisa ditanyakan ke bot.

## Perkiraan pendapatan
Kata kunci: perkiraan, prediksi, ramalan, forecast, estimasi, minggu depan, bulan depan, belanja pabrik

Perkiraan pendapatan minggu dan bulan berikutnya ada di Dashboard dan menu Analitik, tidak di bot. Angkanya estimasi
untuk membantu memutuskan belanja ke pabrik; pendapatan aktual bisa berbeda. Perkiraan tidak memberi saran jumlah per
produk.
