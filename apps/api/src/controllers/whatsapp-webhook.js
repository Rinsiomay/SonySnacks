import { HttpException } from '../exceptions/http-exception.js';
import { loadBotConfig } from '../bot/config.js';
import { createBotMemory } from '../bot/memory.js';
import { createSaleBooker } from '../bot/sale-booker.js';
import { createStockInBooker } from '../bot/stock-in-booker.js';
import { createBotConversation } from '../bot/conversation.js';
import { createAiServiceClient } from '../clients/ai-service.js';
import { createKapsoSender, extractInboundMessages, verifyKapsoSignature } from '../clients/kapso.js';
import { defaultSalePreviewStore } from '../utils/sale-preview.js';

const MESSAGE_RECEIVED = 'whatsapp.message.received';

// Gerbang webhook WhatsApp lewat Kapso (FS-08, kontrak §12).
// Urutan: tanda tangan, jenis event, bentuk payload, whitelist pemilik, pesan ganda, lalu percakapan.
// Pengirim di luar whitelist tidak diteruskan ke mana pun dan tidak dibalas.
export function createWhatsappWebhookController({ prisma, bot = {}, salePreviews = defaultSalePreviewStore }) {
    const config = bot.config ?? loadBotConfig();
    const memory = bot.memory ?? createBotMemory();
    const aiClient = bot.aiClient ?? createAiServiceClient({
        baseURL: config.aiServiceUrl,
        timeout: config.aiTimeoutMs,
        internalKey: config.aiInternalKey,
    });
    const channel = bot.channel ?? createKapsoSender({
        baseURL: config.kapsoBaseUrl,
        apiKey: config.kapsoApiKey,
        phoneNumberId: config.kapsoPhoneNumberId,
    });
    const saleBooker = bot.saleBooker ?? createSaleBooker({ prisma, previews: salePreviews });
    const stockInBooker = bot.stockInBooker ?? createStockInBooker({ prisma });
    const conversation = bot.conversation ?? createBotConversation({
        prisma, aiClient, memory, saleBooker, stockInBooker, ownerUsers: config.ownerUsers ?? new Map(),
    });

    return {
        // POST /webhooks/whatsapp
        async receive(req, res, next) {
            if (!verifyKapsoSignature(req.rawBody, req.get('X-Webhook-Signature'), config.webhookSecret)) {
                return next(new HttpException({
                    status: 403,
                    title: 'Forbidden',
                    code: 'FORBIDDEN',
                    detail: 'Tanda tangan webhook tidak valid.',
                }));
            }
            // Event lain tetap dijawab 200 supaya Kapso tidak mengirim ulang.
            if (req.get('X-Webhook-Event') !== MESSAGE_RECEIVED) return res.sendStatus(200);

            try {
                for (const message of extractInboundMessages(req.body)) {
                    if (!message.sender || !config.ownerNumbers.has(message.sender)) {
                        console.warn('[webhook] pesan ditolak: pengirim di luar whitelist');
                        continue;
                    }
                    if (!memory.markSeen(message.messageId)) continue;
                    if (message.type !== 'text' || !message.text.trim()) continue;

                    const reply = await conversation.handle({
                        messageId: message.messageId,
                        sender: message.sender,
                        text: message.text,
                    });
                    if (!reply) continue;
                    try {
                        await channel.sendText(message.sender, reply);
                    } catch (err) {
                        console.warn(`[webhook] balasan gagal dikirim: ${err.response?.status ?? err.code ?? 'error'}`);
                    }
                }
            } catch (err) {
                return next(err);
            }
            return res.sendStatus(200);
        },
    };
}
