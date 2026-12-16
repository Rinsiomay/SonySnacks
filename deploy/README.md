# Staging satu paket

Paket ini untuk staging. Hosting produksi (keputusan ketua tim 15 Desember 2026, tugas deploy H-05): frontend di Vercel, backend/bot/ai-service/WAHA dan job peramalan harian di Google Cloud, database tetap Supabase. Kapso resmi dinyatakan tidak dapat dipakai, WAHA jalur produksi WhatsApp, Telegram fallback terakhir.

Satu mesin menjalankan semuanya dengan Docker Compose:

| Service | Isi | Port ke luar |
|---|---|---|
| `db` | PostgreSQL 17 (volume `db-data`) | tidak |
| `api` | `apps/api`, termasuk bot WhatsApp/Telegram dan penerjemah LLM (`src/bot/nlu`) | tidak |
| `ai-service` | `apps/ai-service` (FastAPI): model peramalan DS di `POST /internal/forecast` | tidak (hanya jaringan internal) |
| `forecast-job` | image api, `scripts/forecast-job.mjs --daily`: perkiraan omzet harian ke `revenue_forecasts` | tidak |
| `web` | `apps/web` (Next.js) | tidak |
| `caddy` | HTTPS otomatis; `/api/*` ke api, sisanya ke web | 80, 443 |

Bot menerjemahkan pesan di dalam api (`BOT_ENGINE=local`). ai-service melayani model AI Python (peramalan) untuk api dan job.

## Menjalankan

```bash
cp deploy/.env.example deploy/.env      # isi nilainya; deploy/.env tidak di-commit
docker compose -f deploy/compose.yml --env-file deploy/.env up -d --build
docker compose -f deploy/compose.yml --env-file deploy/.env exec api npx prisma db seed   # sekali, data dummy
```

Migrasi database diterapkan otomatis setiap api start.

Untuk mencoba di laptop: `DOMAIN=localhost`, `HTTP_PORT=8080`, `HTTPS_PORT=8443`, lalu buka http://localhost:8080.

## Menyambungkan Telegram (webhook)

Butuh domain sungguhan yang mengarah ke mesin ini (Caddy mengambil sertifikat HTTPS sendiri).

```bash
curl -s "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" \
  -d "url=https://$DOMAIN/api/v1/webhooks/telegram" \
  -d "secret_token=$TELEGRAM_WEBHOOK_SECRET" \
  -d 'allowed_updates=["message"]'
```

- `TELEGRAM_OWNER_CHATS`: `chat_id:username` dipisah koma. Chat lain diabaikan tanpa balasan.
  `username` menunjuk akun admin yang tercatat sebagai pencatat transaksi dari bot.
- Satu token bot hanya bisa punya satu penerima: webhook ini, service `telegram-poller`, atau
  `scripts/telegram-dev-poll.mjs` di laptop.

### Staging tanpa domain

Tanpa domain, Telegram tidak bisa memanggil webhook. Service `telegram-poller` (profil `polling`) mengambil
update lewat `getUpdates` dan meneruskannya ke webhook api di jaringan internal, jadi kode yang diuji sama:

```bash
docker compose -f deploy/compose.yml --env-file deploy/.env --profile polling up -d
```

Port tidak perlu dibuka ke internet: bot, api, ai-service, dan job perkiraan hanya butuh koneksi keluar.
Staging AWS (EC2 `sonysnacks-ai-staging`, Sydney) berjalan dengan cara ini. Kodenya ada di
`/opt/sonysnacks/stack`, rahasianya di SSM Parameter Store `/sonysnacks/staging/*`, dan aksesnya hanya lewat SSM.

WhatsApp produksi memakai WAHA di `/api/v1/webhooks/waha` (format di kontrak §12). Rute lama `/api/v1/webhooks/whatsapp` adalah adaptor Kapso yang tidak dipakai di produksi sejak Kapso resmi dinyatakan tidak dapat dipakai pada 15 Desember 2026.

## Log

Setiap pesan bot menulis satu baris JSON `{"event":"bot_message", outcome, intent, model, ms}`
tanpa isi pesan dan tanpa nomor/chat_id:

```bash
docker compose -f deploy/compose.yml --env-file deploy/.env logs -f api | grep bot_message
```

`outcome: "ai_unavailable"` berarti model utama dan cadangan sama-sama gagal; itu yang perlu dipantau.
## Produksi GCP (H-05)

Satu VM Google Compute Engine menjalankan api (termasuk bot), ai-service, WAHA, job peramalan harian, dan Caddy melalui `compose.gcp.yml`. Database tetap Supabase dan web tetap Vercel. Job peramalan harian buatan Faried disahkan ketua tim 16 Desember 2026 sebagai jalur pembaruan perkiraan produksi ke `revenue_forecasts`, menggantikan serah berkas mingguan Data Science dan impor Ridho; tim DS dikabari, bukan lagi penentu persetujuan. Ambang dan aturan pemilihan perkiraan Q-05 yang lain tetap.

| Berkas | Isi |
|---|---|
| `compose.gcp.yml` | Stack produksi. Hanya Caddy membuka port 80/443; WAHA hanya di `127.0.0.1` VM; api tidak menjalankan migrasi saat start. |
| `Caddyfile.gcp` | HTTPS otomatis untuk `SITE_ADDRESS` (DuckDNS atau sslip.io/nip.io), hanya `/healthz`, `/readyz`, `/api/*`. |
| `gcp.env.example` | Template variabel. Salin ke `/etc/sonysnacks/prod.env` di VM (di luar repo). |
| `RUNBOOK-GCP.md` | Langkah demi langkah dari nol sampai terverifikasi. |

Folder `deploy/` disentuh di branch H-05 dengan izin baris H-05 di PRD; catat di PR.
