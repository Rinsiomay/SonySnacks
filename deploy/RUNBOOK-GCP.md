# Runbook deploy H-05 ke Google Cloud

Untuk Ridho, dijalankan sendiri dengan login Google Cloud sendiri. Hasil: backend (api + bot), ai-service, dan WAHA hidup di satu VM Compute Engine; database tetap Supabase; web tetap Vercel.

Penanda: **[BIAYA]** langkah yang menimbulkan biaya, **[KEAMANAN]** langkah yang menyentuh rahasia atau akses.
Shell: perintah `gcloud` dari laptop Windows ditulis untuk **PowerShell**; perintah di VM ditulis untuk **bash**.

> Perintah di sini **belum dijalankan** saat runbook ditulis (tanpa akun cloud). Flag `gcloud` dicocokkan dengan halaman referensi resmi (`gcloud compute instances create`, `firewall-rules create`, `billing budgets create`). Bila ada flag yang ditolak, jalankan `gcloud <perintah> --help`. Harga dan ketersediaan mesin cek sendiri di konsol.

Ganti nilai berikut sesuai milikmu (dipakai di seluruh dokumen):

| Nama | Contoh | Arti |
|---|---|---|
| `PROJECT_ID` | `sonysnacks-prod` | ID project Google Cloud (unik global) |
| `ZONE` | `asia-southeast2-a` | Jakarta, paling dekat ke Supabase Singapura |
| `VM` | `sonysnacks-vm` | nama VM |
| `IP` | `34.128.x.x` | IP statis yang dicadangkan |
| `SITE_ADDRESS` | `sonysnacks.duckdns.org` | alamat HTTPS backend |

## 0. Prasyarat

- Akun Google dengan kartu pembayaran untuk billing (akun baru biasanya dapat kredit percobaan 300 USD; cek syarat terkini di konsol).
- Satu nomor WhatsApp **UJI** (bukan nomor pemilik sebenarnya). WhatsApp bisa memblokir nomor yang dipakai untuk otomasi tidak resmi.
- Akun DuckDNS (login lewat akun Google/GitHub) di https://www.duckdns.org.
- Akses proyek Vercel, akses Supabase (connection string user `api_app` dari dashboard Connect), kunci Gemini.
- Repo `SonySnacks` terbaru di laptop.

## 1. Uji gerbang WAHA di laptop sebelum deploy (tanpa HTTPS)

WAHA di laptop memanggil api di laptop lewat `host.docker.internal`. Pakai nomor UJI.

