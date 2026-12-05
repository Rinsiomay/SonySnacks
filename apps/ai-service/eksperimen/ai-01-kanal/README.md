# Eksperimen AI-01: uji kanal Telegram dan Kapso

**Kode tugas** AI-01 (PRD §14): uji Kapso instant setup dengan nomor digital pengujian, dan siapkan cadangan bot Telegram.
**Selesai jika** pesan uji masuk ke webhook percobaan, dan hasil serta kendalanya tertulis di bawah.

> Folder ini hanya alat uji kanal, **bukan bagian dari layanan ai-service**. Di sistem jadi, pesan WhatsApp/Telegram hanya diterima Express (`apps/api`, FS-08), yang memvalidasi webhook dan whitelist pemilik lalu meneruskan teks ke ai-service lewat `POST /internal/interpret` (kontrak API §12). Skrip di sini tidak menyentuh database.

## Telegram (cadangan resmi)

### Persiapan

1. Buat bot lewat **@BotFather** di Telegram: `/newbot`, isi nama dan username berakhiran `bot`.
2. Salin `apps/ai-service/.env.example` menjadi `apps/ai-service/.env`, lalu isi `TELEGRAM_BOT_TOKEN=` dengan token dari BotFather. File `.env` diabaikan git (`.gitignore` root), jadi token tidak ikut ter-commit. Jangan menaruh token di file lain atau di chat.
3. Buka bot di Telegram, tekan **Start**, lalu kirim beberapa pesan uji.

### Menjalankan

Hanya pustaka standar Python 3.9+.

```sh
python3 apps/ai-service/eksperimen/ai-01-kanal/telegram_probe.py getme      # cek token
python3 apps/ai-service/eksperimen/ai-01-kanal/telegram_probe.py updates    # baca pesan masuk (polling)
python3 apps/ai-service/eksperimen/ai-01-kanal/telegram_probe.py reply <chat_id> "teks uji"
```

`updates` mencetak `message_id`, `chat_id`, `from_id`, dan isi pesan, plus satu contoh payload mentah dengan nama pengirim disamarkan.

### Hasil

| Uji | Status | Catatan |
|---|---|---|
| Token valid (`getme`) | berhasil, 5 Des 2026 | Bot uji aktif. |
| Pesan dari HP terbaca (`updates`, polling) | berhasil, 5 Des 2026 | 3 pesan terbaca utuh: `/start`, `ambil 5 bal basreng toko B`, `stok kerupuk brp`. Tiap update membawa `update_id`, `message_id`, `from.id`, `chat.id`, `date` (Unix), dan `text`. |
| Balasan terkirim ke HP (`reply`) | berhasil, 5 Des 2026 | Balasan uji diterima di HP. |
| Bot jalan terus dan membalas otomatis (`listen`, long polling) | berhasil, 5 Des 2026 | Hanya membalas id di `TELEGRAM_ALLOWED_IDS`; pengirim lain dicatat `[ditolak]` dan tidak dibalas. |
| Pesan masuk lewat webhook HTTPS | tidak dipakai untuk Telegram | Long polling cukup untuk Telegram dan tidak butuh URL publik. Kriteria AI-01 menyebut "webhook percobaan"; perlu dikonfirmasi ke ketua tim bahwa polling diterima untuk jalur Telegram. WhatsApp/Kapso tetap wajib webhook. |

### Catatan untuk FS-08 (Express)

- **Whitelist** di Telegram memakai `from.id` / `chat.id` (angka), bukan nomor HP.
- **Verifikasi webhook**: pasang `secret_token` saat `setWebhook`; Telegram mengirimnya di header `X-Telegram-Bot-Api-Secret-Token`. Express menolak permintaan tanpa header yang cocok.
- **`/start`** dikirim otomatis saat pemilik pertama kali membuka bot. Express sebaiknya membalasnya dengan sapaan dan panduan singkat, tidak meneruskannya ke ai-service.
- **Tanggal pesan** (`date`) berupa Unix timestamp UTC; ubah ke zona `Asia/Jakarta` untuk `business_date`.
- **Pesan ulang**: Telegram bisa mengirim ulang update yang sama bila webhook tidak membalas 200. Pakai `update_id` atau `chat.id` + `message_id` sebagai kunci anti-duplikat (padanan `message_id` di kontrak §12).

## Kapso (jalur utama WhatsApp)

Belum diuji. Hasil dan kendala ditulis di sini setelah akun instant setup dan nomor uji tersedia.
