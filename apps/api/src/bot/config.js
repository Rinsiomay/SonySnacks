// Konfigurasi bot WhatsApp (FS-08) dari variabel lingkungan. Lihat .env.example.
export function digitsOnly(value) {
    return String(value ?? '').replace(/\D/g, '');
}
// WHATSAPP_OWNER_NUMBERS: daftar dipisah koma, tiap entri `nomor` atau `nomor:username`.
// username menunjuk akun admin di tabel users untuk recorded_by pembukuan lewat bot
// (kontrak §12 "Gerbang masuk"). Nomor tanpa username tetap di whitelist tetapi hanya bisa membaca.
// TELEGRAM_OWNER_CHATS memakai format yang sama: `chat_id` atau `chat_id:username`.
function parseOwners(raw, normalize) {
    const ids = new Set();
    const users = new Map();
    for (const entry of String(raw ?? '').split(',')) {
        const sep = entry.indexOf(':');
        const id = normalize(sep === -1 ? entry : entry.slice(0, sep));
        if (!id) continue;
        ids.add(id);
        const username = sep === -1 ? '' : entry.slice(sep + 1).trim();
        if (username) users.set(id, username);
    }
    return { ids, users };
}

export function loadBotConfig(env = process.env) {
    const ownerNumbers = new Set();
    const ownerUsers = new Map();
    const telegram = parseOwners(env.TELEGRAM_OWNER_CHATS, (v) => (/^-?\d+$/.test(v.trim()) ? v.trim() : ''));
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
        // WAHA (jalur WhatsApp produksi, kontrak §12). Whitelist memakai ownerNumbers di atas.
        wahaWebhookHmacKey: env.WAHA_WEBHOOK_HMAC_KEY || '',
        wahaBaseUrl: env.WAHA_BASE_URL || 'http://127.0.0.1:3000',
        wahaApiKey: env.WAHA_API_KEY || '',
        wahaSession: env.WAHA_SESSION || 'default',
        aiServiceUrl: env.AI_SERVICE_URL || 'http://127.0.0.1:8001',
        aiTimeoutMs: Number(env.AI_SERVICE_TIMEOUT_MS) || 8000,
        aiInternalKey: env.AI_SERVICE_INTERNAL_KEY || '',
        // BOT_ENGINE=local (bawaan): pesan diterjemahkan di proses api ini (src/bot/nlu) dengan Gemini
        // function calling. BOT_ENGINE=ai-service: jalur lama lewat HTTP ke apps/ai-service.
        engine: env.BOT_ENGINE === 'ai-service' ? 'ai-service' : 'local',
        geminiApiKey: env.GEMINI_API_KEY || '',
        // RAG profil/SOP memakai pencarian vektor ai-service (FAISS) bila kunci internal ada; 0 = kata kunci saja.
        ragVector: env.BOT_RAG_VECTOR !== '0',
        // Model utama lalu cadangan (dipakai bila utama 429/5xx/timeout).
        geminiModels: [env.GEMINI_MODEL || 'gemini-3.5-flash-lite', env.GEMINI_FALLBACK_MODEL || 'gemini-3.1-flash-lite']
            .filter((m, i, all) => m && all.indexOf(m) === i),
        llmTimeoutMs: Number(env.LLM_TIMEOUT_MS) || 8000,
        telegramToken: env.TELEGRAM_BOT_TOKEN || '',
        telegramWebhookSecret: env.TELEGRAM_WEBHOOK_SECRET || '',
        telegramOwnerChats: telegram.ids,
        telegramOwnerUsers: telegram.users,
    };
}
