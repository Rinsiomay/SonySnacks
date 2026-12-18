import { AiServiceError } from '../clients/ai-service.js';
import { HttpException } from '../exceptions/http-exception.js';
import { businessDateToday } from '../utils/business-date.js';
import { summarizeSales } from '../utils/sales-summary.js';
import { mentionsOtherDate } from './date-mention.js';
import { messageIdempotencyKey } from './idempotency-key.js';
import { mentionedRecipients } from './recipients.js';
import { isPricingScopeAnswer, mentionsSalePricing, parseSalePricing } from './sale-pricing.js';
// Inti percakapan bot, tidak bergantung kanal (Kapso sekarang, Telegram nanti).
// Alur: apps/ai-service/docs/flowchart-percakapan.md §1–2, definisi-intent.md, dan kontrak §12.
// Produk dan mitra dibaca dari PostgreSQL; stok untuk cek_stok berasal dari ai-service (§12).
// Penulisan DB hanya terjadi setelah pemilik membalas YA: penjualan lewat saleBooker (jalur FS-06)
// dan barang masuk lewat stockInBooker (jalur POST /stock-in).
export const START_REPLY = 'Halo! Ini bot Sony Snack untuk pemilik. Contoh: "stok basreng", '
    + '"ambil 5 bal basreng Mitra Dummy Toko 01", "masuk 20 bal basreng dari pabrik", atau "laba minggu ini". '
    + 'Ringkasan penjualan dan barang masuk selalu dikonfirmasi dulu sebelum disimpan.';
// Jawaban untuk salam, "kamu siapa", dan "bisa apa" (tool bantuan).
export const HELP_REPLY = [
    'Halo! Saya bot gudang Sony Snack. Yang bisa saya bantu:',
    '- Cek stok: "stok basreng", "sisa apa aja"',
    '- Catat penjualan: "ambil 5 bal basreng buat Mitra Dummy Toko 01"',
    '- Catat barang masuk: "masuk 20 bal basreng dan 5 pak kacang atom dari pabrik"',
    '- Rekap penjualan: "laba hari ini", "Toko 01 bulan ini ambil kerupuk berapa"',
    '- Daftar mitra: "ada mitra apa aja"',
    'Pencatatan selalu saya ringkas dulu dan baru disimpan setelah kamu balas YA.',
].join('\n');
export const OUT_OF_CONTEXT_REPLY = 'Maaf, bot ini untuk cek stok, catat penjualan, catat barang masuk, dan rekap '
    + 'penjualan (jumlah terjual, omzet, laba). Koreksi, perkiraan, dan laporan lain silakan lewat dashboard web.';
export const PERIOD_UNCLEAR_REPLY = 'Periodenya belum jelas. Contoh: "hari ini", "kemarin", "minggu lalu", '
    + '"bulan ini", "tgl 1-10", atau "november".';
export const PROFILE_UNAVAILABLE_REPLY = 'Maaf, informasi itu belum tersedia.';
export const AI_FAILURE_REPLY = 'Layanan AI belum tersedia. Tidak ada data berubah. Coba lagi nanti, atau catat lewat web.';
export const CONFIRM_PROMPT = 'Balas YA untuk simpan atau BATAL untuk membatalkan.';
export const CANCELLED_REPLY = 'Dibatalkan. Tidak ada data berubah.';
// Pilihan pada polling konfirmasi yang ringkasannya sudah diganti, disimpan, dibatalkan, atau kedaluwarsa.
export const POLL_STALE_REPLY = 'Polling itu sudah tidak berlaku, jadi tidak ada data berubah. '
    + 'Pakai polling atau balasan untuk ringkasan terbaru.';
export const DRAFT_EXPIRED_REPLY = 'Ringkasan penjualan sudah kedaluwarsa (lebih dari 10 menit). '
    + 'Tidak ada data berubah. Kirim ulang pesan penjualannya.';
export const SALE_WEB_HINT = 'Silakan catat penjualan lewat web (Catat Penjualan).';
export const SALE_UNMAPPED_REPLY = 'Nomor ini belum terikat ke akun admin, jadi penjualan tidak bisa '
    + 'dicatat lewat bot. Tidak ada data berubah. ' + SALE_WEB_HINT;
export const SALE_PREVIEW_CHANGED_REPLY = 'Harga atau stok berubah sejak ringkasan dikirim. Tidak ada data berubah. '
    + 'Kirim ulang pesan penjualannya untuk ringkasan baru, atau catat lewat web (Catat Penjualan).';
