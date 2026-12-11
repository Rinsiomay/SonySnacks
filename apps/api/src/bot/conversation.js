import { AiServiceError } from '../clients/ai-service.js';
import { HttpException } from '../exceptions/http-exception.js';
import { businessDateToday } from '../utils/business-date.js';
import { mentionsOtherDate } from './date-mention.js';
import { messageIdempotencyKey } from './idempotency-key.js';
// Inti percakapan bot, tidak bergantung kanal (Kapso sekarang, Telegram nanti).
// Alur: apps/ai-service/docs/flowchart-percakapan.md §1–2, definisi-intent.md, dan kontrak §12.
// Produk dan mitra dibaca dari PostgreSQL; stok untuk cek_stok berasal dari ai-service (§12).
// Penulisan DB hanya terjadi setelah pemilik membalas YA: penjualan lewat saleBooker (jalur FS-06)
// dan barang masuk lewat stockInBooker (jalur POST /stock-in).
export const START_REPLY = 'Halo! Ini bot Sony Snack untuk pemilik. Contoh: "stok basreng", '
    + '"ambil 5 bal basreng Mitra Dummy Toko 01", atau "masuk 20 bal basreng dari pabrik". '
    + 'Ringkasan penjualan dan barang masuk selalu dikonfirmasi dulu sebelum disimpan.';
export const OUT_OF_CONTEXT_REPLY = 'Maaf, bot ini hanya untuk cek stok, catat penjualan, dan catat barang masuk. '
    + 'Koreksi, rekap, dan laporan silakan lewat dashboard web.';
export const PROFILE_UNAVAILABLE_REPLY = 'Maaf, informasi itu belum tersedia.';
export const AI_FAILURE_REPLY = 'Layanan AI belum tersedia. Tidak ada data berubah. Coba lagi nanti, atau catat lewat web.';
export const CONFIRM_PROMPT = 'Balas YA untuk simpan atau BATAL untuk membatalkan.';
export const CANCELLED_REPLY = 'Dibatalkan. Tidak ada data berubah.';
export const DRAFT_EXPIRED_REPLY = 'Ringkasan penjualan sudah kedaluwarsa (lebih dari 10 menit). '
    + 'Tidak ada data berubah. Kirim ulang pesan penjualannya.';
export const SALE_WEB_HINT = 'Silakan catat penjualan lewat web (Catat Penjualan).';
export const SALE_UNMAPPED_REPLY = 'Nomor ini belum terikat ke akun admin, jadi penjualan tidak bisa '
    + 'dicatat lewat bot. Tidak ada data berubah. ' + SALE_WEB_HINT;
export const SALE_PREVIEW_CHANGED_REPLY = 'Harga atau stok berubah sejak ringkasan dikirim. Tidak ada data berubah. '
    + 'Kirim ulang pesan penjualannya untuk ringkasan baru, atau catat lewat web (Catat Penjualan).';
export const SALE_PREVIEW_EXPIRED_REPLY = 'Ringkasan penjualan sudah kedaluwarsa. Tidak ada data berubah. '
    + 'Kirim ulang pesan penjualannya, atau catat lewat web (Catat Penjualan).';
export const SALE_DISCOUNT_REPLY = 'Potongan harga tidak bisa dicatat lewat bot. Tidak ada data berubah. ' + SALE_WEB_HINT;
export const NO_ACTIVE_PRODUCTS_REPLY = 'Belum ada produk aktif di katalog.';
export const INVALID_QUANTITY_REPLY = 'Jumlahnya belum jelas. Tulis jumlah dalam bilangan bulat, misalnya 5.';
export const SUMMARY_HEADER = 'Ringkasan penjualan (belum disimpan):';
export const STOCK_IN_SUMMARY_HEADER = 'Ringkasan barang masuk (belum disimpan):';
export const STOCK_IN_WEB_HINT = 'Silakan catat barang masuk lewat web (Barang Masuk).';
export const STOCK_IN_EXPIRED_REPLY = 'Ringkasan barang masuk sudah kedaluwarsa (lebih dari 10 menit). '
    + 'Tidak ada data berubah. ' + STOCK_IN_WEB_HINT;
