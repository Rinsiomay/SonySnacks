import { AiServiceError } from '../clients/ai-service.js';
import { businessDateToday } from '../utils/business-date.js';

// Inti percakapan bot, tidak bergantung kanal (Kapso sekarang, Telegram nanti).
// Alur: apps/ai-service/docs/flowchart-percakapan.md §1–2 dan definisi-intent.md.
// Data stok, produk, dan mitra selalu dibaca dari PostgreSQL. Tidak ada penulisan DB di sini.

export const START_REPLY = 'Halo! Ini bot Sony Snack untuk pemilik. Contoh: "stok basreng" atau '
    + '"ambil 5 bal basreng Mitra Dummy Toko 01". Ringkasan penjualan selalu dikonfirmasi dulu sebelum disimpan.';
export const OUT_OF_CONTEXT_REPLY = 'Maaf, bot ini hanya untuk cek stok dan catat penjualan. '
    + 'Barang masuk, koreksi, rekap, dan laporan silakan lewat dashboard web.';
export const PROFILE_UNAVAILABLE_REPLY = 'Maaf, informasi itu belum tersedia.';
export const AI_FAILURE_REPLY = 'Bot sedang gangguan membaca pesan. Coba lagi, atau catat lewat web.';
export const CONFIRM_PROMPT = 'Balas YA untuk simpan atau BATAL untuk membatalkan.';
export const CANCELLED_REPLY = 'Dibatalkan. Tidak ada data berubah.';
export const DRAFT_EXPIRED_REPLY = 'Ringkasan penjualan sudah kedaluwarsa (lebih dari 10 menit). '
    + 'Tidak ada data berubah. Kirim ulang pesan penjualannya.';
export const SALE_NOT_CONNECTED = 'Simpan lewat bot belum aktif, tidak ada data yang tersimpan. '
    + 'Silakan catat penjualan ini lewat web (Catat Penjualan).';
export const NO_ACTIVE_PRODUCTS_REPLY = 'Belum ada produk aktif di katalog.';
export const INVALID_QUANTITY_REPLY = 'Jumlahnya belum jelas. Tulis jumlah dalam bilangan bulat, misalnya 5.';
export const SUMMARY_HEADER = 'Ringkasan penjualan (belum disimpan):';
export const SUMMARY_NO_PRICE = 'Harga dan total belum bisa dihitung lewat bot.';

const MISSING_QUESTION = {
    produk: 'produk apa',
    jumlah: 'berapa jumlahnya',
    penerima: "ke siapa (atau ketik 'langsung')",
};

