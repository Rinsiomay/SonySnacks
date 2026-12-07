// Konfigurasi bot WhatsApp (FS-08) dari variabel lingkungan. Lihat .env.example.

export function digitsOnly(value) {
    return String(value ?? '').replace(/\D/g, '');
}

export function loadBotConfig(env = process.env) {
    const ownerNumbers = new Set(
        String(env.WHATSAPP_OWNER_NUMBERS ?? '')
            .split(',')
            .map(digitsOnly)
            .filter(Boolean),
    );
    return {
        webhookSecret: env.KAPSO_WEBHOOK_SECRET || '',
        ownerNumbers,
        kapsoApiKey: env.KAPSO_API_KEY || '',
        kapsoPhoneNumberId: env.KAPSO_PHONE_NUMBER_ID || '',
        kapsoBaseUrl: env.KAPSO_API_BASE_URL || 'https://api.kapso.ai/meta/whatsapp/v24.0',
        aiServiceUrl: env.AI_SERVICE_URL || 'http://127.0.0.1:8001',
        aiTimeoutMs: Number(env.AI_SERVICE_TIMEOUT_MS) || 8000,
    };
}
