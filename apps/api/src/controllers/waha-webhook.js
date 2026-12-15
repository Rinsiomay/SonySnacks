import { HttpException } from '../exceptions/http-exception.js';
import { loadBotConfig } from '../bot/config.js';
import { createBotMemory } from '../bot/memory.js';
import { createSaleBooker } from '../bot/sale-booker.js';
import { createStockInBooker } from '../bot/stock-in-booker.js';
import { createBotConversation } from '../bot/conversation.js';
import { createBotInterpreter } from '../bot/nlu/index.js';
import {
    chatKind, createWahaClient, extractWahaMessage, phoneFromChatId, verifyWahaSignature,
} from '../clients/waha.js';
import { defaultSalePreviewStore } from '../utils/sale-preview.js';
// Gerbang webhook WAHA (jalur WhatsApp produksi, kontrak §12 "Format WAHA").
// Urutan: tanda tangan, event/payload, jenis chat, teks, nomor pengirim, whitelist, pesan ganda, percakapan.
// Pengirim di luar whitelist tidak diteruskan ke mana pun dan tidak dibalas.
// Tidak ada nomor, chat id, atau isi pesan yang dicatat di log.
export function createWahaWebhookController({ prisma, bot = {}, salePreviews = defaultSalePreviewStore }) {
    const config = bot.config ?? loadBotConfig();
    const memory = bot.wahaMemory ?? createBotMemory();
    const channel = bot.wahaChannel ?? createWahaClient({
        baseURL: config.wahaBaseUrl, apiKey: config.wahaApiKey, session: config.wahaSession,
    });
    const conversation = createBotConversation({
        prisma,
        aiClient: bot.aiClient ?? createBotInterpreter({ prisma, config }),
        memory,
        saleBooker: bot.saleBooker ?? createSaleBooker({ prisma, previews: salePreviews }),
        stockInBooker: bot.stockInBooker ?? createStockInBooker({ prisma }),
        ownerUsers: config.ownerUsers ?? new Map(),
    });
    return {
        // POST /webhooks/waha
        async receive(req, res, next) {
            if (!verifyWahaSignature(req.rawBody, req.get('X-Webhook-Hmac'), config.wahaWebhookHmacKey)) {
                return next(new HttpException({
                    status: 403, title: 'Forbidden', code: 'FORBIDDEN', detail: 'Tanda tangan webhook tidak valid.',
                }));
            }
            // Selalu 200 untuk yang tidak diproses, supaya WAHA tidak mengirim ulang.
            const message = extractWahaMessage(req.body);
            if (!message) return res.sendStatus(200);
            const kind = chatKind(message.from);
            if (kind === 'other') return res.sendStatus(200);
            if (message.hasMedia || !message.text.trim()) return res.sendStatus(200);
            try {
                const sender = kind === 'lid' ? await channel.resolveLid(message.from) : phoneFromChatId(message.from);
                if (!sender) {
                    console.warn('[waha] pengirim @lid tidak bisa dipetakan ke nomor');
                    return res.sendStatus(200);
                }
                if (!config.ownerNumbers.has(sender)) {
                    console.warn('[waha] pesan ditolak: pengirim di luar whitelist');
                    return res.sendStatus(200);
                }
                if (!memory.markSeen(message.messageId)) return res.sendStatus(200);
                const reply = await conversation.handle({ messageId: message.messageId, sender, text: message.text });
                if (reply) {
                    try {
                        await channel.sendText(message.from, reply);
                    } catch (err) {
                        console.warn(`[waha] balasan gagal dikirim: ${err.response?.status ?? err.code ?? 'error'}`);
                    }
                }
            } catch (err) {
                return next(err);
            }
            return res.sendStatus(200);
        },
    };
}
