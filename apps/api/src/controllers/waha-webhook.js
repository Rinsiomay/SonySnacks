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
// Urutan: tanda tangan, event dan sesi, jenis chat, teks, nomor pengirim, whitelist, pengiriman.
// Pengirim di luar whitelist tidak diteruskan ke mana pun dan tidak dibalas.
// Tidak ada nomor, chat id, atau isi pesan yang dicatat di log.
const MEDIA_REPLY = 'Pesan ini berisi media. Tolong kirim ulang sebagai pesan teks.';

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
    const deliveries = new Map();

    async function deliver(entry, message, sender) {
        // Setelah percakapan berhasil, retry hanya perlu mengirim ulang balasannya.
        if (entry.reply === undefined) {
            entry.reply = message.hasMedia ? MEDIA_REPLY
                : await conversation.handle({ messageId: message.messageId, sender, text: message.text });
        }
        if (entry.reply) {
            try {
                await channel.sendText(entry.chatId, entry.reply);
            } catch (err) {
                console.warn(`[waha] balasan gagal dikirim: ${err?.response?.status ?? err?.code ?? 'error'}`);
                throw new HttpException({
                    status: 500, title: 'Internal Server Error', code: 'INTERNAL_ERROR',
                    detail: 'Balasan WhatsApp gagal dikirim.',
                });
            }
        }
        entry.reply = null;
    }

    async function deliverMessage(message, sender) {
        const now = memory.now();
        for (const [id, entry] of deliveries) {
            if (!entry.inFlight && now - entry.updatedAt > memory.ttlMs) deliveries.delete(id);
        }
        let entry = deliveries.get(message.messageId);
        if (!entry) {
            entry = { chatId: message.from, reply: undefined, inFlight: null, updatedAt: now };
            deliveries.set(message.messageId, entry);
        }
        if (entry.reply === null) return;
        entry.inFlight ??= deliver(entry, message, sender).finally(() => {
            entry.updatedAt = memory.now();
            entry.inFlight = null;
        });
        await entry.inFlight;
    }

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
            if (!message || message.session !== config.wahaSession) return res.sendStatus(200);
            const kind = chatKind(message.from);
            if (kind === 'other') return res.sendStatus(200);
            if (!message.text.trim()) return res.sendStatus(200);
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
                await deliverMessage(message, sender);
            } catch (err) {
                return next(err);
            }
            return res.sendStatus(200);
        },
    };
}
