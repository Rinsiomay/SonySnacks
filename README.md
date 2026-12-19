# SonySnacks

Repo capstone tim A26-CS134 (program Asah 2026).

Sony Snack adalah distributor makanan ringan. Selama ini stok dicatat di buku tulis dan laba bersih dihitung manual pakai kalkulator tiap akhir bulan. Kami membuat aplikasi web supaya pencatatan itu pindah ke sistem: stok tercatat setiap ada barang masuk dan keluar, margin tiap produk terhitung dari harga beli dan harga jualnya, dan pemilik bisa mencatat penjualan cukup lewat chat WhatsApp.

## Yang dibangun

- **Katalog publik** untuk pelanggan: daftar produk berupa foto, nama, dan deskripsi. Harga dan stok tidak ditampilkan karena privat, sesuai permintaan Sony.
- **Dasbor pemilik**: kelola produk dan stok, lihat catatan penjualan.
- **Dasbor analitik penjualan**: omzet, laba, dan produk terlaris, plus prediksi sederhana dari data historis.
- **Chatbot WhatsApp khusus pemilik**: pemilik mencatat stok dan penjualan dengan bahasa sehari hari, sistem menerjemahkannya jadi data terstruktur. Chatbot ini untuk pencatatan pribadi pemilik, bukan untuk pelanggan memesan.

## Arsitektur

Tiga bagian, jalan terpisah, ngomong lewat API:

- `apps/web`, frontend Next.js. Isinya katalog publik, dasbor katalog pemilik, dan dasbor analitik.
- `apps/api`, backend Node.js + Express. Ini gerbang satu satunya: menerima webhook WhatsApp, memeriksa nomor pengirim adalah nomor pemilik, dan satu satunya bagian yang menulis ke database PostgreSQL (lewat Prisma, validasi Joi).
- `apps/ai-service`, layanan AI Python + FastAPI. Isinya intent classifier dan LLM yang menerjemahkan pesan pemilik jadi data terstruktur. Layanan ini hanya membaca database, tidak pernah menulis atau menghapus data.
- `data-science`, wilayah Data Science. Isinya dataset bersih dan kamus data, notebook eksperimen peramalan, dan hasil evaluasi. Data mentah dari Sony tidak masuk repo ini.

Alurnya: pesan WhatsApp masuk ke api, api memeriksa pengirimnya, lalu meneruskan isi pesan ke ai-service untuk diterjemahkan. Hasil terjemahan dikonfirmasi balik ke pemilik, dan hanya api yang menyimpan hasilnya ke database. Web meminta data ke api, api yang mengambilnya dari database. Web dan ai-service tidak menyentuh database secara langsung untuk menulis.

## Isi repo

- `docs/kontrak-antar-divisi.md`, kesepakatan pembagian wilayah dan serah terima antar divisi, jangkar cara kerja tim.
- `docs/PRD.md`, dokumen produk. Papan tugas tim ada di dalamnya, di §14.
- `docs/kontrak-api.md`, daftar endpoint dan bentuk data antar bagian.
- `docs/erd.md`, tabel database dan relasinya.
- `docs/git-workflow.md`, aturan branch, commit, dan Pull Request.
- `AGENTS.md` di root dan di tiap folder aplikasi: aturan kerja untuk asisten AI dan anggota tim. File ini hanya menunjuk ke dokumen di `docs/`, isinya tidak disalin ulang.

## Prasyarat

