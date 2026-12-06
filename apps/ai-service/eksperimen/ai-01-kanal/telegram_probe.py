"""Uji kanal Telegram untuk AI-01 (cadangan bot WhatsApp).

Token dibaca dari TELEGRAM_BOT_TOKEN di apps/ai-service/.env (diabaikan git),
atau dari environment variable dengan nama yang sama. Hanya pustaka standar Python.

Perintah:
  python3 telegram_probe.py getme              # cek token, tampilkan nama bot
  python3 telegram_probe.py updates            # baca pesan yang masuk ke bot (polling, tanpa webhook)
  python3 telegram_probe.py reply <chat_id> <teks>   # kirim balasan uji
  python3 telegram_probe.py listen             # bot jalan terus (long polling), Ctrl+C untuk berhenti

Mode listen hanya membalas pengirim yang id-nya ada di TELEGRAM_ALLOWED_IDS
(dipisah koma) di .env. Pengirim lain diabaikan, meniru whitelist pemilik di Express.
"""

from __future__ import annotations

import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ENV_FILE = Path(__file__).resolve().parents[2] / ".env"  # apps/ai-service/.env
REDACT_KEYS = {"first_name", "last_name", "username"}


def env(name: str) -> str:
    value = os.environ.get(name, "")
    if not value and ENV_FILE.exists():
        for line in ENV_FILE.read_text().splitlines():
            key, _, val = line.partition("=")
            if key.strip() == name:
                value = val.strip().strip('"').strip("'")
    return value


def token() -> str:
    value = env("TELEGRAM_BOT_TOKEN")
    if not value:
        sys.exit(f"Token belum ada. Isi TELEGRAM_BOT_TOKEN di {ENV_FILE} (salin dari .env.example)")
    return value


def call(method: str, params: dict | None = None, timeout: int = 20) -> dict:
    url = f"https://api.telegram.org/bot{token()}/{method}"
    data = urllib.parse.urlencode(params or {}).encode()
    try:
        with urllib.request.urlopen(url, data=data, timeout=timeout) as resp:
            return json.load(resp)
    except urllib.error.HTTPError as exc:
        return json.load(exc)


def redact(obj):
    if isinstance(obj, dict):
        return {k: ("<disamarkan>" if k in REDACT_KEYS else redact(v)) for k, v in obj.items()}
    if isinstance(obj, list):
        return [redact(v) for v in obj]
    return obj


def listen() -> None:
    allowed = {x.strip() for x in env("TELEGRAM_ALLOWED_IDS").split(",") if x.strip()}
    if not allowed:
        sys.exit(f"Isi TELEGRAM_ALLOWED_IDS di {ENV_FILE} dengan id Telegram pemilik (lihat hasil perintah updates).")
    print(f"Bot jalan. Whitelist: {len(allowed)} id. Tekan Ctrl+C untuk berhenti.", flush=True)
    offset = None
    while True:
        try:
            params = {"timeout": 30}
            if offset is not None:
                params["offset"] = offset
            res = call("getUpdates", params, timeout=40)
        except (urllib.error.URLError, OSError) as exc:
            print(f"Koneksi gagal ({exc}), coba lagi 5 detik.", flush=True)
            time.sleep(5)
            continue
        if not res.get("ok"):
            print(f"Gagal: {res}", flush=True)
            time.sleep(5)
            continue
        for u in res["result"]:
            offset = u["update_id"] + 1  # tandai sudah diproses, tidak dibaca ulang
            msg = u.get("message") or {}
            sender = str(msg.get("from", {}).get("id"))
            text = msg.get("text") or ""
            if sender not in allowed:
                print(f"[ditolak] update_id={u['update_id']} pengirim di luar whitelist", flush=True)
                continue
            print(f"[masuk] message_id={msg.get('message_id')} text={text!r}", flush=True)
            if text == "/start":
                reply = "Halo! Ini bot uji Sony Snack (AI-01). Kirim pesan apa saja, bot akan membalas."
            else:
                reply = f"Diterima: {text}"
            call("sendMessage", {"chat_id": msg["chat"]["id"], "text": reply})


def main() -> None:
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    cmd = sys.argv[1]

    if cmd == "getme":
        res = call("getMe")
        if not res.get("ok"):
            sys.exit(f"Gagal: {res}")
        bot = res["result"]
        print(f"Token valid. Bot: {bot['first_name']} (@{bot['username']}), id {bot['id']}")

    elif cmd == "updates":
        res = call("getUpdates", {"timeout": 0})
        if not res.get("ok"):
            sys.exit(f"Gagal: {res}")
        updates = res["result"]
        if not updates:
            print("Belum ada pesan. Kirim pesan ke bot dari HP, lalu jalankan lagi.")
            return
        for u in updates:
            msg = u.get("message") or u.get("edited_message") or {}
            print(
                f"update_id={u['update_id']} message_id={msg.get('message_id')} "
                f"chat_id={msg.get('chat', {}).get('id')} from_id={msg.get('from', {}).get('id')} "
                f"text={msg.get('text')!r}"
            )
        print("\nContoh payload mentah (nama disamarkan):")
        print(json.dumps(redact(updates[-1]), indent=2, ensure_ascii=False))

    elif cmd == "reply" and len(sys.argv) >= 4:
        res = call("sendMessage", {"chat_id": sys.argv[2], "text": " ".join(sys.argv[3:])})
        print("Terkirim." if res.get("ok") else f"Gagal: {res}")

    elif cmd == "listen":
        listen()

    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main()
