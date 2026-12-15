import { createHmac, timingSafeEqual } from 'node:crypto';
import axios from 'axios';
import Joi from 'joi';
import { digitsOnly } from '../bot/config.js';
// Bagian khusus kanal WAHA (WhatsApp produksi, kontrak §12 "Format WAHA"): verifikasi tanda tangan,
// baca payload, kirim balasan, dan petakan chat id @lid ke nomor telepon.
// X-Webhook-Hmac = HMAC-SHA512 heksadesimal (128 karakter) atas body mentah dengan kunci bersama.
const HEX_SHA512 = /^[0-9a-f]{128}$/;
export function verifyWahaSignature(rawBody, signature, secret) {
    if (!secret || typeof secret !== 'string') return false;
    if (!signature || typeof signature !== 'string') return false;
    if (!Buffer.isBuffer(rawBody)) return false;
    const given = signature.trim().toLowerCase();
    if (!HEX_SHA512.test(given)) return false;
    const expected = createHmac('sha512', secret).update(rawBody).digest();
    return timingSafeEqual(Buffer.from(given, 'hex'), expected);
}
const envelopeSchema = Joi.object({
    event: Joi.string().required(),
    session: Joi.string().required(),
    payload: Joi.object({
        id: Joi.string().min(1).required(),
        from: Joi.string().required(),
        body: Joi.string().allow('', null),
        fromMe: Joi.boolean(),
        hasMedia: Joi.boolean(),
    }).unknown(true).required(),
}).unknown(true);
// Hanya event `message` dari orang lain. Selain itu null.
export function extractWahaMessage(body) {
    const { error, value } = envelopeSchema.validate(body);
    if (error || value.event !== 'message' || value.payload.fromMe) return null;
    const { id, from, body: text, hasMedia } = value.payload;
    return { session: value.session, messageId: id, from, text: text ?? '', hasMedia: Boolean(hasMedia) };
}
// 'c.us' = bentuk nomor telepon, 'lid' = id tersamar WhatsApp, 'other' = grup, status, saluran, dst.
export function chatKind(from) {
    const m = /^[^@\s]+@(c\.us|lid)$/.exec(String(from));
    return m ? m[1] : 'other';
}
export function phoneFromChatId(from) {
    return chatKind(from) === 'c.us' ? digitsOnly(String(from).split('@')[0]) : '';
}
export function createWahaClient({ baseURL, apiKey, session = 'default', timeout = 10000, cacheSize = 500 }) {
    const http = axios.create({ baseURL, timeout });
    const headers = { 'X-Api-Key': apiKey };
    const lidCache = new Map();
    return {
        async sendText(chatId, text) {
            await http.post('/api/sendText', { session, chatId, text }, { headers });
        },
        // Nomor (hanya angka) untuk id @lid, atau null. Tidak pernah melempar galat.
        async resolveLid(lid) {
            if (lidCache.has(lid)) return lidCache.get(lid);
            try {
                const res = await http.get(`/api/${encodeURIComponent(session)}/lids/${encodeURIComponent(lid)}`,
                    { headers, timeout: Math.min(timeout, 5000) });
                const pn = res.data?.pn;
                const number = typeof pn === 'string' ? phoneFromChatId(pn) : '';
                if (!number) return null; // jangan simpan: WAHA bisa belajar nomornya kemudian
                if (lidCache.size >= cacheSize) lidCache.delete(lidCache.keys().next().value);
                lidCache.set(lid, number);
                return number;
            } catch {
                return null;
            }
        },
    };
}
