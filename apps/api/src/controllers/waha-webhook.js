import { HttpException } from '../exceptions/http-exception.js';
import { loadBotConfig } from '../bot/config.js';
import { createBotMemory } from '../bot/memory.js';
import { createSaleBooker } from '../bot/sale-booker.js';
import { createStockInBooker } from '../bot/stock-in-booker.js';
import { CONFIRM_PROMPT, createBotConversation } from '../bot/conversation.js';
import { createBotInterpreter } from '../bot/nlu/index.js';
import {
    chatKind, createWahaClient, extractWahaMessage, extractWahaPollVote, phoneFromChatId, verifyWahaSignature,
} from '../clients/waha.js';
import { defaultSalePreviewStore } from '../utils/sale-preview.js';
// Gerbang webhook WAHA (jalur WhatsApp produksi, kontrak §12 "Format WAHA").
// Urutan: tanda tangan, event dan sesi, jenis chat, teks, nomor pengirim, whitelist, pengiriman.
// Event poll.vote (pilihan pada polling konfirmasi) melewati tanda tangan, sesi, dan whitelist yang sama.
// Pengirim di luar whitelist tidak diteruskan ke mana pun dan tidak dibalas.
// Tidak ada nomor, chat id, atau isi pesan yang dicatat di log.
const MEDIA_REPLY = 'Pesan ini berisi media. Tolong kirim ulang sebagai pesan teks.';
// Konfirmasi YA/BATAL lewat polling WhatsApp (pengganti tombol, yang tidak didukung engine GOWS).
// Ketik YA atau BATAL tetap berlaku; polling hanya jalan pintas untuk jawaban yang sama.
export const POLL_PROMPT = 'Pilih YA atau BATAL di polling berikut, atau ketik YA / BATAL.';
export const POLL_YES = 'YA, simpan';
export const POLL_NO = 'BATAL';
const POLL_ANSWERS = new Map([[POLL_YES, 'ya'], [POLL_NO, 'batal']]);
const POLL_NAMES = { penjualan: 'Simpan penjualan ini?', barang_masuk: 'Simpan barang masuk ini?' };
const MAX_POLLS = 500;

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
    // id pesan polling -> { sender, draftId, at }: polling mana mengonfirmasi draf yang mana.
    const polls = new Map();

    function rememberPoll(pollKey, sender, draftId) {
        const now = memory.now();
        for (const [key, poll] of polls) {
            if (now - poll.at > memory.ttlMs) polls.delete(key);
        }
        if (polls.size >= MAX_POLLS) polls.delete(polls.keys().next().value);
        polls.set(pollKey, { sender, draftId, at: now });
    }

    async function sendConfirmPoll(entry, sender) {
        const { draftId, kind } = entry.confirm;
        try {
            const pollKey = await channel.sendPoll(entry.chatId, { name: POLL_NAMES[kind], options: [POLL_YES, POLL_NO] });
            if (pollKey) rememberPoll(pollKey, sender, draftId);
        } catch (err) {
            // Ringkasan sudah terkirim dan ketik YA/BATAL tetap jalan, jadi tidak perlu retry.
            console.warn(`[waha] polling konfirmasi gagal dikirim: ${err?.response?.status ?? err?.code ?? 'error'}`);
        }
    }

    async function deliver(entry, message, sender) {
        // Setelah percakapan berhasil, retry hanya perlu mengirim ulang balasannya.
        if (entry.reply === undefined) {
            if (message.hasMedia) {
                entry.reply = MEDIA_REPLY;
            } else {
                const { reply, confirm } = await conversation.handleDetailed({
                    messageId: message.messageId, sender, text: message.text, confirmDraftId: message.confirmDraftId,
                });
                entry.confirm = confirm;
                entry.reply = confirm ? reply.slice(0, -CONFIRM_PROMPT.length) + POLL_PROMPT : reply;
            }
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
        if (entry.confirm) await sendConfirmPoll(entry, sender);
        entry.reply = null;
        entry.confirm = null;
    }

    async function deliverMessage(message, sender) {
        const now = memory.now();
        for (const [id, entry] of deliveries) {
            if (!entry.inFlight && now - entry.updatedAt > memory.ttlMs) deliveries.delete(id);
        }
        let entry = deliveries.get(message.messageId);
        if (!entry) {
            entry = { chatId: message.from, reply: undefined, confirm: null, inFlight: null, updatedAt: now };
            deliveries.set(message.messageId, entry);
        }
        if (entry.reply === null) return;
        entry.inFlight ??= deliver(entry, message, sender).finally(() => {
            entry.updatedAt = memory.now();
            entry.inFlight = null;
        });
        await entry.inFlight;
    }

    // Nomor pengirim (hanya angka) yang ada di whitelist, atau null. Penolakan dicatat tanpa nomor.
    async function whitelistedSender(from) {
        const kind = chatKind(from);
        if (kind === 'other') return null;
        const sender = kind === 'lid' ? await channel.resolveLid(from) : phoneFromChatId(from);
        if (!sender) {
            console.warn('[waha] pengirim @lid tidak bisa dipetakan ke nomor');
            return null;
        }
        if (!config.ownerNumbers.has(sender)) {
            console.warn('[waha] pesan ditolak: pengirim di luar whitelist');
            return null;
        }
        return sender;
    }

    // Pilihan polling diproses sebagai jawaban YA/BATAL yang terikat ke draf polling itu.
    async function receivePollVote(vote) {
        if (vote.session !== config.wahaSession) return;
        // Pilihan ditarik (kosong) atau lebih dari satu: tidak ada jawaban.
        if (vote.selectedOptions.length !== 1) return;
        const text = POLL_ANSWERS.get(vote.selectedOptions[0]);
        if (!text) return;
        const sender = await whitelistedSender(vote.from);
        if (!sender) return;
        const poll = polls.get(vote.pollKey);
        // Polling tak dikenal (misalnya sebelum restart) atau milik nomor lain: draf null selalu basi.
        const confirmDraftId = poll && poll.sender === sender ? poll.draftId : null;
        await deliverMessage({ messageId: vote.voteId, from: vote.from, text, hasMedia: false, confirmDraftId }, sender);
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
            const vote = extractWahaPollVote(req.body);
            if (vote) {
                try {
                    await receivePollVote(vote);
                } catch (err) {
                    return next(err);
                }
                return res.sendStatus(200);
            }
            const message = extractWahaMessage(req.body);
            if (!message || message.session !== config.wahaSession) return res.sendStatus(200);
            if (chatKind(message.from) === 'other') return res.sendStatus(200);
            if (!message.text.trim()) return res.sendStatus(200);
            try {
                const sender = await whitelistedSender(message.from);
                if (!sender) return res.sendStatus(200);
                await deliverMessage(message, sender);
            } catch (err) {
                return next(err);
            }
            return res.sendStatus(200);
        },
    };
}
