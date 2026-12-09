// Konfigurasi bot WhatsApp (FS-08) dari variabel lingkungan. Lihat .env.example.
export function digitsOnly(value) {
    return String(value ?? '').replace(/\D/g, '');
}
// WHATSAPP_OWNER_NUMBERS: daftar dipisah koma, tiap entri `nomor` atau `nomor:username`.
// username menunjuk akun admin di tabel users untuk recorded_by pembukuan lewat bot
// (kontrak §12 "Gerbang masuk"). Nomor tanpa username tetap di whitelist tetapi hanya bisa membaca.
export function loadBotConfig(env = process.env) {
    const ownerNumbers = new Set();
    const ownerUsers = new Map();
    for (const entry of String(env.WHATSAPP_OWNER_NUMBERS ?? '').split(',')) {
        const sep = entry.indexOf(':');
        const number = digitsOnly(sep === -1 ? entry : entry.slice(0, sep));
        if (!number) continue;
        ownerNumbers.add(number);
        const username = sep === -1 ? '' : entry.slice(sep + 1).trim();
        if (username) ownerUsers.set(number, username);
    }
    return {
        webhookSecret: env.KAPSO_WEBHOOK_SECRET || '',
        ownerNumbers,
        ownerUsers,
        kapsoApiKey: env.KAPSO_API_KEY || '',
        kapsoPhoneNumberId: env.KAPSO_PHONE_NUMBER_ID || '',
        kapsoBaseUrl: env.KAPSO_API_BASE_URL || 'https://api.kapso.ai/meta/whatsapp/v24.0',
        aiServiceUrl: env.AI_SERVICE_URL || 'http://127.0.0.1:8001',
        aiTimeoutMs: Number(env.AI_SERVICE_TIMEOUT_MS) || 8000,
        aiInternalKey: env.AI_SERVICE_INTERNAL_KEY || '',
    };
}
