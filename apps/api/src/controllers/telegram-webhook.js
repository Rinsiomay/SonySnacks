import { HttpException } from '../exceptions/http-exception.js';
import { loadBotConfig } from '../bot/config.js';
import { createBotMemory } from '../bot/memory.js';
import { createSaleBooker } from '../bot/sale-booker.js';
import { createStockInBooker } from '../bot/stock-in-booker.js';
import { createBotConversation } from '../bot/conversation.js';
import { createBotInterpreter } from '../bot/nlu/index.js';
import { createTelegramSender, extractTelegramMessage, verifyTelegramSecret } from '../clients/telegram.js';
import { defaultSalePreviewStore } from '../utils/sale-preview.js';

// Gerbang webhook Telegram. Percakapan, pagar, dan pembukuan sama persis dengan WhatsApp
// (bot/conversation.js); bedanya hanya verifikasi (secret token) dan whitelist (chat_id).
// Pengirim di luar whitelist tidak diteruskan ke mana pun dan tidak dibalas.
export function createTelegramWebhookController({ prisma, bot = {}, salePreviews = defaultSalePreviewStore }) {
    const config = bot.config ?? loadBotConfig();
    const memory = bot.telegramMemory ?? createBotMemory();
    const channel = bot.telegramChannel ?? createTelegramSender({ token: config.telegramToken });
    const conversation = createBotConversation({
        prisma,
        aiClient: bot.aiClient ?? createBotInterpreter({ prisma, config }),
        memory,
        saleBooker: bot.saleBooker ?? createSaleBooker({ prisma, previews: salePreviews }),
        stockInBooker: bot.stockInBooker ?? createStockInBooker({ prisma }),
        ownerUsers: config.telegramOwnerUsers ?? new Map(),
    });

    return {
        // POST /webhooks/telegram
        async receive(req, res, next) {
            if (!verifyTelegramSecret(req.get('X-Telegram-Bot-Api-Secret-Token'), config.telegramWebhookSecret)) {
                return next(new HttpException({
                    status: 403, title: 'Forbidden', code: 'FORBIDDEN', detail: 'Secret webhook tidak valid.',
                }));
            }
            const message = extractTelegramMessage(req.body);
            // Selalu 200 untuk update yang tidak diproses, supaya Telegram tidak mengirim ulang.
            if (!message || !message.text.trim()) return res.sendStatus(200);
            if (!config.telegramOwnerChats?.has(message.chatId)) {
                console.warn('[telegram] pesan ditolak: chat di luar whitelist');
                return res.sendStatus(200);
            }
            if (!memory.markSeen(message.messageId)) return res.sendStatus(200);
            try {
                const reply = await conversation.handle({
                    messageId: message.messageId, sender: message.chatId, text: message.text,
                });
                if (reply) {
                    try {
                        await channel.sendText(message.chatId, reply);
                    } catch (err) {
                        console.warn(`[telegram] balasan gagal dikirim: ${err.response?.status ?? err.code ?? 'error'}`);
                    }
                }
            } catch (err) {
                return next(err);
            }
            return res.sendStatus(200);
        },
    };
}
