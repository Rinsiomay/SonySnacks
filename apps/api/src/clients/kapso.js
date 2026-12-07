import { createHmac, timingSafeEqual } from 'node:crypto';
import axios from 'axios';
import Joi from 'joi';
import { digitsOnly } from '../bot/config.js';

// Bagian khusus kanal Kapso (BSP resmi WhatsApp): verifikasi tanda tangan, baca payload,
// kirim balasan. Format mengikuti dokumentasi publik Kapso (docs.kapso.ai, webhooks).

// X-Webhook-Signature = HMAC-SHA256 hex atas body mentah dengan secret webhook.
export function verifyKapsoSignature(rawBody, signature, secret) {
    if (!secret || typeof secret !== 'string') return false;
    if (!signature || typeof signature !== 'string') return false;
    if (!Buffer.isBuffer(rawBody)) return false;
    const expected = Buffer.from(createHmac('sha256', secret).update(rawBody).digest('hex'), 'utf8');
    const given = Buffer.from(signature.trim().toLowerCase(), 'utf8');
    if (given.length !== expected.length) return false;
    return timingSafeEqual(given, expected);
}

const inboundSchema = Joi.object({
    message: Joi.object({
        id: Joi.string().min(1).required(),
        type: Joi.string().min(1).required(),
        from: Joi.string().allow(''),
        text: Joi.object({ body: Joi.string().allow('') }).unknown(true),
        kapso: Joi.object({ direction: Joi.string() }).unknown(true),
    }).unknown(true).required(),
    conversation: Joi.object({ phone_number: Joi.string().allow('') }).unknown(true),
}).unknown(true);

// Payload tunggal { message, conversation, phone_number_id } atau batch { batch: true, data: [...] }.
// Entri yang bentuknya tidak valid atau bukan pesan masuk dibuang.
export function extractInboundMessages(body) {
    const entries = body && body.batch === true && Array.isArray(body.data) ? body.data : [body];
    const result = [];
    for (const entry of entries) {
        const { error, value } = inboundSchema.validate(entry);
        if (error) continue;
        const { message, conversation } = value;
        const direction = message.kapso?.direction;
        if (direction !== undefined && direction !== 'inbound') continue;
        result.push({
            messageId: message.id,
            sender: digitsOnly(message.from || conversation?.phone_number),
            type: message.type,
            text: message.text?.body ?? '',
        });
    }
    return result;
}

export function createKapsoSender({ baseURL, apiKey, phoneNumberId, timeout = 10000 }) {
    const http = axios.create({ baseURL, timeout });
    return {
        async sendText(to, body) {
            await http.post(`${phoneNumberId}/messages`,
                { messaging_product: 'whatsapp', to, type: 'text', text: { body } },
                { headers: { 'X-API-Key': apiKey } });
        },
    };
}