export const SALE_PREVIEW_EXPIRED_REPLY = 'Ringkasan penjualan sudah kedaluwarsa. Tidak ada data berubah. '
    + 'Kirim ulang pesan penjualannya, atau catat lewat web (Catat Penjualan).';
export const SALE_DISCOUNT_REPLY = 'Potongan melebihi nilai yang bisa dipotong. Tidak ada data berubah. '
    + 'Kirim ulang penjualan dengan potongan yang sudah diperbaiki, atau catat lewat web (Catat Penjualan).';
export const NO_ACTIVE_PRODUCTS_REPLY = 'Belum ada produk aktif di katalog.';
export const INVALID_QUANTITY_REPLY = 'Jumlahnya belum jelas. Tulis jumlah dalam bilangan bulat, misalnya 5.';
export const SUMMARY_HEADER = 'Ringkasan penjualan (belum disimpan):';
export const STOCK_IN_SUMMARY_HEADER = 'Ringkasan barang masuk (belum disimpan):';
export const STOCK_IN_WEB_HINT = 'Silakan catat barang masuk lewat web (Barang Masuk).';
export const STOCK_IN_EXPIRED_REPLY = 'Ringkasan barang masuk sudah kedaluwarsa (lebih dari 10 menit). '
    + 'Tidak ada data berubah. ' + STOCK_IN_WEB_HINT;
export const STOCK_IN_UNMAPPED_REPLY = 'Nomor ini belum terikat ke akun admin, jadi barang masuk tidak bisa '
    + 'dicatat lewat bot. Tidak ada data berubah. ' + STOCK_IN_WEB_HINT;