1. `apps/api/.env` (di PowerShell, folder `apps/api`; isi lain tetap): `PORT=3001`, `WAHA_WEBHOOK_HMAC_KEY=kunci-hmac-lokal`, `WAHA_BASE_URL=http://localhost:3000`, `WAHA_API_KEY=kunci-waha-lokal`, `WAHA_SESSION=default`, `WHATSAPP_OWNER_NUMBERS=<nomor-uji-tanpa-plus>:admin`. Lalu `npm run dev`.
2. Jalankan WAHA (PowerShell, backtick di akhir baris menyambung perintah):

   ```powershell
   docker run -d --name waha-lokal -p 3000:3000 `
     -e WAHA_API_KEY=kunci-waha-lokal `
     -e WHATSAPP_START_SESSION=default `
     -e WHATSAPP_HOOK_URL=http://host.docker.internal:3001/api/v1/webhooks/waha `
     -e WHATSAPP_HOOK_EVENTS=message,poll.vote `
     -e WHATSAPP_HOOK_HMAC_KEY=kunci-hmac-lokal `
     devlikeapro/waha
   ```

   Catat engine yang jalan di laptopmu (`docker logs waha-lokal`, cari baris engine). Di VM dipakai GOWS (engine tanpa browser lewat WebSocket, image `devlikeapro/waha:gows`, dipilih lewat `WHATSAPP_DEFAULT_ENGINE`; sumber: https://waha.devlike.pro/docs/how-to/engines/); bila di laptop engine lain yang berhasil, pakai yang berhasil (`WAHA_IMAGE` dan `WAHA_ENGINE` di env produksi).
3. Buka http://localhost:3000, pindai QR dengan nomor UJI, lalu kirim `stok basreng` dari nomor yang ada di `WHATSAPP_OWNER_NUMBERS`. Bot harus membalas. Detail uji tanpa WAHA (curl bertanda tangan) ada di `apps/api/README.md` bagian "Mencoba WAHA di lokal".
4. **Keluarkan sesi laptop sebelum memindai di VM** (satu nomor, satu tempat). Dasbor: tombol Logout; atau
   ```powershell
   curl.exe -X POST http://localhost:3000/api/sessions/logout -H "X-Api-Key: kunci-waha-lokal" -H "Content-Type: application/json" -d '{\"name\":\"default\"}'
   docker rm -f waha-lokal
   ```
   Bila logout gagal, hapus perangkat tertaut di WhatsApp ponsel: Setelan > Perangkat tertaut.

## 2. Pasang gcloud dan login (PowerShell)

Pasang Google Cloud CLI dari https://cloud.google.com/sdk/docs/install (installer Windows), buka PowerShell baru:

```powershell
gcloud auth login
gcloud --version
```

## 3. Project dan budget alert **[BIAYA]**

```powershell
gcloud projects create PROJECT_ID --name="SonySnacks"
gcloud config set project PROJECT_ID
gcloud billing accounts list
gcloud billing projects link PROJECT_ID --billing-account=BILLING_ACCOUNT_ID
```

Budget alert (peringatan email; **tidak menghentikan** pemakaian). Contoh 30 USD per bulan, alert di 50%, 90%, 100%:

```powershell
gcloud billing budgets create --billing-account=BILLING_ACCOUNT_ID --display-name="sonysnacks-bulanan" --budget-amount=30USD --calendar-period=month --threshold-rule=percent=0.5 --threshold-rule=percent=0.9 --threshold-rule=percent=1.0
```

Mata uang jumlah harus sesuai mata uang billing account; bila ditolak, tulis tanpa `USD` (`--budget-amount=30`) atau pakai mata uang akunmu. Cek biaya berkala di konsol Billing.

## 4. Aktifkan API

```powershell
gcloud services enable compute.googleapis.com
gcloud services enable iap.googleapis.com
```

`iap.googleapis.com` dipakai langkah 7 (`--tunnel-through-iap`). **Perlu dicek di konsol** (APIs & Services) bahwa Compute Engine dan Cloud IAP berstatus aktif.
(Secret Manager tidak dipakai; rahasia disimpan di berkas di VM, lihat langkah 11.)

## 5. Cadangkan IP statis **[BIAYA]**

IP statis yang tidak terpasang ke VM ditagih; jangan dibiarkan menganggur.

```powershell
gcloud compute addresses create sonysnacks-ip --region=asia-southeast2
gcloud compute addresses describe sonysnacks-ip --region=asia-southeast2 --format="value(address)"
```

Catat hasilnya sebagai `IP`.

## 6. Firewall **[KEAMANAN]**

Hanya web 80/443 untuk umum. SSH hanya lewat IAP Google. Tidak ada port WAHA (3000/3001) atau ai-service (8001) yang dibuka.

```powershell
gcloud compute firewall-rules create sonysnacks-web --network=default --direction=INGRESS --allow=tcp:80,tcp:443 --source-ranges=0.0.0.0/0 --target-tags=sonysnacks
gcloud compute firewall-rules create sonysnacks-ssh-iap --network=default --direction=INGRESS --allow=tcp:22 --source-ranges=35.235.240.0/20 --target-tags=sonysnacks
```

Jaringan `default` bawaan punya aturan `default-allow-ssh` yang membuka port 22 ke semua. Matikan setelah SSH lewat IAP berhasil (langkah 7):
`gcloud compute firewall-rules delete default-allow-ssh` (hanya bila kamu tidak memakai VM lain di project ini).

## 7. Buat VM **[BIAYA]**

`e2-medium` (2 vCPU, 4 GB RAM). Alasan: panduan resmi WAHA menyarankan minimal 2 CPU dan 4 GB RAM walau satu sesi, dan satu sesi memakai sekitar 200 MB (NOWEB/GOWS) atau 400 MB (WEBJS) (sumber: https://waha.devlike.pro/docs/overview/faq/, bagian "How much CPU and Memory does WAHA need?"), dan sisanya untuk api, ai-service (Python dengan model peramalan), Caddy, dan Docker. `e2-small` (2 GB) **tidak cukup** menurut panduan itu. Cek harga dan ketersediaan di konsol sebelum membuat. Disk 30 GB `pd-balanced`.

```powershell
gcloud compute instances create sonysnacks-vm --zone=asia-southeast2-a --machine-type=e2-medium --image-family=debian-12 --image-project=debian-cloud --boot-disk-size=30GB --boot-disk-type=pd-balanced --tags=sonysnacks --address=sonysnacks-ip
```

Masuk dengan SSH lewat IAP (butuh API IAP aktif; bila diminta, aktifkan atau pakai tombol SSH di konsol):

```powershell
gcloud compute ssh sonysnacks-vm --zone=asia-southeast2-a --tunnel-through-iap
```

Menghentikan VM (`stop`) menghentikan tagihan CPU tetapi disk dan IP statis tetap ditagih; menghapus VM menghentikan semuanya (lihat langkah 18).

## 8. Alamat HTTPS tanpa domain milik sendiri

Hostname masuk ke `SITE_ADDRESS` di env, tidak ditulis di berkas. Caddy mengambil sertifikat Let's Encrypt sendiri lewat port 80/443, jadi DNS harus sudah mengarah ke `IP` **sebelum** `docker compose up`.

**Utama: DuckDNS (gratis).**
1. Di https://www.duckdns.org buat subdomain, misalnya `sonysnacks` (jadi `sonysnacks.duckdns.org`). Isi kolom IP dengan `IP` dari langkah 5, tekan update.
2. Token DuckDNS di halaman itu adalah **rahasia [KEAMANAN]**: jangan masuk repo atau chat. Mengubah IP lewat URL: `https://www.duckdns.org/update?domains=sonysnacks&token=TOKEN&ip=IP`.
3. Cek dari laptop: `nslookup sonysnacks.duckdns.org` harus menjawab `IP`.
4. `SITE_ADDRESS=sonysnacks.duckdns.org`.

