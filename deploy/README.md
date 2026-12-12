# Staging satu paket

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
- Satu token bot hanya bisa punya satu penerima: webhook ini, atau `scripts/telegram-dev-poll.mjs` di laptop.

WhatsApp (Kapso) memakai mekanisme yang sama di `/api/v1/webhooks/whatsapp`.

## Log

Setiap pesan bot menulis satu baris JSON `{"event":"bot_message", outcome, intent, model, ms}`
tanpa isi pesan dan tanpa nomor/chat_id:

```bash
docker compose -f deploy/compose.yml --env-file deploy/.env logs -f api | grep bot_message
```

`outcome: "ai_unavailable"` berarti model utama dan cadangan sama-sama gagal; itu yang perlu dipantau.
