import { createHash } from 'node:crypto';
// Kunci idempotensi pembukuan lewat bot (kontrak §12 butir 2 dan 5): UUID versi 5 yang
// diturunkan dari message_id BSP, tetap untuk pesan yang sama dan sah sebagai UUID (§1).
// Namespace dan bentuk nama ditetapkan kontrak §12 "Turunan kunci idempotensi".
// Keduanya konstanta, bukan env: mengubahnya membuat pengiriman ulang tidak lagi dikenali.
export const BOT_MESSAGE_NAMESPACE = '6ba7b811-9dad-11d1-80b4-00c04fd430c8'; // RFC 9562 NameSpace_URL
const MESSAGE_NAME_PREFIX = 'urn:sonysnacks:whatsapp:message:';
// operation idempotency_requests untuk barang masuk lewat bot. Berbeda dari 'stock-in' milik
// POST /stock-in, jadi kunci bot dan web tidak pernah berbagi baris (titik terbuka C).
export const BOT_STOCK_IN_OPERATION = 'stock-in:whatsapp';
// operation untuk penjualan lewat bot (kontrak §12), berbeda dari 'sales' milik POST /sales.
export const BOT_SALE_OPERATION = 'sales:whatsapp';
export function uuidv5(namespace, name) {
    const ns = Buffer.from(namespace.replace(/-/g, ''), 'hex');
    const b = createHash('sha1').update(ns).update(Buffer.from(name, 'utf8')).digest().subarray(0, 16);
    b[6] = (b[6] & 0x0f) | 0x50;
    b[8] = (b[8] & 0x3f) | 0x80;
    const hex = b.toString('hex');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
export function messageIdempotencyKey(messageId) {
    return uuidv5(BOT_MESSAGE_NAMESPACE, MESSAGE_NAME_PREFIX + messageId);
}