**Cadangan: sslip.io atau nip.io (tanpa pendaftaran).** Nama berisi IP, tanpa DNS yang perlu diatur. Untuk IP `34.128.1.2`: `SITE_ADDRESS=34-128-1-2.sslip.io` (nip.io: `34.128.1.2.nip.io`).

**Batas laju Let's Encrypt** (https://letsencrypt.org/docs/rate-limits/, dibaca saat runbook ditulis; cek lagi angka terbarunya):
- 50 sertifikat per *registered domain* per 7 hari, global untuk semua akun.
- 5 sertifikat per set nama yang persis sama per 7 hari (penyebab umum: menghapus data klien ACME dan mengulang deploy).
- 5 kegagalan validasi per nama per akun per jam.
- Registered domain ditentukan dari Public Suffix List. Dicek pada daftar saat runbook ditulis: `duckdns.org` **ada** di daftar, jadi tiap subdomain DuckDNS dihitung registered domain sendiri dan batas 50 tidak dibagi dengan pengguna lain. `sslip.io` dan `nip.io` **tidak** ada di daftar, jadi seluruh pengguna layanan itu berbagi satu batas 50 sertifikat per 7 hari; bisa habis oleh orang lain. Karena itu DuckDNS utama, sslip.io/nip.io cadangan. Bila satu kena batas, pindah ke yang lain atau tunggu.
- Volume `caddy-data` menyimpan sertifikat; jangan dihapus (`docker compose down -v`), karena penerbitan ulang menghabiskan batas.
- Uji dulu dengan CA staging: set `ACME_CA=https://acme-staging-v02.api.letsencrypt.org/directory` di env, jalankan, pastikan terbit (sertifikat staging tidak dipercaya browser), lalu kosongkan `ACME_CA`, hapus data lama (`docker volume rm sonysnacks-gcp_caddy-data` setelah `down`), dan jalankan lagi.