const MISSING_QUESTION = {
    produk: 'produk apa',
    jumlah: 'berapa jumlahnya',
    penerima: "ke siapa (atau ketik 'langsung')",
};
// Daftar kata persetujuan tetap, sama untuk penjualan dan barang masuk (kontrak §12 butir 4).
const CONFIRMABLE_KINDS = new Set(['penjualan', 'barang_masuk']);
const YES_WORDS = new Set(['ya', 'y', 'ok', 'oke', 'setuju', 'simpan']);
const NO_WORDS = new Set(['tidak', 'batal', 'gak', 'nggak']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_INT = 2147483647;
// Satuan kemasan yang tidak dipakai katalog. Penerjemah hanya mengenal satuan katalog dan mengosongkan yang lain,
// jadi "20 dus basreng" akan terbaca 20 bal bila teks aslinya tidak diperiksa.
const FOREIGN_UNIT_RE = new RegExp('(?:\\d|\\b(?:satu|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|sepuluh|sebelas|belas|puluh|ratus)|\\bse)'
    + '\\s*(dus|dos|kardus|karton|box|karung|sak|kg|kilo|gram|lusin|kodi|renceng|pcs|biji|bungkus|bks|ikat|kaleng|botol)\\b', 'i');
const unknownProductsReply = (names) =>
    `Produk tidak dikenal: ${names.join(', ')}. Tolong sebutkan nama yang ada di katalog.`;
const duplicateProductReply = (name) =>
    `Produk ${name} disebut lebih dari sekali. Kirim ulang dengan satu baris per produk.`;
const unitMismatchReply = (unit, name, catalogUnit) =>
    `Satuan "${unit}" untuk ${name} tidak sesuai katalog (${catalogUnit}). Kirim ulang dengan satuan ${catalogUnit}.`;
const foreignUnitReply = (unit) =>
    `Satuan "${unit}" tidak ada di katalog. Kirim ulang dengan satuan produknya (bal, pak, atau toples).`;
const invalidQuantityReply = (names) =>
    `Jumlah ${names.join(', ')} belum jelas. Tulis jumlah dalam bilangan bulat, misalnya 5.`;
const partnerNotFoundReply = (raw, names = []) => `Mitra "${raw}" tidak ditemukan. `
    + (names.length ? `Mitra terdaftar: ${names.join(', ')}. ` : '')
    + `Kirim ulang dengan nama mitra yang terdaftar, atau tulis 'langsung' untuk pembeli langsung.`;
const insufficientStockReply = (name, stock, unit) =>
    `Stok ${name} tinggal ${stock} ${unit}. Tidak ada data berubah.`;
const otherDateReply = (businessDate) =>
    `Barang masuk lewat bot hanya untuk tanggal hari ini (${businessDate}). Tidak ada data berubah. ${STOCK_IN_WEB_HINT}`;
const saleOtherDateReply = (businessDate) =>
    `Penjualan lewat bot hanya untuk tanggal hari ini (${businessDate}). Tidak ada data berubah. ${SALE_WEB_HINT}`;
const withWebHint = (reply) => `${reply} ${STOCK_IN_WEB_HINT}`;
const PRICE_SOURCE_LABEL = { mitra: 'harga mitra', normal: 'harga normal', manual: 'harga manual' };
const PRICE_QUESTIONS = {
    scope: 'Potongannya untuk total transaksi, satu produk, atau per satuan (misalnya per bal)?',
    price_unit: 'Harga khususnya per satuan apa, misalnya per bal?',
    format: 'Berapa harga atau potongannya, dan berlaku untuk produk atau total yang mana?',
};
const RESEND_PRICED_SALE = 'Tolong kirim ulang pesan penjualan lengkap dengan rincian itu, '
    + 'atau balas BATAL. Belum ada penjualan yang siap disimpan.';
const PRICING_REPLACED_NOTE = 'Rincian harga sebelumnya diabaikan. Pesan ini diproses sebagai penjualan baru.';
export const MIXED_RECIPIENTS_REPLY = 'Satu transaksi hanya untuk satu penerima, tetapi pesan ini menyebut lebih dari satu. '
    + 'Kirim dua pesan terpisah, satu pesan untuk tiap penerima. Tidak ada data berubah.';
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
    const lines = preview.items.map((i) => {
        const stock = `stok ${i.stock_change.before} → ${i.stock_change.after} ${i.unit}`;
        const basePrice = `- ${i.name} ${i.quantity} ${i.unit} × ${rupiah(i.sale_price)}`;
        if (!draft.normal_prices) {
            return `${basePrice} (${PRICE_SOURCE_LABEL[i.price_source]}) = ${rupiah(i.net_sales)}, ${stock}`;
        }
        const normal = draft.normal_prices[i.product_id];
        const specialSaving = i.price_source === 'manual' && normal != null
            ? (BigInt(normal) - BigInt(i.sale_price)) * BigInt(i.quantity) : 0n;
        return [
            `${basePrice} (${i.price_source === 'manual' ? 'harga khusus' : PRICE_SOURCE_LABEL[i.price_source]}), ${stock}`,
            `  Harga normal katalog ${normal == null ? 'belum tersedia' : rupiah(normal) + ' per ' + i.unit}`,
            ...(specialSaving > 0n ? [`  Potongan dari harga normal ${rupiah(specialSaving)}`] : []),
            `  Potongan item ${rupiah(i.item_discount)}, bagian potongan transaksi ${rupiah(i.allocated_transaction_discount)}`,
            `  Tercatat ${rupiah(i.net_sales)}`,
        ].join('\n');
    });
    return [
        SUMMARY_HEADER,
        ...lines,
        `Penerima: ${preview.buyer.name}`,
        `Tanggal: ${preview.transaction_date}`,
        ...(draft.normal_prices ? [
            `Subtotal sebelum potongan ${rupiah(preview.totals.gross_sales)}`,
            `Potongan item ${rupiah(preview.totals.item_discount)}`,
            `Potongan transaksi ${rupiah(preview.totals.transaction_discount)}`,
        ] : []),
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
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
function formatDay(ymd) {
    const [y, m, d] = ymd.split('-').map(Number);
    return `${d} ${MONTH_SHORT[m - 1]} ${y}`;
}
function formatPeriod({ from, to }) {
    return from === to ? formatDay(from) : `${formatDay(from)} s.d. ${formatDay(to)}`;
}
// Balasan rekap dari summarizeSales (rumus yang sama dengan GET /dashboard/overview); angka dari DB, kalimat dari template.
function formatSalesSummary({ period, partnerName, summary }) {
    const scope = partnerName ? ` untuk ${partnerName}` : '';
    if (summary.transactionCount === 0) return `Belum ada penjualan${scope} pada ${formatPeriod(period)}.`;
    // Tanpa nama toko: dipecah per toko lalu total semua toko.
    if (!partnerName && summary.partners.length > 1) {
        const blocks = summary.partners.map((p) => [
            `${p.name} (${p.transactionCount} transaksi): omzet ${rupiah(p.netSales)}, laba ${rupiah(p.profit)}`,
            ...p.products.map((i) => `  - ${i.name} ${i.quantity} ${i.unit}`),
        ].join('\n'));
        return [
            `Rekap penjualan semua toko, ${formatPeriod(period)}:`,
            ...blocks,
            `Total ${summary.transactionCount} transaksi: `
                + summary.products.map((i) => `${i.name} ${i.quantity} ${i.unit}`).join(', ')
                + `. Omzet ${rupiah(summary.netSales)}, laba ${rupiah(summary.profit)}.`,
        ].join('\n');
    }
    const lines = summary.products.map((p) => `- ${p.name}: ${p.quantity} ${p.unit}, `
        + `omzet ${rupiah(p.net_sales)}, laba ${rupiah(p.net_sales - p.cost_of_goods)}`);
    return [
        `Rekap penjualan${scope}, ${formatPeriod(period)}:`,
        ...lines,
        `Total ${summary.transactionCount} transaksi: omzet ${rupiah(summary.netSales)}, laba ${rupiah(summary.profit)}.`,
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
            select: { id: true, name: true, unit: true, stock: true, normalSalePrice: true },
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
    // Hanya nama dan jenis mitra aktif; kontak dan data identitas tidak pernah dibagikan lewat bot.
    async function activePartners() {
        return prisma.partner.findMany({
            where: { active: true }, select: { name: true, type: true }, orderBy: [{ name: 'asc' }],
        });
    }
    async function answerPartners() {
        const rows = await activePartners();
        if (rows.length === 0) return 'Belum ada mitra aktif.';
        return 'Mitra aktif:\n' + rows.map((p) => `- ${p.name} (${p.type})`).join('\n');
    }
    // Rekap penjualan (tanya_ringkasan): parameter dari penerjemah, angka dari summarizeSales.
    async function answerSummary(result) {
        if (!result.period) return PERIOD_UNCLEAR_REPLY;
        const unknown = result.items.filter((i) => !i.matched).map((i) => i.product_name_raw);
        if (unknown.length > 0) return unknownProductsReply(unknown);
        let partner = null;
        const rawPartner = (result.partner_name_raw ?? '').trim();
        if (rawPartner) {
            [partner] = await prisma.$queryRaw`
                SELECT id, name FROM partners WHERE lower(btrim(name)) = lower(btrim(${rawPartner})) LIMIT 1`;
            if (!partner) {
                return `Mitra "${rawPartner}" tidak ditemukan. Mitra terdaftar: `
                    + `${(await activePartners()).map((p) => p.name).join(', ') || '(belum ada)'}.`;
            }
        }
        const summary = await summarizeSales(prisma, {
            fromDate: new Date(`${result.period.from}T00:00:00Z`),
            toDate: new Date(`${result.period.to}T00:00:00Z`),
            partnerId: partner?.id ?? null,
            productIds: result.items.map((i) => i.product_id),
        });
        return formatSalesSummary({ period: result.period, partnerName: partner?.name ?? null, summary });
    }
    // Penjualan lewat bot (kontrak §12 butir 1–3): tanggal business_date, pratinjau dan simpan lewat FS-06.
    async function prepareSale(message, result, { requirePricing = false } = {}) {
        const { messageId, sender, text, businessDate } = message;
        // Tanggal selain business_date tidak dibukukan lewat bot.
        if (mentionsOtherBusinessDate(result, text, businessDate)) return saleOtherDateReply(businessDate);
        // Nomor harus terikat ke akun admin untuk recorded_by (kontrak §12 "Gerbang masuk").
        const recorder = await resolveRecorder(sender);
        if (!recorder) return SALE_UNMAPPED_REPLY;
        // Pesan yang sama sudah dibukukan (BSP mengirim ulang setelah restart): putar ulang hasil lama.
        const idempotencyKey = messageIdempotencyKey(messageId);
        const booked = await saleBooker.findBooked(recorder, idempotencyKey);
        if (booked) return formatSaleBooked(booked);
        // Satu transaksi satu penerima: ditolak sebelum harga dibaca, supaya tidak ada item yang kena harga mitra lain.
        const partnerNames = (await prisma.partner.findMany({ select: { name: true } })).map((p) => p.name);
        if (result.mixed_recipients || mentionedRecipients(text, partnerNames).length > 1) return MIXED_RECIPIENTS_REPLY;
        const resolved = await resolveItems(result.items);
        const pricing = parseSalePricing(text, resolved.map(({ item, product }) => ({
            name: product?.name, raw: item.product_name_raw, unit: product?.unit, quantity: item.quantity,
        })), result.partner_name_raw);
        const priced = pricing.status !== 'none';
        if (requirePricing && !priced) return RESEND_PRICED_SALE;
        // 1. Produk tidak dikenal.
        const unknown = resolved.filter((r) => !r.product).map((r) => r.item.product_name_raw);
        // 2. Data belum lengkap.
        const missing = new Set(result.missing_fields);
        if (resolved.length === 0) missing.add('produk');
        const withPricingReminder = (reply) => priced ? `${reply} ${RESEND_PRICED_SALE}` : reply;
        if (unknown.length > 0) return withPricingReminder(unknownProductsReply(unknown));
        if (missing.size > 0) {
            const asks = ['produk', 'jumlah', 'penerima'].filter((m) => missing.has(m)).map((m) => MISSING_QUESTION[m]);
            return withPricingReminder(`Datanya belum lengkap: ${asks.join(', ')}?`);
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
            if (!partner) return partnerNotFoundReply(rawPartner, (await activePartners()).map((p) => p.name));
            buyer = { type: 'partner', partner_id: partner.id, name: partner.name };
        }
        // 7. Stok kurang tidak mengubah data (PRD FR-16).
        for (const { item, product } of resolved) {
            if (item.quantity > product.stock) return insufficientStockReply(product.name, product.stock, product.unit);
        }
        // 8. Rincian harga belum jelas. Draf klarifikasi hanya dipasang di sini, saat pertanyaannya benar-benar
        // diajukan; pesan yang gagal di langkah 1-7 tidak boleh menahan pesan berikutnya.
        if (pricing.status === 'clarify') {
            const original = pricing.canAppend
                ? { message: { ...message, text: text.trim().replace(/[.!?]+$/, '') }, result } : null;
            memory.setDraft(sender, { kind: 'klarifikasi_harga', original });
            const next = original
                ? 'Balas dengan cakupan yang dimaksud, atau BATAL. Belum ada penjualan yang siap disimpan.'
                : RESEND_PRICED_SALE;
            return `${PRICE_QUESTIONS[pricing.reason]} ${next}`;
        }
        let saleDraft;
        let preview;
        try {
            saleDraft = saleBooker.buildDraft({
                transactionDate: businessDate,
                buyer,
                items: resolved.map(({ item, product }, index) => ({
                    product_id: product.id, quantity: item.quantity, ...pricing.items?.[index],
                })),
                discount: pricing.discount ?? null,
            });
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
            normal_prices: priced ? Object.fromEntries(
                resolved.map(({ product }) => [product.id, product.normalSalePrice]),
            ) : null,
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
    // Barang masuk batch lewat bot (kontrak §12 butir 4–6, §5): satu pesan menjadi satu transaksi, tanggal business_date.
    // Satu item bermasalah menolak seluruh batch: tidak ada draf, jadi YA berikutnya tidak menyimpan sebagian.
    async function prepareStockIn({ messageId, sender, text, businessDate }, result) {
        // 1. Pesan menyebut tanggal selain business_date.
        if (mentionsOtherBusinessDate(result, text, businessDate)) return otherDateReply(businessDate);
        const resolved = await resolveItems(result.items);
        // 2. Produk tidak dikenal, ambigu, atau terarsip.
        const unknown = resolved.filter((r) => !r.product).map((r) => r.item.product_name_raw);
        if (unknown.length > 0) return withWebHint(unknownProductsReply(unknown));
        // 3. Data belum lengkap. Penerima tidak dipakai: partner_name_raw selalu null untuk intent ini.
        const missing = new Set(result.missing_fields);
        if (resolved.length === 0) missing.add('produk');
        const asks = ['produk', 'jumlah'].filter((m) => missing.has(m)).map((m) => MISSING_QUESTION[m]);
        if (asks.length > 0) return withWebHint(`Datanya belum lengkap: ${asks.join(', ')}?`);
        // 4. Jumlah bilangan bulat, dan stok sesudahnya tetap dalam batas kolom int (kontrak §1).
        const badQuantity = resolved.filter(({ item, product }) =>
            !Number.isInteger(item.quantity) || item.quantity < 1 || product.stock + item.quantity > MAX_INT);
        if (badQuantity.length > 0) return withWebHint(invalidQuantityReply(badQuantity.map((r) => r.product.name)));
        // 5. Produk yang sama disebut dua kali: tidak dijumlahkan diam-diam.
        const duplicate = resolved.find(({ product }, i) => resolved.findIndex((r) => r.product.id === product.id) < i);
        if (duplicate) return withWebHint(duplicateProductReply(duplicate.product.name));
        // 6. Satuan berbeda dari katalog.
        const foreignUnit = text.match(FOREIGN_UNIT_RE)?.[1];
        if (foreignUnit) return withWebHint(foreignUnitReply(foreignUnit.toLowerCase()));
        for (const { item, product } of resolved) {
            const unit = (item.unit ?? '').trim();
            if (unit && unit.toLowerCase() !== product.unit.toLowerCase()) {
                return withWebHint(unitMismatchReply(unit, product.name, product.unit));
            }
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
            items: resolved.map(({ item, product }) => ({
                product_id: product.id,
                name: product.name,
                quantity: item.quantity,
                unit: product.unit,
                stock_before: product.stock,
                stock_after: product.stock + item.quantity,
            })),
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
        return [
            `Barang masuk tersimpan: ${body.number}.`,
            'Stok terbaru:',
            ...body.items.map((i) => `- ${i.name}: ${i.stock_change.after} ${i.unit}`),
        ].join('\n');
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
    // Log terstruktur satu baris JSON per pesan, TANPA isi pesan atau nomor: cukup untuk memantau
    // intent, model, waktu, dan kegagalan.
    function logEvent(fields) {
        console.info(JSON.stringify({ event: 'bot_message', at: new Date().toISOString(), ...fields }));
    }
    // trace menampung hasil penerjemah untuk log pesan ini saja (aman untuk pesan yang berjalan bersamaan).
    async function reply({ messageId, sender, text, confirmDraftId }, trace = {}) {
        // Pilihan polling (WAHA) hanya berlaku untuk draf yang dikonfirmasi polling itu.
        if (confirmDraftId !== undefined) {
            const pending = memory.getDraft(sender);
            if (!pending || !CONFIRMABLE_KINDS.has(pending.kind) || pending.draftId !== confirmDraftId) {
                return POLL_STALE_REPLY;
            }
            return answerDraft(sender, pending, text);
        }
        if (text.trim().toLowerCase() === '/start') return START_REPLY;
        const businessDate = today();
        const draft = memory.getDraft(sender);
        const pricingPending = draft?.kind === 'klarifikasi_harga';
        const hasPricing = mentionsSalePricing(text);
        const expired = pricingPending && memory.now() > draft.expiresAt;
        const pricingRefusal = expired ? `Rincian harga kedaluwarsa. ${RESEND_PRICED_SALE}` : RESEND_PRICED_SALE;
        const dropPricing = () => {
            memory.deleteDraft(sender);
            memory.clearHistory(sender);
        };
        if (pricingPending) {
            const answer = normalizeAnswer(text).replace(/\s+/g, ' ');
            if (NO_WORDS.has(answer)) {
                dropPricing();
                return CANCELLED_REPLY;
            }
            // "untuk basreng" menjawab cakupan; "untuk Toko A 5 bal basreng" adalah penjualan baru.
            const isScope = isPricingScopeAnswer(answer) && !/\d\s*(?:bal|pak|pack|toples)\b/.test(answer);
            if (expired && (isScope || YES_WORDS.has(answer))) {
                dropPricing();
                return pricingRefusal;
            }
            if (draft.original && isScope) {
                const { message, result } = draft.original;
                if (message.businessDate !== businessDate) return saleOtherDateReply(businessDate);
                const scoped = await prepareSale({ ...message, text: `${message.text} ${answer}` }, result, { requirePricing: true });
                // Pertanyaannya sudah dijawab. Draf baru (ringkasan atau klarifikasi lanjutan) tidak tersentuh.
                if (memory.getDraft(sender)?.draftId === draft.draftId) memory.deleteDraft(sender);
                return scoped;
            }
            if (YES_WORDS.has(answer)) return RESEND_PRICED_SALE;
        } else if (draft) {
            if (draft.kind === 'penjualan' && hasPricing && memory.now() <= draft.expiresAt) {
                memory.setDraft(sender, { kind: 'klarifikasi_harga', original: null });
                return `Ringkasan sebelumnya perlu diperbarui. ${RESEND_PRICED_SALE}`;
            }
            return answerDraft(sender, draft, text);
        }
        try {
            // Pesan berharga tidak ikut jadi riwayat, supaya lanjutannya tidak digabung tanpa potongannya.
            // Saat klarifikasi aktif, kelengkapan penjualan baru dinilai dari pesannya sendiri.
            const history = hasPricing || pricingPending ? []
                : (memory.getHistory?.(sender) ?? []).filter((turn) => !mentionsSalePricing(turn.text));
            const result = await aiClient.interpret({
                message_id: messageId, text, business_date: businessDate, history,
            });
            trace.result = result;
            if (pricingPending) {
                const isNewSale = result.intent === 'catat_penjualan' && result.items.length > 0
                    && result.missing_fields.length === 0;
                if (isNewSale) {
                    dropPricing();
                    const sale = await prepareSale({ messageId, sender, text, businessDate }, result);
                    return hasPricing ? sale : `${PRICING_REPLACED_NOTE}\n${sale}`;
                }
                if (expired) dropPricing();
                if (expired || !hasPricing) return pricingRefusal;
            }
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
                case 'tanya_ringkasan':
                    return await answerSummary(result);
                case 'bantuan':
                    return HELP_REPLY;
                case 'daftar_mitra':
                    return await answerPartners();
                default:
                    return OUT_OF_CONTEXT_REPLY;
            }
        } catch (err) {
            // Tidak terhubung, timeout, 5xx/4xx, atau jawaban di luar kontrak (kontrak §12).
            if (err instanceof AiServiceError) return aiUnavailable(err);
            throw err;
        }
    }
    const inFlight = new Map();
    async function handleOne(message) {
        const started = Date.now();
        const trace = {};
        let answer;
        try {
            answer = await reply(message, trace);
        } catch (err) {
            logEvent({ outcome: 'error', error: err.name, ms: Date.now() - started });
            throw err;
        }
        logEvent({
            outcome: answer === AI_FAILURE_REPLY ? 'ai_unavailable' : 'replied',
            intent: trace.result?.intent ?? null,
            model: trace.result?.llm_model ?? null,
            missing: trace.result?.missing_fields?.length ? trace.result.missing_fields : undefined,
            rag: trace.result?.profile_mode,
            rag_retrieval: trace.result?.profile_retrieval,
            ms: Date.now() - started,
        });
        // Pesan campuran yang ditolak tidak diingat, supaya barangnya tidak terbawa ke pesan berikutnya.
        if (answer && !answer.endsWith(MIXED_RECIPIENTS_REPLY)) memory.rememberUserMessage?.(message.sender, message.text);
        return { reply: answer, confirm: pendingConfirmation(message.sender, answer) };
    }
    // Draf yang sedang menunggu YA/BATAL bila balasan ini meminta konfirmasi, atau null.
    // Dibaca di dalam antrean per pengirim, jadi selalu draf yang ringkasannya ada di balasan ini.
    function pendingConfirmation(sender, answer) {
        if (typeof answer !== 'string' || !answer.endsWith(CONFIRM_PROMPT)) return null;
        const draft = memory.getDraft(sender);
        if (!draft || !CONFIRMABLE_KINDS.has(draft.kind) || memory.now() > draft.expiresAt) return null;
        return { draftId: draft.draftId, kind: draft.kind };
    }
    // { reply, confirm }: reply teks balasan atau null; confirm { draftId, kind } bila balasan meminta YA/BATAL.
    // message.confirmDraftId (opsional) menandai jawaban dari polling konfirmasi untuk draf itu.
    async function handleDetailed(message) {
        const { sender } = message;
        const previous = inFlight.get(sender) ?? Promise.resolve();
        // Klarifikasi harga, penggantian draf, dan YA harus diproses berurutan per pengirim.
        const current = previous.catch(() => {}).then(() => handleOne(message));
        inFlight.set(sender, current);
        try {
            return await current;
        } finally {
            if (inFlight.get(sender) === current) inFlight.delete(sender);
        }
    }
    return {
        handleDetailed,
        // Mengembalikan teks balasan, atau null bila tidak perlu membalas.
        async handle(message) {
            return (await handleDetailed(message)).reply;
        },
    };
}
