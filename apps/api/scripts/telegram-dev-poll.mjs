// Untuk pengembangan lokal saja: Telegram tidak bisa memanggil webhook ke laptop, jadi skrip ini mengambil
// update lewat getUpdates lalu meneruskannya apa adanya ke POST /api/v1/webhooks/telegram milik api lokal,
// lengkap dengan secret token. Jalur yang diuji sama persis dengan webhook di server.
//   node --env-file=.env scripts/telegram-dev-poll.mjs
// Di server dengan domain, daftarkan webhook dengan setWebhook + secret_token. Staging tanpa domain memakai
// skrip ini lewat service telegram-poller (deploy/compose.yml, --profile polling).
const token = process.env.TELEGRAM_BOT_TOKEN;
const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
const target = process.env.TELEGRAM_DEV_TARGET || `http://127.0.0.1:${process.env.PORT || 3000}/api/v1/webhooks/telegram`;
if (!token || !secret) {
    console.error('TELEGRAM_BOT_TOKEN dan TELEGRAM_WEBHOOK_SECRET wajib diisi di .env');
    process.exit(1);
}
const tg = async (method, body) => {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}),
    });
    const data = await res.json();
    if (!data.ok) throw new Error(`${method}: ${data.description}`);
    return data.result;
};

await tg('deleteWebhook', { drop_pending_updates: false });
console.log(`meneruskan update Telegram ke ${target}`);
let offset = 0;
for (;;) {
    try {
        const updates = await tg('getUpdates', { offset, timeout: 30, allowed_updates: ['message'] });
        for (const update of updates) {
            offset = update.update_id + 1;
            const res = await fetch(target, {
                method: 'POST',
                headers: { 'content-type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': secret },
                body: JSON.stringify(update),
            });
            // chat_id dan nama depan ditampilkan supaya chat baru bisa didaftarkan ke TELEGRAM_OWNER_CHATS.
            const chat = update.message?.chat;
            console.log(`update ${update.update_id} chat_id=${chat?.id ?? '-'} (${chat?.first_name ?? '-'}) -> ${res.status}`);
        }
    } catch (err) {
        console.warn(`gagal: ${err.message}; coba lagi 3 detik`);
        await new Promise((r) => setTimeout(r, 3000));
    }
}