## 9. Pasang Docker di VM (bash, di dalam SSH)

Mengikuti https://docs.docker.com/engine/install/debian/ (cek halaman itu bila langkah berubah):

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl git
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/debian $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo docker run --rm hello-world
```

## 10. Ambil kode ke VM (bash)

Tanpa rahasia di git. H-05 sudah di-merge (PR #57), jadi deploy selalu dari `main`:

```bash
sudo git clone https://github.com/Rinsiomay/SonySnacks.git /opt/sonysnacks
cd /opt/sonysnacks
sudo git checkout main && sudo git pull --ff-only
```

Bila repo privat, gunakan token akses baca saja (rahasia, **[KEAMANAN]**) atau salin kode dengan `gcloud compute scp --recurse`.

## 11. Rahasia **[KEAMANAN]** (bash)

Berkas env di luar repo, hanya root yang bisa membaca:

```bash
sudo install -d -m 700 /etc/sonysnacks
sudo cp /opt/sonysnacks/deploy/gcp.env.example /etc/sonysnacks/prod.env
sudo chmod 600 /etc/sonysnacks/prod.env
sudo nano /etc/sonysnacks/prod.env
```

Buat kunci acak (jalankan tiap kali satu kunci, salin hasilnya):

```bash
openssl rand -hex 32     # untuk AI_SERVICE_INTERNAL_KEY, WAHA_API_KEY, WAHA_WEBHOOK_HMAC_KEY (tiga nilai berbeda)
```

Hash WAHA (hasil masuk `WAHA_API_KEY_SHA512`; `WAHA_API_KEY` tetap kunci polos):

```bash
printf %s 'ISI_WAHA_API_KEY' | sha512sum | cut -d' ' -f1
```

Isi: `SITE_ADDRESS`; `DATABASE_URL` Supabase **Session pooler** dengan user `api_app` (bukan `postgres`/superuser; ambil dari dashboard Supabase Connect); `ALLOWED_ORIGINS` berisi `https://sony-snacks.vercel.app` (tambahkan `https://<SITE_ADDRESS>` dengan koma bila perlu; hanya URL Vercel yang wajib); `WHATSAPP_OWNER_NUMBERS=<nomor-uji-tanpa-plus>:admin`; `GEMINI_API_KEY`; `WAHA_DASHBOARD_USERNAME` dan `WAHA_DASHBOARD_PASSWORD`; `OPERATIONAL_START_DATE` bila sudah go-live. Biarkan `API_DOCS=admin`. `TRUST_PROXY=1` sudah diset di compose (Caddy satu hop), jadi pembatas login memakai IP klien dari `X-Forwarded-For`. Opsi lanjutan (belum perlu): Google Secret Manager.

## 12. Migrasi database **[KEAMANAN]**

Compose produksi tidak menjalankan migrasi saat start. Satu-satunya jalur: dari laptop Ridho, dari `main` yang sudah di-merge, mengikuti `apps/api/README.md` bagian "Database bersama":

```powershell
cd apps/api
$env:DATABASE_URL = "<connection string dari dashboard Supabase untuk user migrasi, bukan api_app>"
npx prisma migrate status
npm run db:deploy
Remove-Item Env:DATABASE_URL
```

Jangan menjalankan `npm test`, `db:seed`, `db:reset`, atau `migrate dev` ke Supabase. Bila `migrate status` menunjukkan tidak ada migrasi baru, lewati `db:deploy`.

## 13. Jalankan stack (bash, di VM)
Sebelum `up`, pastikan tidak ada placeholder tersisa (compose hanya menolak nilai kosong, bukan `GANTI_`). Perintah ini harus tidak mencetak apa pun:
```bash
sudo grep -n '^[^#]*GANTI_' /etc/sonysnacks/prod.env
```
```bash
cd /opt/sonysnacks
sudo docker compose -f deploy/compose.gcp.yml --env-file /etc/sonysnacks/prod.env up -d --build
sudo docker compose -f deploy/compose.gcp.yml --env-file /etc/sonysnacks/prod.env ps
sudo docker compose -f deploy/compose.gcp.yml --env-file /etc/sonysnacks/prod.env logs --tail=50 api caddy
```