export const STOCK_IN_MULTI_REPLY = 'Barang masuk lewat bot satu produk per pesan. Tidak ada data berubah. '
    + STOCK_IN_WEB_HINT;
export const STOCK_IN_UNMAPPED_REPLY = 'Nomor ini belum terikat ke akun admin, jadi barang masuk tidak bisa '
    + 'dicatat lewat bot. Tidak ada data berubah. ' + STOCK_IN_WEB_HINT;
const MISSING_QUESTION = {
    produk: 'produk apa',
    jumlah: 'berapa jumlahnya',
    penerima: "ke siapa (atau ketik 'langsung')",
};
// Daftar kata persetujuan tetap, sama untuk penjualan dan barang masuk (kontrak §12 butir 4).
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
const otherDateReply = (businessDate) =>
    `Barang masuk lewat bot hanya untuk tanggal hari ini (${businessDate}). Tidak ada data berubah. ${STOCK_IN_WEB_HINT}`;
const saleOtherDateReply = (businessDate) =>
    `Penjualan lewat bot hanya untuk tanggal hari ini (${businessDate}). Tidak ada data berubah. ${SALE_WEB_HINT}`;
const withWebHint = (reply) => `${reply} ${STOCK_IN_WEB_HINT}`;
const PRICE_SOURCE_LABEL = { mitra: 'harga mitra', normal: 'harga normal', manual: 'harga manual' };
function normalizeAnswer(text) {
    return text.trim().toLowerCase().replace(/[.!?,\s]+$/, '');
}
// String rupiah bulat dari FS-06 ("53000", "-5000") menjadi "Rp53.000" / "-Rp5.000".
function rupiah(value) {
    const s = String(value);
    const negative = s.startsWith('-');
    const digits = (negative ? s.slice(1) : s).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return `${negative ? '-' : ''}Rp${digits}`;
}
// Pesan tulis menyebut tanggal selain business_date (kontrak §12): mentioned_date dari ai-service
// dipakai bila terisi; bila null atau absen, teks asli pemilik dipindai sebagai cadangan.
function mentionsOtherBusinessDate(result, text, businessDate) {
    if (typeof result.mentioned_date === 'string') return result.mentioned_date !== businessDate;
    return mentionsOtherDate(text, businessDate);
}
// Ringkasan dari pratinjau FS-06: harga yang dipakai, total bersih, stok sebelum → sesudah (PRD FR-16).
// Laba baru dibalas setelah tersimpan (kontrak §12 butir 3).
function formatSummary(draft) {
    const { preview } = draft;
    const lines = preview.items.map((i) => `- ${i.name} ${i.quantity} ${i.unit} × ${rupiah(i.sale_price)} `
        + `(${PRICE_SOURCE_LABEL[i.price_source]}) = ${rupiah(i.net_sales)}, `
        + `stok ${i.stock_change.before} → ${i.stock_change.after} ${i.unit}`);
    return [
        SUMMARY_HEADER,
        ...lines,
        `Penerima: ${preview.buyer.name}`,
        `Tanggal: ${preview.transaction_date}`,
        `Total bersih: ${rupiah(preview.totals.net_sales)}`,
        ...preview.warnings.map((w) => `Perhatian: ${w.message}`),
        CONFIRM_PROMPT,
    ].join('\n');
}
// Balasan setelah tersimpan (kontrak §12 butir 3): nomor transaksi, sisa stok, dan laba.
function formatSaleBooked(body) {
    const stock = body.items.map((i) => `${i.name} ${i.stock_change.after} ${i.unit}`).join(', ');
    return `Penjualan tersimpan: ${body.number}.\nSisa stok: ${stock}.\nLaba: ${rupiah(body.totals.profit)}.`;
}
// Galat FS-06 (kontrak §6) menjadi balasan sopan; tidak ada data berubah. itemNames mengikuti urutan draf.
function saleProblemReply(err, itemNames) {
    const tail = `Tidak ada data berubah. ${SALE_WEB_HINT}`;
    switch (err.code) {
        case 'PRICE_REQUIRED': {
            const names = (err.errors ?? [])
                .map((e) => itemNames[Number(String(e.path).split('/')[2])])
                .filter(Boolean);
            return `Harga jual ${names.join(', ') || 'produk ini'} belum tersedia, jadi penjualan ini tidak bisa `
                + `dicatat lewat bot. ${tail} Pilih harga manual di sana.`;
        }
        case 'STOCK_INSUFFICIENT':
            return `Stok tidak cukup: ${err.detail} ${tail}`;
        case 'PREVIEW_CHANGED':
            return SALE_PREVIEW_CHANGED_REPLY;
        case 'PREVIEW_EXPIRED':
            return SALE_PREVIEW_EXPIRED_REPLY;
        default:
            if (String(err.code).startsWith('DISCOUNT_')) return SALE_DISCOUNT_REPLY;
            return `Penjualan tidak tersimpan: ${err.detail} ${tail}`;
    }
}
function formatStockInSummary(draft) {
    const lines = draft.items.map((i) =>
        `- ${i.name} ${i.quantity} ${i.unit} (stok ${i.stock_before} → ${i.stock_after} ${i.unit})`);
    return [
        STOCK_IN_SUMMARY_HEADER,
        ...lines,
        'Sumber: pabrik',
        `Tanggal: ${draft.transaction_date}`,
        CONFIRM_PROMPT,
    ].join('\n');
}
export function createBotConversation({
    prisma, aiClient, memory, saleBooker, stockInBooker, ownerUsers = new Map(),
    today = () => businessDateToday().ymd,
}) {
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
    // Akun admin yang terikat ke nomor whitelist (kontrak §12 "Gerbang masuk"), atau null.
    async function resolveRecorder(sender) {
        const username = ownerUsers.get(sender);
        if (!username) return null;
        const user = await prisma.user.findUnique({
            where: { username },
            select: { id: true, name: true, role: true },
        });
        return user && user.role === 'admin' ? { id: user.id, name: user.name } : null;
    }
    function aiUnavailable(err) {
        console.warn(`[bot] 503 AI_UNAVAILABLE: ${err.message}`);
        return AI_FAILURE_REPLY;
    }
    // Stok dari ai-service (items[].stock, kontrak §12); nama dan satuan dari katalog PostgreSQL.
    async function answerStock(items) {
        if (items.length === 0) {
            // Daftar kosong: Express menyusun daftar ringkas semua produk aktif (definisi-intent Q-AI-5).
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
        for (const { item } of known) {
            if (!Number.isInteger(item.stock) || item.stock < 0) {
                throw new AiServiceError('stock cek_stok tidak sesuai kontrak');
            }
        }
        const parts = [];
        if (known.length > 0) {
            parts.push('Stok saat ini:\n'
                + known.map(({ item, product: p }) => `- ${p.name}: ${item.stock} ${p.unit}`).join('\n'));
        }
        if (unknown.length > 0) parts.push(unknownProductsReply(unknown));
        return parts.join('\n');
    }
    // Penjualan lewat bot (kontrak §12 butir 1–3): tanggal business_date, pratinjau dan simpan lewat FS-06.
    async function prepareSale({ messageId, sender, text, businessDate }, result) {
        // Tanggal selain business_date tidak dibukukan lewat bot.
        if (mentionsOtherBusinessDate(result, text, businessDate)) return saleOtherDateReply(businessDate);
        // Nomor harus terikat ke akun admin untuk recorded_by (kontrak §12 "Gerbang masuk").
        const recorder = await resolveRecorder(sender);
        if (!recorder) return SALE_UNMAPPED_REPLY;
        // Pesan yang sama sudah dibukukan (BSP mengirim ulang setelah restart): putar ulang hasil lama.
        const idempotencyKey = messageIdempotencyKey(messageId);
        const booked = await saleBooker.findBooked(recorder, idempotencyKey);
        if (booked) return formatSaleBooked(booked);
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
        // 6. Penerima: null berarti pembeli langsung; selain itu harus mitra aktif dengan nama sama
        // setelah trim dan tanpa beda kapital (kontrak §4, indeks partners_name_normalized_key).
        // Tidak ada tebakan, pencocokan sebagian, atau tabel alias.
        let buyer = { type: 'direct' };
        const rawPartner = (result.partner_name_raw ?? '').trim();
        if (rawPartner) {
            const [partner] = await prisma.$queryRaw`
                SELECT id, name FROM partners
                WHERE active AND lower(btrim(name)) = lower(btrim(${rawPartner})) LIMIT 1`;
            if (!partner) return partnerNotFoundReply(rawPartner);
            buyer = { type: 'partner', partner_id: partner.id, name: partner.name };
        }
        // 7. Stok kurang tidak mengubah data (PRD FR-16).
        for (const { item, product } of resolved) {
            if (item.quantity > product.stock) return insufficientStockReply(product.name, product.stock, product.unit);
        }
        // 8. Draf seperti dashboard (price_mode auto) lalu pratinjau FS-06 untuk angka ringkasan.
        const saleDraft = saleBooker.buildDraft({
            transactionDate: businessDate,
            buyer,
            items: resolved.map(({ item, product }) => ({ product_id: product.id, quantity: item.quantity })),
        });
        let preview;
        try {
            preview = await saleBooker.preview(recorder, saleDraft);
        } catch (err) {
            if (err instanceof HttpException) return saleProblemReply(err, resolved.map((r) => r.product.name));
            throw err;
        }
        const draft = memory.setDraft(sender, {
            kind: 'penjualan',
            message_id: messageId,
            idempotency_key: idempotencyKey,
            recorded_by: recorder,
            sender,
            created_at: new Date(memory.now()).toISOString(),
            transaction_date: businessDate,
            sale_draft: saleDraft,
            preview_token: preview.preview_token,
            preview,
        });
        return formatSummary(draft);
    }
    async function bookSaleDraft(sender, draft) {
        let body;
        try {
            body = await saleBooker.book(draft);
        } catch (err) {
            if (err instanceof HttpException) {
                memory.deleteDraft(sender);
                return saleProblemReply(err, draft.preview.items.map((i) => i.name));
            }
            // Galat lain: draf dibiarkan, YA berikutnya diputar ulang lewat kunci idempotensi yang sama.
            throw err;
        }
        memory.deleteDraft(sender);
        return formatSaleBooked(body);
    }
    // Barang masuk lewat bot (kontrak §12 butir 4–6, §5): satu produk per pesan, tanggal business_date.
    async function prepareStockIn({ messageId, sender, text, businessDate }, result) {
        // 1. Pesan menyebut tanggal selain business_date.
        if (mentionsOtherBusinessDate(result, text, businessDate)) return otherDateReply(businessDate);
        const resolved = await resolveItems(result.items);
        // 2. Produk tidak dikenal.
        const unknown = resolved.filter((r) => !r.product).map((r) => r.item.product_name_raw);
        if (unknown.length > 0) return withWebHint(unknownProductsReply(unknown));
        // 3. Data belum lengkap. Penerima tidak dipakai: partner_name_raw selalu null untuk intent ini.
        const missing = new Set(result.missing_fields);
        if (resolved.length === 0) missing.add('produk');
        const asks = ['produk', 'jumlah'].filter((m) => missing.has(m)).map((m) => MISSING_QUESTION[m]);
        if (asks.length > 0) return withWebHint(`Datanya belum lengkap: ${asks.join(', ')}?`);
        // 4. Satu produk per pesan (wizard satu produk §5, satu kunci per pesan §12 butir 5).
        if (resolved.length > 1) return STOCK_IN_MULTI_REPLY;
        const [{ item, product }] = resolved;
        // 5. Jumlah bilangan bulat dalam batas kolom int (kontrak §1).
        const q = item.quantity;
        if (!Number.isInteger(q) || q < 1 || q > MAX_INT) return withWebHint(INVALID_QUANTITY_REPLY);
        // 6. Satuan berbeda dari katalog.
        const unit = (item.unit ?? '').trim();
        if (unit && unit.toLowerCase() !== product.unit.toLowerCase()) {
            return withWebHint(unitMismatchReply(unit, product.name, product.unit));
        }
        // 7. Nomor harus terikat ke akun admin untuk recorded_by.
        const recorder = await resolveRecorder(sender);
        if (!recorder) return STOCK_IN_UNMAPPED_REPLY;
        const draft = memory.setDraft(sender, {
            kind: 'barang_masuk',
            message_id: messageId,
            idempotency_key: messageIdempotencyKey(messageId),
            recorded_by: recorder,
            sender,
            created_at: new Date(memory.now()).toISOString(),
            transaction_date: businessDate,
            items: [{
                product_id: product.id,
                name: product.name,
                quantity: q,
                unit: product.unit,
                stock_before: product.stock,
                stock_after: product.stock + q,
            }],
        });
        return formatStockInSummary(draft);
    }
    async function bookStockInDraft(sender, draft) {
        let body;
        try {
            body = await stockInBooker.book(draft);
        } catch (err) {
            if (err instanceof HttpException) {
                memory.deleteDraft(sender);
                return `Barang masuk tidak tersimpan: ${err.detail} Tidak ada data berubah. ${STOCK_IN_WEB_HINT}`;
            }
            // Galat lain: draf dibiarkan, YA berikutnya diputar ulang lewat kunci idempotensi yang sama.
            throw err;
        }
        memory.deleteDraft(sender);
        const [item] = body.items;
        return `Barang masuk tersimpan: ${body.number}. Stok ${item.name} sekarang ${item.stock_change.after} ${item.unit}.`;
    }
    async function answerDraft(sender, draft, text) {
        const isStockIn = draft.kind === 'barang_masuk';
        if (memory.now() > draft.expiresAt) {
            memory.deleteDraft(sender);
            return isStockIn ? STOCK_IN_EXPIRED_REPLY : DRAFT_EXPIRED_REPLY;
        }
        const answer = normalizeAnswer(text);
        if (YES_WORDS.has(answer)) {
            return isStockIn ? bookStockInDraft(sender, draft) : bookSaleDraft(sender, draft);
        }
        if (NO_WORDS.has(answer)) {
            memory.deleteDraft(sender);
            return isStockIn ? withWebHint(CANCELLED_REPLY) : CANCELLED_REPLY;
        }
        return CONFIRM_PROMPT;
    }
    return {
        // Mengembalikan teks balasan, atau null bila tidak perlu membalas.
        async handle({ messageId, sender, text }) {
            if (text.trim().toLowerCase() === '/start') return START_REPLY;
            const draft = memory.getDraft(sender);
            if (draft) return answerDraft(sender, draft, text);
            const businessDate = today();
            try {
                const result = await aiClient.interpret({ message_id: messageId, text, business_date: businessDate });
                switch (result.intent) {
                    case 'di_luar_konteks':
                        return OUT_OF_CONTEXT_REPLY;
                    case 'tanya_profil':
                        return result.answer_text || PROFILE_UNAVAILABLE_REPLY;
                    case 'cek_stok':
                        return await answerStock(result.items);
                    case 'catat_penjualan':
                        return await prepareSale({ messageId, sender, text, businessDate }, result);
                    case 'catat_barang_masuk':
                        return await prepareStockIn({ messageId, sender, text, businessDate }, result);
                    default:
                        return OUT_OF_CONTEXT_REPLY;
                }
            } catch (err) {
                // Tidak terhubung, timeout, 5xx/4xx, atau jawaban di luar kontrak (kontrak §12).
                if (err instanceof AiServiceError) return aiUnavailable(err);
                throw err;
            }
        },
    };
}
