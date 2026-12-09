# ai-service (AI-03)

Layanan FastAPI yang menerjemahkan pesan pemilik menjadi data terstruktur untuk Express. Kontrak: `POST /internal/interpret` di [`docs/kontrak-api.md` §12](../../docs/kontrak-api.md). Rancangan intent dan alur: [`docs/definisi-intent.md`](docs/definisi-intent.md), [`docs/flowchart-percakapan.md`](docs/flowchart-percakapan.md).

## Cara kerja

```
Express ──POST /internal/interpret──▶ ai-service
                                       1. samarkan nama mitra terdaftar (MITRA_n)
                                       2. Gemini membaca pesan → JSON (intent, produk, jumlah, satuan, penerima)
                                       3. kode biasa memeriksa hasil LLM:
                                          - intent di luar 5 label → di_luar_konteks
                                          - nama yang tidak ada di pesan → tidak dikenali
                                          - cocokkan produk lewat kamus nama, tidak pernah ditebak
                                          - hitung missing_fields
                                       4. cek_stok: baca stok dari katalog (PostgreSQL read-only)
Express ◀── intent, items[], partner_name_raw, missing_fields, answer_text
```

Pagar yang dijaga kode, bukan LLM:

- **Hanya membaca database.** Koneksi diset `read_only`; user DB untuk layanan ini sebaiknya hanya punya `SELECT`.
- **LLM tidak memanggil API apa pun** dan tidak memicu penyimpanan. Penyimpanan hanya oleh Express setelah pemilik konfirmasi.
- **Nama produk tak dikenal tidak ditebak.** Kamus nama ada di `data/kamus_nama_produk.json`; typo hanya dicocokkan bila sangat mirip (≥ 0,85) dengan tepat satu produk.
- **Stok, harga, omzet, laba tidak pernah dikirim ke LLM** dan tidak pernah dari RAG.
- **Nama mitra terdaftar disamarkan** sebelum pesan dikirim ke Gemini. Nama penerima yang belum terdaftar tetap terkirim apa adanya.

## Menjalankan

```sh
cd apps/ai-service
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
cp .env.example .env      # isi GEMINI_API_KEY; DATABASE_URL opsional
.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8001
```

- `DATABASE_URL` kosong → katalog contoh `data/katalog_contoh.json` (salinan seed dummy).
- `GEMINI_MODEL` bawaan `gemini-3.5-flash-lite` (tier gratis Google AI Studio). Ganti di `.env` bila kuota bermasalah.
- Bila Gemini gagal, endpoint membalas `503` `AI_UNAVAILABLE` (problem+json), dan Express mengarahkan pemilik ke web.

Contoh:

```sh
curl -X POST http://127.0.0.1:8001/internal/interpret -H 'Content-Type: application/json' \
  -d '{"message_id":"wamid.1","text":"ambil 5 bal basreng toko B","business_date":"2026-12-05"}'
```

## Pengujian

```sh
.venv/bin/python -m pytest -q             # unit + kontrak, tanpa internet (LLM palsu)
.venv/bin/python -m eval.run_eval         # evaluasi nyata terhadap dataset AI-02 (Gemini)
python3 scripts/validate_dataset.py       # cek format dataset
```

Hasil evaluasi terbaru: [`eval/hasil_eval.md`](eval/hasil_eval.md).

## Demo Telegram

`eksperimen/demo_telegram/bridge.py` meniru peran Express (whitelist, teruskan ke ai-service, susun balasan) supaya alur bisa dicoba dari HP lewat bot Telegram. Skrip itu tidak menyimpan data; konfirmasi "YA" hanya dijawab sebagai demo sampai FS-08 tersambung.

```sh
.venv/bin/python eksperimen/demo_telegram/bridge.py   # perlu TELEGRAM_BOT_TOKEN dan TELEGRAM_ALLOWED_IDS di .env
```

## Belum dikerjakan

- RAG profil usaha dan SOP: `tanya_profil` masih menjawab "belum tersedia" sampai dokumennya ada (Q-AI-6).
- Intent perkiraan omzet menunggu Q-AI-1 (perubahan kontrak).
- Katalog dan kamus nama masih produk dummy seed, menunggu katalog asli (Q-07).