| Kebutuhan | Versi | Dipakai oleh |
|---|---|---|
| Node.js + npm | 24 (minimal 20.19) | `apps/web`, `apps/api` |
| PostgreSQL | 17 atau lebih baru | `apps/api` (satu satunya yang menulis database) |
| Python | 3.12 atau lebih baru (diuji 3.13) | `apps/ai-service`, `data-science` |
| Docker + Docker Compose (opsional) | versi terbaru | Menjalankan semuanya sekaligus lewat `deploy/compose.yml` |
| Kunci API Gemini (opsional) | dari [Google AI Studio](https://aistudio.google.com/apikey) | Bot pemilik dan RAG. Tanpa kunci, web, API, dan peramalan tetap jalan |

## Setup environment

Semua kredensial disimpan di file `.env` yang tidak ikut di-commit. Setiap bagian punya template berisi nama variabel tanpa nilai rahasia:

| Template | Salin menjadi | Yang wajib diisi untuk jalan lokal |
|---|---|---|
| [`apps/api/.env.example`](apps/api/.env.example) | `apps/api/.env` | `DATABASE_URL`, `SEED_ADMIN_PASSWORD`, `PORT=3001` |
| [`apps/web/.env.example`](apps/web/.env.example) | `apps/web/.env.local` | `SONY_SNACK_API_ORIGIN=http://127.0.0.1:3001` |
| [`apps/ai-service/.env.example`](apps/ai-service/.env.example) | `apps/ai-service/.env` | `AI_SERVICE_INTERNAL_KEY` (sama dengan di `apps/api/.env`) |
| [`deploy/.env.example`](deploy/.env.example) | `deploy/.env` | `POSTGRES_PASSWORD`, `SEED_ADMIN_PASSWORD`, `AI_SERVICE_INTERNAL_KEY` (hanya untuk jalur Docker) |
| [`deploy/gcp.env.example`](deploy/gcp.env.example) | `/etc/sonysnacks/prod.env` di VM | Hanya untuk produksi, lihat [`deploy/RUNBOOK-GCP.md`](deploy/RUNBOOK-GCP.md) |

Kunci acak untuk `AI_SERVICE_INTERNAL_KEY` bisa dibuat dengan `openssl rand -hex 32`.

Langkah setup dari nol:

```bash
# 1. Ambil kode (atau ekstrak ZIP), lalu masuk ke root repo
git clone https://github.com/Rinsiomay/SonySnacks.git
cd SonySnacks

# 2. Siapkan database PostgreSQL kosong bernama sonysnacks (lewat psql, pgAdmin, atau Docker), contoh:
docker run -d --name sonysnacks-db -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=sonysnacks -p 5432:5432 postgres:17

# 3. Backend: dependensi, env, migrasi, seed
cd apps/api
npm install
cp .env.example .env    # isi DATABASE_URL, SEED_ADMIN_PASSWORD, lalu set PORT=3001
npm run db:deploy       # terapkan migrasi
npm run db:generate     # buat Prisma Client
npm run db:seed         # data awal + akun admin
npm run db:import-history   # opsional: histori omzet dari data-science untuk grafik tren
cd ../..

# 4. Frontend
cd apps/web
npm ci
cp .env.example .env.local   # isi SONY_SNACK_API_ORIGIN=http://127.0.0.1:3001
cd ../..

# 5. Layanan AI (Python)
cd apps/ai-service
python -m venv .venv
.venv/bin/pip install -r requirements.txt        # Windows: .venv\Scripts\pip.exe install -r requirements.txt
cp .env.example .env    # isi AI_SERVICE_INTERNAL_KEY, dan GEMINI_API_KEY bila ada
cd ../..

# 6. (Opsional) Data Science: notebook dan pelatihan ulang model
cd data-science
python -m venv .venv
.venv/bin/pip install -r requirements.txt -c requirements-lock.txt
cd ..
```

Perhatian: `npm run db:seed` dan `npm test` di `apps/api` mengosongkan semua tabel di database yang ditunjuk `DATABASE_URL`. Pakai database lokal khusus, bukan database berisi data asli.

## Cara menjalankan aplikasi

### Pilihan A: semua sekaligus dengan Docker Compose

```bash
cp deploy/.env.example deploy/.env    # isi POSTGRES_PASSWORD, SEED_ADMIN_PASSWORD, AI_SERVICE_INTERNAL_KEY
# untuk laptop, tambahkan juga di deploy/.env: DOMAIN=localhost, HTTP_PORT=8080, HTTPS_PORT=8443
docker compose -f deploy/compose.yml --env-file deploy/.env up -d --build
docker compose -f deploy/compose.yml --env-file deploy/.env exec api npx prisma db seed   # sekali saja
```

Buka http://localhost:8080. Paket ini menjalankan PostgreSQL, api, ai-service, job perkiraan harian, web, dan Caddy. Detailnya di [`deploy/README.md`](deploy/README.md).

### Pilihan B: jalankan tiap bagian di terminal terpisah

Setelah setup di atas selesai:

```bash
# Terminal 1: backend Express di http://127.0.0.1:3001/api/v1
cd apps/api && npm run dev

# Terminal 2: layanan AI FastAPI di http://127.0.0.1:8001 (Swagger di /docs)
cd apps/ai-service && .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8001

# Terminal 3: web Next.js di http://localhost:3000
cd apps/web && npm run dev
```

Lalu buka:

- http://localhost:3000 untuk landing dan katalog publik.
- http://localhost:3000/login untuk dasbor pemilik. Username `admin`, kata sandi dari `SEED_ADMIN_PASSWORD`.
- http://127.0.0.1:3001/api/v1/docs untuk dokumentasi API (Swagger).

Mau lihat tampilan web saja tanpa backend? Kosongkan `SONY_SNACK_API_ORIGIN`, isi `SONY_SNACK_CATALOG_DEMO=1` di `apps/web/.env.local`, lalu `npm run dev`. Katalog akan memakai enam produk contoh.

Bot WhatsApp berjalan lewat WAHA dan butuh nomor WhatsApp sungguhan serta alamat HTTPS publik. Caranya ada di [`apps/api/README.md`](apps/api/README.md) bagian Webhook WhatsApp (WAHA) dan di [`deploy/RUNBOOK-GCP.md`](deploy/RUNBOOK-GCP.md).

## Model Machine Learning

Ada dua jenis model yang dipakai:

1. **Model peramalan omzet (dilatih tim Data Science):** `Stage2_Hybrid_SARIMAX_MA56_Kal4Fase`, gabungan 50% SARIMAX(0,1,1)(0,1,1,7) dengan variabel kalender dan 50% rata rata bergerak 56 hari dengan faktor hari dan empat fase Ramadan/Lebaran.
   - Parameter model: [`data-science/hasil/models/champion_params.json`](data-science/hasil/models/champion_params.json), metadata evaluasi: [`data-science/hasil/models/best_model_metadata.json`](data-science/hasil/models/best_model_metadata.json).
   - Kode pelatihan: [`data-science/scripts/run_experiments.py`](data-science/scripts/run_experiments.py) dan notebook [`data-science/notebooks/02_forecasting_experiments.ipynb`](data-science/notebooks/02_forecasting_experiments.ipynb).
   - Memuat dan memakai model: [`data-science/scripts/predict_forecast.py`](data-science/scripts/predict_forecast.py) membaca `champion_params.json` lalu memasang ulang model pada data historis sampai tanggal prediksi. Contoh:

     ```bash
     cd data-science
     .venv/bin/python scripts/predict_forecast.py --input hasil/handoff/historical_daily_revenue.csv --as-of 2025-10-12 --model hybrid
     ```

   - Di aplikasi, model yang sama dilayani `apps/ai-service` lewat `POST /internal/forecast`.
   - **File model terlatih (`.joblib`, 4 KB): [unduh dari folder Google Drive](https://drive.google.com/drive/folders/0AI7RYRBSaIafUk9PVA).** File ini dibuat oleh [`data-science/scripts/export_model_joblib.py`](data-science/scripts/export_model_joblib.py) dari seluruh data Blok 1 (31 Juli 2023 s.d. 12 Oktober 2025). Isinya hanya angka untuk meramal: matriks ruang keadaan SARIMAX, koefisien kalender, keadaan terakhir model (17 angka), level dasar MA-56, faktor fase, dan faktor hari. Seri omzet harian pelatihan dan objek statsmodels tidak ikut disimpan. Simpan di `data-science/hasil/models/sony_snack_forecast_hybrid.joblib`, lalu muat dengan:

     ```bash
     cd data-science
     .venv/bin/python scripts/export_model_joblib.py --load hasil/models/sony_snack_forecast_hybrid.joblib
     ```

     Atau dari Python:

     ```python
     import joblib
     from scripts.export_model_joblib import forecast_from_bundle

     model = joblib.load("hasil/models/sony_snack_forecast_hybrid.joblib")
     perkiraan = forecast_from_bundle(model, steps=7)   # omzet harian 13-19 Oktober 2025
     print(perkiraan.sum())                             # 49.239.411, sama dengan predict_forecast.py
     ```

     File ini hanya berisi dict, angka, dan array numpy, jadi memuatnya cukup dengan joblib dan numpy; meramal memakai `pandas` dan kalender di `data-science/dataset/referensi/`. Bila file tidak bisa diunduh, buat ulang dengan `.venv/bin/python scripts/export_model_joblib.py` (sekitar 10 detik).
2. **Model bahasa (tidak dilatih sendiri):** Gemini `gemini-3.5-flash-lite` (cadangan `gemini-3.1-flash-lite`) untuk bot pemilik, dan `gemini-embedding-001` + FAISS untuk RAG profil usaha. Dipakai lewat API [Google AI Studio](https://ai.google.dev), cukup isi `GEMINI_API_KEY`.

Penjelasan lengkap eksperimen dan evaluasi ada di [`data-science/README.md`](data-science/README.md) dan [`apps/ai-service/README.md`](apps/ai-service/README.md).

## Pengujian

```bash
(cd apps/api && npm test)                             # butuh PostgreSQL lokal khusus tes
(cd apps/web && npm run lint && npm run build)
(cd apps/ai-service && .venv/bin/python -m pytest -q)
(cd data-science && .venv/bin/python -m pytest tests -q)
```

## Tim

Tim A26-CS134:

- Rindra Satriatama Putra (Full-Stack, ketua tim)
- Muhammad Ridho Al Ghifahri (Full-Stack)
- Muhammad Rizky Fajar (Full-Stack)
- Ananta Galih Mahardika (Data Science)
- Rizki Utama Fauzi (Data Science)
- Muhammad Faried Risky Feriawan (Next-Gen AI)

## Cara kerja tim

- Kontrak API dan ERD diturunkan dari UI Spec, disepakati bersama, lalu dibekukan sebagai versi 1. Perubahan kontrak hanya lewat ketua tim.
- Semua divisi mulai bersamaan memakai data contoh yang bentuknya persis kontrak, jadi tidak ada divisi yang menunggu divisi lain selesai.
- Jangan push langsung ke `main`. Satu tugas satu branch, namanya `divisi/kode-tugas-ringkasannya`, lalu buka Pull Request dengan template yang tersedia.
- Setiap PR direview ketat dulu sebelum merge. Yang merge ke `main` hanya ketua tim.
- File `.env` tidak boleh ikut ter-commit, isinya kunci rahasia masing masing. `node_modules` sudah ditangani `.gitignore`.
- Data identitas toko dan sales tidak boleh masuk repo. Dataset yang dibagikan hanya agregat harian atau mingguan.

Aturan lengkapnya ada di `docs/git-workflow.md`.

## Status

Project Plan kami sudah diterima pada 19 November 2026. Sesi mentoring pertama dengan advisor sudah berjalan pada 27 November 2026, arah arsitektur dan kanal WhatsApp di repo ini mengikuti hasil sesi tersebut.

Periode pembangunan 20 November sampai 20 Desember 2026. Cara setup dan menjalankan aplikasi ada di bagian [Setup environment](#setup-environment) dan [Cara menjalankan aplikasi](#cara-menjalankan-aplikasi) di atas.
