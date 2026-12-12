// Kanal Telegram: verifikasi webhook dan kirim balasan lewat Bot API.
import { timingSafeEqual } from 'node:crypto';
import axios from 'axios';

// Telegram mengirim secret_token (diset saat setWebhook) di header X-Telegram-Bot-Api-Secret-Token.
// Secret kosong di server menolak semua permintaan.
export function verifyTelegramSecret(received, expected) {
    if (!expected || typeof received !== 'string') return false;
    const a = Buffer.from(received);
    const b = Buffer.from(expected);
    return a.length === b.length && timingSafeEqual(a, b);
}

// Pesan teks dari Update Telegram, atau null untuk jenis lain (foto, edit, callback, dll.).
export function extractTelegramMessage(update) {
    const m = update?.message;
    if (!m || typeof m.text !== 'string' || m.chat?.id === undefined) return null;
    return { chatId: String(m.chat.id), messageId: `tg-${m.chat.id}-${m.message_id}`, text: m.text };
}

export function createTelegramSender({ token, baseURL = 'https://api.telegram.org', timeout = 10000 }) {
    const http = axios.create({ baseURL, timeout });
    return {
        async sendText(chatId, text) {
            if (!token) throw new Error('TELEGRAM_BOT_TOKEN belum diisi');
            await http.post(`/bot${token}/sendMessage`, { chat_id: chatId, text });
        },
    };
}