Build pertama beberapa menit (**[BIAYA]** kecil: trafik keluar). Harapan: `api` dan `ai-service` healthy, `forecast-job` running, `caddy` mencatat sertifikat diperoleh. Bila `api` berulang restart, cek `DATABASE_URL` dan `logs api`.

Perkiraan omzet diperbarui otomatis oleh service `forecast-job` (Q-05, disahkan 16 Des 2026): jalan sekali saat start, lalu setiap hari pukul `FORECAST_JOB_HOUR` WIB (bawaan 02). Cek hasil putaran terakhir:
```bash
sudo docker compose -f deploy/compose.gcp.yml --env-file /etc/sonysnacks/prod.env logs --tail=5 forecast-job
```
Harapan: baris `"event":"forecast_refresh","outcome":"ok"`. Status `insufficient_data` berarti data teramati kurang dari 14 hari dalam 28 hari terakhir (Q-05); pastikan `OPERATIONAL_START_DATE` sudah diisi tanggal go-live. Impor berkas manual tetap tersedia sebagai cadangan, lihat [petunjuk impor API](../apps/api/README.md#perkiraan-ke-revenue_forecasts).

## 14. Pindai QR di VM dengan nomor UJI

Dasbor WAHA tidak punya port terbuka. Untuk memindai, pasang override sementara yang membukanya hanya di loopback VM (bash, di VM):
```bash
sudo docker compose -f deploy/compose.gcp.yml -f deploy/compose.gcp.qr.yml --env-file /etc/sonysnacks/prod.env up -d waha
```
Lalu buka terowongan SSH dari laptop (PowerShell, biarkan jendela terbuka):

```powershell
gcloud compute ssh sonysnacks-vm --zone=asia-southeast2-a --tunnel-through-iap -- -L 3001:127.0.0.1:3001
```

1. Pastikan sesi laptop sudah logout (langkah 1.4).
2. Buka http://localhost:3001, masuk dengan `WAHA_DASHBOARD_USERNAME/PASSWORD`. Sesi `default` dimulai otomatis (`WHATSAPP_START_SESSION`); bila tidak, Start.
3. Pindai QR dengan nomor UJI (WhatsApp > Perangkat tertaut). Tunggu status `WORKING`. Log menyembunyikan QR (`WAHA_PRINT_QR=False`).
4. Cek (PowerShell, saat terowongan terbuka): `curl.exe http://localhost:3001/api/sessions -H "X-Api-Key: <WAHA_API_KEY polos>"`.
5. **Webhook:** sudah diatur lewat env WAHA (`WHATSAPP_HOOK_URL=http://api:3000/api/v1/webhooks/waha`, event `message`, HMAC dari `WAHA_WEBHOOK_HMAC_KEY`), tidak perlu langkah tambahan. Bila terbukti tidak terkirim, cadangan: atur per sesi lewat `POST /api/sessions` dengan `config.webhooks[{url, events:["message"], hmac:{key}}]` (dokumen WAHA "Events/Config").
6. Setelah status `WORKING`, tutup port lagi (bash, di VM): `sudo docker compose -f deploy/compose.gcp.yml --env-file /etc/sonysnacks/prod.env up -d waha` (tanpa berkas override).
7. Uji ketahanan: `sudo docker compose -f deploy/compose.gcp.yml --env-file /etc/sonysnacks/prod.env restart waha`; sesi harus kembali `WORKING` tanpa QR baru (volume `waha-sessions`).

## 15. Sambungkan Vercel **[KEAMANAN]**

1. Di proyek Vercel (Settings > Environment Variables, Production) isi `SONY_SNACK_API_ORIGIN=https://<SITE_ADDRESS>`. Nilai ini dibaca saat **build**, jadi **Redeploy** setelahnya.
2. Pastikan `ALLOWED_ORIGINS` di `/etc/sonysnacks/prod.env` memuat `https://sony-snacks.vercel.app` persis. Bila diubah: `sudo docker compose ... up -d api`.
3. Kirim alamat `https://<SITE_ADDRESS>` ke Rindra.

## 16. Daftar verifikasi (sesuai empat syarat selesai H-05)

**(1) Alamat HTTPS backend hidup**
```bash
curl -i https://SITE_ADDRESS/healthz     # 200 {"status":"ok"}
curl -i https://SITE_ADDRESS/readyz      # 200 bila Supabase terjangkau; 503 bila tidak
```
Sertifikat valid di browser (gembok) dan `curl` tanpa `-k` berhasil. Bila memakai staging CA, ini belum berlaku.
API menyimpan hasil probe database selama lima detik dan memakai satu probe untuk permintaan `/readyz` yang datang bersamaan.

**(2) Web Vercel tersambung ke backend**
Buka URL Vercel, login, dasbor terbuka. DevTools > Network: panggilan `/api/v1/...` berstatus 200 dan cookie `sonysnacks_session` bertanda `Secure; HttpOnly`. Kalau login `403`, `ALLOWED_ORIGINS` belum memuat URL Vercel. Kalau login 200 tetapi sesi tidak menempel, laporkan (belum terverifikasi: rewrite Vercel meneruskan `Set-Cookie`).

**(3) Bot WAHA menjawab nomor whitelist**
Dari nomor di `WHATSAPP_OWNER_NUMBERS` kirim `stok basreng` ke nomor UJI di VM: harus ada balasan. Kirim penjualan lalu `YA`; cek di web bahwa transaksi tercatat satu kali. Dari nomor lain (tidak di whitelist) harus **tidak ada** balasan. Pantau: `sudo docker compose ... logs -f api | grep bot_message`.

**(4) Dokumentasi API tidak terbuka publik**
```bash
curl -i https://SITE_ADDRESS/api/v1/docs/            # 401
curl -i https://SITE_ADDRESS/api/v1/openapi.json     # 401
curl -m 5 http://IP:3000/ ; curl -m 5 http://IP:3001/ ; curl -m 5 http://IP:8001/   # semua timeout/ditolak
```
Setelah login admin di web, dokumentasi terbuka hanya untuk sesi itu.

## 17. Pantau dan log

```bash
sudo docker compose -f deploy/compose.gcp.yml --env-file /etc/sonysnacks/prod.env logs -f api
sudo docker compose -f deploy/compose.gcp.yml --env-file /etc/sonysnacks/prod.env logs -f waha
```

Baris `bot_message` tidak memuat isi pesan atau nomor. Log container hanya stdout (json-file) di disk VM, berotasi 10 MB x 5 berkas per service, dan **hilang** saat `docker compose down` atau container dibuat ulang (termasuk log WAHA). Tidak ada volume log. Ekspor dulu sebelum `down` atau recreate:
```bash
sudo docker compose -f deploy/compose.gcp.yml --env-file /etc/sonysnacks/prod.env logs --no-color --timestamps > `/log-$(date +%F-%H%M).txt
```
 `outcome: "ai_unavailable"` berarti Gemini utama dan cadangan gagal.

## 18. Rollback dan berhenti **[BIAYA]**

- Hentikan stack, data tetap (volume sesi WAHA dan sertifikat tetap): `sudo docker compose -f deploy/compose.gcp.yml --env-file /etc/sonysnacks/prod.env down`. Jangan pakai `-v`.
- Hentikan VM (CPU berhenti ditagih; disk dan IP statis tetap): `gcloud compute instances stop sonysnacks-vm --zone=asia-southeast2-a`. Nyalakan lagi dengan `start`.
- Hapus semua, urutan: VM, IP statis, firewall, budget.
  ```powershell
  gcloud compute instances delete sonysnacks-vm --zone=asia-southeast2-a
  gcloud compute addresses delete sonysnacks-ip --region=asia-southeast2
  gcloud compute firewall-rules delete sonysnacks-web sonysnacks-ssh-iap
  gcloud billing budgets list --billing-account=BILLING_ACCOUNT_ID
  gcloud billing budgets delete BUDGET_ID --billing-account=BILLING_ACCOUNT_ID
  ```
- Kembalikan Vercel: ubah `SONY_SNACK_API_ORIGIN` ke nilai sebelumnya, Redeploy.
- WhatsApp gagal total: jalur Telegram (fallback terakhir) ada di `deploy/README.md`. Keluarkan sesi WAHA di dasbor (Logout) bila mau berhenti memakai nomor UJI.
- Pengingat: pakai nomor UJI saja. WAHA bukan klien resmi WhatsApp dan nomor bisa diblokir.

## 19. Pembaruan

```bash
cd /opt/sonysnacks && sudo git pull
sudo docker compose -f deploy/compose.gcp.yml --env-file /etc/sonysnacks/prod.env up -d --build
```

Bila rilis membawa migrasi baru, jalankan langkah 12 dulu dari laptop. Setelah WAHA berjalan baik, pin `WAHA_IMAGE` ke tag versi tetap yang terlihat di Docker Hub (jangan menebak nomor versi).
## 20. Sumber dokumentasi WAHA dan pertanyaan terbuka
Sumber resmi yang dipakai (dibuka saat penyusunan, bisa berubah di versi WAHA berikutnya):
- Edisi: WAHA gratis penuh tanpa lisensi sejak versi 2026.6.1, semua fitur ada di WAHA Core, tidak ada image "Plus" terpisah. https://waha.devlike.pro/docs/overview/faq/ ("Is WAHA free?").
- Engine dan image: GOWS, NOWEB, WEBJS, WPP; image `devlikeapro/waha:gows` tanpa browser; engine dipilih lewat `WHATSAPP_DEFAULT_ENGINE`. https://waha.devlike.pro/docs/how-to/engines/
- Memori dan CPU: https://waha.devlike.pro/docs/overview/faq/ (2 CPU / 4 GB disarankan; satu sesi sekitar 200 MB untuk NOWEB dan GOWS, 400 MB untuk WEBJS).
- `WAHA_API_KEY=sha512:{HASH}` (hash SHA-512 heksadesimal dari kunci, kunci polos dikirim di header `X-Api-Key`), `WAHA_DASHBOARD_*`, `WHATSAPP_SWAGGER_*`: https://waha.devlike.pro/docs/how-to/security/
- Webhook global `WHATSAPP_HOOK_URL`, `WHATSAPP_HOOK_EVENTS`, `WHATSAPP_HOOK_HMAC_KEY`, `WHATSAPP_HOOK_RETRIES_*`, header `X-Webhook-Hmac` dan `X-Webhook-Hmac-Algorithm: sha512`; konfigurasi per sesi lewat `config.webhooks`: https://waha.devlike.pro/docs/how-to/events/

**Buka tautan dokumentasi WAHA di atas sekali sebelum deploy**: klaim edisi, engine, variabel lingkungan, dan format webhook di runbook ini belum dicocokkan ulang dengan versi WAHA yang akan ter-pull.
Belum terverifikasi (butuh dicoba di VM): lokasi data sesi `/app/.sessions` pada image GOWS dan perilaku `WHATSAPP_RESTART_ALL_SESSIONS`. Cek setelah restart pertama: sesi harus kembali WORKING tanpa QR.

Pertanyaan terbuka untuk ketua tim (Rindra):
1. Kontrak mengasumsikan satu origin (kuki sesi lewat rewrite Vercel). Bila rewrite Vercel ternyata tidak meneruskan `Set-Cookie` dari backend, apakah kontrak bagian sesi/kuki boleh diubah ke mode lintas origin (`SESSION_COOKIE_SAMESITE=none` dengan CORS di `ALLOWED_ORIGINS`)? Kode sudah mendukung keduanya lewat env; bawaan tetap sesuai kontrak (`Lax`, CORS mati).
2. WAHA tanpa port terbuka secara bawaan. Port loopback `127.0.0.1` hanya dipasang sementara lewat `deploy/compose.gcp.qr.yml` saat memindai QR (lalu dicabut). Tidak ada pertanyaan terbuka untuk tim.

Pertanyaan untuk Ridho: engine WAHA yang berhasil di laptopmu belum dicatat. Bila bukan GOWS, ubah `WAHA_IMAGE` dan `WAHA_ENGINE` di env produksi.
