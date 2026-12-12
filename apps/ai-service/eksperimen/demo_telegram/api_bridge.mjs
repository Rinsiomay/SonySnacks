// Bot Telegram lewat logika bot apps/api: pesan benar-benar dibukukan ke database.
//
// Alur: Telegram -> logika bot apps/api (src/bot/conversation.js) -> ai-service -> api menyimpan ke PostgreSQL.
// Berbeda dengan bridge.py (demo yang langsung ke ai-service dan tidak pernah menyimpan), skrip ini memakai
// kode bot api apa adanya, jadi "YA" membukukan barang masuk (BM-xxx) dan penjualan (TRX-xxx) sungguhan.
// Hanya untuk uji lokal. Jalur resmi tetap webhook di apps/api.
//
// Jalankan dari apps/api supaya dependensinya ketemu, dengan .env api untuk DATABASE_URL:
//   cd apps/api
//   node --env-file=.env ../ai-service/eksperimen/demo_telegram/api_bridge.mjs
// Butuh ai-service jalan (AI_SERVICE_URL, default http://127.0.0.1:8001). TELEGRAM_BOT_TOKEN,
// TELEGRAM_ALLOWED_IDS, dan AI_SERVICE_INTERNAL_KEY dibaca dari apps/ai-service/.env.
// Setiap chat id di TELEGRAM_ALLOWED_IDS diikat ke akun BOT_ADMIN_USERNAME (default: admin) untuk recorded_by.
// Jangan jalankan bersamaan dengan bot lain yang memakai token yang sama (Telegram membalas 409).

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const API = process.cwd();
const AI_ENV_FILE = fileURLToPath(new URL('../../.env', import.meta.url));

function readEnvFile(path) {
    const out = {};
    for (const line of readFileSync(path, 'utf8').split('\n')) {
        const t = line.trim();
        if (!t || t.startsWith('#') || !t.includes('=')) continue;
        const i = t.indexOf('=');
        out[t.slice(0, i).trim()] = t.slice(i + 1).trim().replace(/^["']|["']$/g, '');
    }
    return out;
}

const aiEnv = readEnvFile(AI_ENV_FILE);
const TOKEN = aiEnv.TELEGRAM_BOT_TOKEN;
const ALLOWED = (aiEnv.TELEGRAM_ALLOWED_IDS || '').split(',').map((s) => s.trim()).filter(Boolean);
const AI_KEY = aiEnv.AI_SERVICE_INTERNAL_KEY;
const AI_URL = process.env.AI_SERVICE_URL_OVERRIDE || 'http://127.0.0.1:8001';
const ADMIN = process.env.BOT_ADMIN_USERNAME || 'admin';

if (!TOKEN || ALLOWED.length === 0 || !AI_KEY) {
    console.error('Isi TELEGRAM_BOT_TOKEN, TELEGRAM_ALLOWED_IDS, dan AI_SERVICE_INTERNAL_KEY di apps/ai-service/.env');
    process.exit(1);
}
if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL kosong. Jalankan dari apps/api dengan: node --env-file=.env ...');
    process.exit(1);
}

const load = (p) => import(resolve(API, p));
const { createPrisma } = await load('src/db.js');
const { createBotMemory } = await load('src/bot/memory.js');
const { createSaleBooker } = await load('src/bot/sale-booker.js');
const { createStockInBooker } = await load('src/bot/stock-in-booker.js');
const { createBotConversation } = await load('src/bot/conversation.js');
const { createAiServiceClient } = await load('src/clients/ai-service.js');
const { defaultSalePreviewStore } = await load('src/utils/sale-preview.js');

const prisma = createPrisma();
const conversation = createBotConversation({
    prisma,
    aiClient: createAiServiceClient({ baseURL: AI_URL, timeout: 30000, internalKey: AI_KEY }),
    memory: createBotMemory(),
    saleBooker: createSaleBooker({ prisma, previews: defaultSalePreviewStore }),
    stockInBooker: createStockInBooker({ prisma }),
    ownerUsers: new Map(ALLOWED.map((id) => [id, ADMIN])),
});

async function tg(method, params) {
    const res = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(params),
        signal: AbortSignal.timeout(40_000),
    });
    return res.json();
}

console.log(`Bot Telegram lewat logika bot api jalan. ai-service ${AI_URL}, pencatat: ${ADMIN}. Ctrl+C untuk berhenti.`);
let offset;
let stopping = false;
process.on('SIGINT', () => { stopping = true; });
process.on('SIGTERM', () => { stopping = true; });

while (!stopping) {
    let updates;
    try {
        updates = await tg('getUpdates', { timeout: 30, ...(offset ? { offset } : {}) });
    } catch {
        await new Promise((r) => setTimeout(r, 3000));
        continue;
    }
    if (!updates.ok) {
        console.error(`Telegram menolak getUpdates: ${updates.error_code} ${updates.description}`);
        await new Promise((r) => setTimeout(r, 5000));
        continue;
    }
    for (const u of updates.result) {
        offset = u.update_id + 1;
        const msg = u.message;
        if (!msg?.text) continue;
        const chatId = String(msg.chat.id);
        if (!ALLOWED.includes(chatId)) continue; // di luar whitelist: diam, seperti gerbang api
        let reply;
        try {
            reply = await conversation.handle({ messageId: `tg-${chatId}-${msg.message_id}`, sender: chatId, text: msg.text });
        } catch (err) {
            console.error('Gagal memproses pesan:', err.message);
            reply = 'Terjadi galat di server. Tidak ada data berubah.';
        }
        if (reply) await tg('sendMessage', { chat_id: msg.chat.id, text: reply });
        console.log(`[${new Date().toISOString()}] pesan diproses${reply ? '' : ' (tanpa balasan)'}`);
    }
}
await prisma.$disconnect();
