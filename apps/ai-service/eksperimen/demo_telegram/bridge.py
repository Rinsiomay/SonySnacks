"""Demo: bot Telegram -> ai-service (AI-03).

Skrip ini MENIRU peran Express (apps/api, FS-08) hanya untuk demo: whitelist pengirim,
meneruskan teks ke POST /internal/interpret, lalu menyusun kalimat balasan.
Skrip ini tidak menyimpan apa pun. Penyimpanan penjualan setelah konfirmasi adalah
tugas Express dan belum tersambung di demo ini.

Jalankan dari apps/ai-service (dua terminal):
    .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8001
    .venv/bin/python eksperimen/demo_telegram/bridge.py
"""

import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from app.config import env  # noqa: E402

AI_URL = env("AI_SERVICE_URL", "http://127.0.0.1:8001")
AI_KEY = env("AI_SERVICE_INTERNAL_KEY")
WIB = timezone(timedelta(hours=7))
pending = {}  # chat_id -> ringkasan draf yang menunggu YA/BATAL (demo, di memori)


def tg(method: str, **params) -> dict:
    url = f"https://api.telegram.org/bot{env('TELEGRAM_BOT_TOKEN')}/{method}"
    return httpx.post(url, data=params, timeout=40).json()


def format_reply(chat_id, res: dict, business_date: str) -> str:
    intent = res["intent"]
    items = res["items"]
    unknown = [i["product_name_raw"] for i in items if not i["matched"]]

    if intent == "di_luar_konteks":
        return ("Maaf, bot belum bisa menjawab itu. Yang bisa: catat penjualan (contoh: ambil 5 bal basreng toko B), "
                "catat barang masuk (contoh: masuk 20 bal basreng dari pabrik), dan cek stok (contoh: stok basreng). "
                "Info mitra, riwayat, koreksi, dan rekap ada di dashboard web.")
    if intent == "tanya_profil":
        return res["answer_text"]
    if unknown:
        return f"Produk tidak dikenal: {', '.join(unknown)}. Tolong sebutkan nama yang ada di katalog."
    if intent == "cek_stok":
        return "Stok saat ini:\n" + "\n".join(f"- {i['product_name_raw']}: {i['stock']}" for i in items)

    disebut = res.get("mentioned_date")
    tanggal = f"{disebut} (disebut di pesan)" if disebut and disebut != business_date else f"{business_date} (hari ini)"

    if intent == "catat_barang_masuk":
        missing = res["missing_fields"]
        if missing:
            tanya = {"produk": "produk apa", "jumlah": "berapa jumlahnya"}
            return "Datanya belum lengkap: " + ", ".join(tanya[m] for m in missing if m in tanya) + "?"
        lines = [f"- {i['product_name_raw']} {i['quantity']} {i['unit'] or ''}".rstrip() for i in items]
        pending[chat_id] = True
        return ("Ringkasan barang masuk dari pabrik:\n" + "\n".join(lines) + f"\nTanggal: {tanggal}\n\n"
                "Balas YA untuk simpan atau BATAL.")

    # catat_penjualan
    missing = res["missing_fields"]
    if missing:
        tanya = {"produk": "produk apa", "jumlah": "berapa jumlahnya", "penerima": "ke siapa (atau ketik 'langsung')"}
        return "Datanya belum lengkap: " + ", ".join(tanya[m] for m in missing) + "?"
    lines = [f"- {i['product_name_raw']} {i['quantity']} {i['unit'] or ''}".rstrip() for i in items]
    penerima = res["partner_name_raw"] or "Pembeli langsung"
    pending[chat_id] = True
    return ("Ringkasan penjualan:\n" + "\n".join(lines) + f"\nPenerima: {penerima}\nTanggal: {tanggal}\n\n"
            "Balas YA untuk simpan atau BATAL.")


def handle(chat_id, message_id, text: str) -> str:
    if text == "/start":
        return "Halo! Bot uji Sony Snack. Coba: 'stok basreng', 'ambil 5 bal basreng toko B'."
    if chat_id in pending:
        answer = text.strip().lower()
        if answer in {"ya", "y", "ok", "setuju", "simpan"}:
            pending.pop(chat_id)
            return "(Demo) Belum disimpan: bot demo ini belum tersambung ke sistem. Catat lewat dashboard web dulu ya."
        if answer in {"tidak", "batal", "gak", "nggak"}:
            pending.pop(chat_id)
            return "Dibatalkan. Tidak ada data berubah."
    body = {"message_id": f"tg-{chat_id}-{message_id}", "text": text,
            "business_date": datetime.now(WIB).date().isoformat()}
    try:
        r = httpx.post(f"{AI_URL}/internal/interpret", json=body, timeout=60,
                       headers={"X-Internal-Key": AI_KEY})
    except httpx.HTTPError:
        return "ai-service tidak bisa dihubungi. Sudah dijalankan?"
    if r.status_code != 200:
        return "Bot sedang gangguan membaca pesan. Coba lagi, atau catat lewat web."
    return format_reply(chat_id, r.json(), body["business_date"])


def main() -> None:
    allowed = {x.strip() for x in env("TELEGRAM_ALLOWED_IDS").split(",") if x.strip()}
    if not env("TELEGRAM_BOT_TOKEN") or not allowed:
        sys.exit("Isi TELEGRAM_BOT_TOKEN dan TELEGRAM_ALLOWED_IDS di apps/ai-service/.env")
    if not AI_KEY:
        sys.exit("Isi AI_SERVICE_INTERNAL_KEY di apps/ai-service/.env (sama dengan yang dipakai ai-service)")
    print(f"Demo jalan, ai-service di {AI_URL}. Ctrl+C untuk berhenti.", flush=True)
    offset = None
    while True:
        try:
            params = {"timeout": 30, **({"offset": offset} if offset else {})}
            res = tg("getUpdates", **params)
        except httpx.HTTPError as exc:
            print(f"Koneksi Telegram gagal ({exc}), coba lagi.", flush=True)
            time.sleep(5)
            continue
        for u in res.get("result", []):
            offset = u["update_id"] + 1
            msg = u.get("message") or {}
            if str(msg.get("from", {}).get("id")) not in allowed or "text" not in msg:
                print("[ditolak] di luar whitelist atau bukan teks", flush=True)
                continue
            reply = handle(msg["chat"]["id"], msg["message_id"], msg["text"])
            print(f"[masuk] {msg['text']!r} -> {reply[:60]!r}", flush=True)
            tg("sendMessage", chat_id=msg["chat"]["id"], text=reply)


if __name__ == "__main__":
    main()