const YES_WORDS = new Set(['ya', 'y', 'ok', 'oke', 'setuju', 'simpan']);
const NO_WORDS = new Set(['tidak', 'batal', 'gak', 'nggak']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_INT = 2147483647;

const unknownProductsReply = (names) =>
    `Produk tidak dikenal: ${names.join(', ')}. Tolong sebutkan nama yang ada di katalog.`;
const duplicateProductReply = (name) =>
    `Produk ${name} disebut lebih dari sekali. Kirim ulang dengan satu baris per produk.`;
const unitMismatchReply = (unit, name, catalogUnit) =>
    `Satuan "${unit}" untuk ${name} tidak sesuai katalog (${catalogUnit}). Kirim ulang dengan satuan ${catalogUnit}.`;
const partnerNotFoundReply = (raw) =>
    `Mitra "${raw}" tidak ditemukan. Kirim ulang dengan nama mitra yang terdaftar, atau tulis 'langsung' untuk pembeli langsung.`;
const insufficientStockReply = (name, stock, unit) =>
    `Stok ${name} tinggal ${stock} ${unit}. Tidak ada data berubah.`;

function normalizeAnswer(text) {
    return text.trim().toLowerCase().replace(/[.!?,\s]+$/, '');
}

function formatSummary(draft) {
    const lines = draft.items.map((i) => `- ${i.name} ${i.quantity} ${i.unit} (stok sekarang ${i.stock} ${i.unit})`);
    const recipient = draft.buyer.type === 'partner' ? draft.buyer.name : 'Pembeli langsung';
    return [
        SUMMARY_HEADER,
        ...lines,
        `Penerima: ${recipient}`,
        `Tanggal: ${draft.transaction_date}`,
        SUMMARY_NO_PRICE,
        CONFIRM_PROMPT,
    ].join('\n');
}

export function createBotConversation({ prisma, aiClient, memory, saleBooker, today = () => businessDateToday().ymd }) {
    // Cocokkan item dari ai-service dengan produk aktif di PostgreSQL berdasarkan product_id.
    async function resolveItems(items) {
        const ids = items
            .filter((i) => i.matched && typeof i.product_id === 'string' && UUID_RE.test(i.product_id))
            .map((i) => i.product_id);
        const rows = ids.length === 0 ? [] : await prisma.product.findMany({
            where: { id: { in: ids }, active: true },
            select: { id: true, name: true, unit: true, stock: true },
        });
        const byId = new Map(rows.map((r) => [r.id, r]));
        return items.map((item) => ({
            item,
            product: item.matched && byId.has(item.product_id) ? byId.get(item.product_id) : null,
        }));
    }

    async function answerStock(items) {
        if (items.length === 0) {
            const rows = await prisma.product.findMany({
                where: { active: true },
                select: { name: true, unit: true, stock: true },
                orderBy: [{ name: 'asc' }, { id: 'asc' }],
            });
            if (rows.length === 0) return NO_ACTIVE_PRODUCTS_REPLY;
            return 'Stok saat ini:\n' + rows.map((r) => `- ${r.name}: ${r.stock} ${r.unit}`).join('\n');
        }
        const resolved = await resolveItems(items);
        const known = resolved.filter((r) => r.product);
        const unknown = resolved.filter((r) => !r.product).map((r) => r.item.product_name_raw);
        const parts = [];
        if (known.length > 0) {
            parts.push('Stok saat ini:\n'
                + known.map(({ product: p }) => `- ${p.name}: ${p.stock} ${p.unit}`).join('\n'));
        }
        if (unknown.length > 0) parts.push(unknownProductsReply(unknown));
        return parts.join('\n');
    }

    async function prepareSale({ messageId, sender }, result) {
        const resolved = await resolveItems(result.items);

        // 1. Produk tidak dikenal.
        const unknown = resolved.filter((r) => !r.product).map((r) => r.item.product_name_raw);
        if (unknown.length > 0) return unknownProductsReply(unknown);

        // 2. Data belum lengkap.
        const missing = new Set(result.missing_fields);
        if (resolved.length === 0) missing.add('produk');
        if (missing.size > 0) {
            const asks = ['produk', 'jumlah', 'penerima'].filter((m) => missing.has(m)).map((m) => MISSING_QUESTION[m]);
            return `Datanya belum lengkap: ${asks.join(', ')}?`;
        }

        // 3. Jumlah bilangan bulat dalam batas kolom int (kontrak §1).
        for (const { item } of resolved) {
            const q = item.quantity;
            if (!Number.isInteger(q) || q < 1 || q > MAX_INT) return INVALID_QUANTITY_REPLY;
        }

        // 4. Produk yang sama disebut dua kali.
        const seenIds = new Set();
        for (const { product } of resolved) {
            if (seenIds.has(product.id)) return duplicateProductReply(product.name);
            seenIds.add(product.id);
        }

        // 5. Satuan berbeda dari katalog.
        for (const { item, product } of resolved) {
            const unit = (item.unit ?? '').trim();
            if (unit && unit.toLowerCase() !== product.unit.toLowerCase()) {
                return unitMismatchReply(unit, product.name, product.unit);
            }
        }

        // 6. Penerima: null berarti pembeli langsung; selain itu harus mitra aktif dengan nama sama persis.
        let buyer = { type: 'direct' };
        const rawPartner = (result.partner_name_raw ?? '').trim();
        if (rawPartner) {
            const partner = await prisma.partner.findFirst({
                where: { active: true, name: { equals: rawPartner, mode: 'insensitive' } },
                select: { id: true, name: true },
            });
            if (!partner) return partnerNotFoundReply(rawPartner);
            buyer = { type: 'partner', partner_id: partner.id, name: partner.name };
        }

        // 7. Stok kurang tidak mengubah data (PRD FR-16).
        for (const { item, product } of resolved) {
            if (item.quantity > product.stock) return insufficientStockReply(product.name, product.stock, product.unit);
        }

        const draft = memory.setDraft(sender, {
            message_id: messageId,
            sender,
            created_at: new Date(memory.now()).toISOString(),
            transaction_date: today(),
            buyer,
            items: resolved.map(({ item, product }) => ({
                product_id: product.id,
                name: product.name,
                quantity: item.quantity,
                unit: product.unit,
                stock: product.stock,
            })),
            price_mode: 'auto',
        });
        return formatSummary(draft);
    }

    async function answerDraft(sender, draft, text) {
        if (memory.now() > draft.expiresAt) {
            memory.deleteDraft(sender);
            return DRAFT_EXPIRED_REPLY;
        }
        const answer = normalizeAnswer(text);
        if (YES_WORDS.has(answer)) {
            const result = await saleBooker.book(draft);
            memory.deleteDraft(sender);
            return result.booked ? result.reply : SALE_NOT_CONNECTED;
        }
        if (NO_WORDS.has(answer)) {
            memory.deleteDraft(sender);
            return CANCELLED_REPLY;
        }
        return CONFIRM_PROMPT;
    }

    return {
        // Mengembalikan teks balasan, atau null bila tidak perlu membalas.
        async handle({ messageId, sender, text }) {
            if (text.trim().toLowerCase() === '/start') return START_REPLY;

            const draft = memory.getDraft(sender);
            if (draft) return answerDraft(sender, draft, text);

            let result;
            try {
                result = await aiClient.interpret({ message_id: messageId, text, business_date: today() });
            } catch (err) {
                if (err instanceof AiServiceError) {
                    console.warn(`[bot] ai-service gagal: ${err.message}`);
                    return AI_FAILURE_REPLY;
                }
                throw err;
            }

            switch (result.intent) {
                case 'di_luar_konteks':
                    return OUT_OF_CONTEXT_REPLY;
                case 'tanya_profil':
                    return result.answer_text || PROFILE_UNAVAILABLE_REPLY;
                case 'cek_stok':
                    return answerStock(result.items);
                case 'catat_penjualan':
                    return prepareSale({ messageId, sender }, result);
                default:
                    return OUT_OF_CONTEXT_REPLY;
            }
        },
    };
}
