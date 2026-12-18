// Penerjemah pesan di dalam api (menggantikan panggilan HTTP ke ai-service).
// LLM memilih tool dan mengisi parameter; kode di sini memasang semua pagar:
// - nama produk/penerima/periode yang tidak benar-benar ada di percakapan dibuang;
// - produk dicocokkan ke katalog PostgreSQL lewat kamus (catalog.js), tidak pernah ditebak;
// - missing_fields, mentioned_date, dan period dihitung dengan aturan (dates.js), bukan LLM;
// - nama mitra terdaftar disamarkan (MITRA_n) sebelum teks dikirim ke LLM eksternal.
// Bentuk hasil sama dengan kontrak §12 /internal/interpret, ditambah period untuk tanya_ringkasan.
import { AiServiceError } from '../../clients/ai-service.js';
import { DIRECT_BUYER, isDirectBuyer, maskPartners, mentionedRecipients } from '../recipients.js';
import { createCatalog, normalizeUnits } from './catalog.js';
import { findPeriod, mentionedDate } from './dates.js';
import { FOREIGN_UNITS, LlmError, UNITS } from './llm.js';

export const PROFILE_NOT_READY = 'Maaf, informasi profil usaha dan SOP belum tersedia di bot. '
    + 'Silakan cek dashboard atau hubungi pengelola.';
const TOOL_TO_INTENT = {
    catat_penjualan: 'catat_penjualan',
    catat_barang_masuk: 'catat_barang_masuk',
    cek_stok: 'cek_stok',
    ringkasan_penjualan: 'tanya_ringkasan',
    info_usaha: 'tanya_profil',
    bantuan: 'bantuan',
    daftar_mitra: 'daftar_mitra',
    di_luar_konteks: 'di_luar_konteks',
};

function unmask(value, mapping) {
    if (typeof value !== 'string') return null;
    return value.replace(/MITRA_\d+/g, (token) => mapping.get(token) ?? token).trim() || null;
}
const lower = (s) => String(s ?? '').toLowerCase();
// Nama yang jelas penerima ("toko a", "sales B"): bila LLM menaruhnya sebagai produk, dipindah ke penerima.
const RECIPIENT_RE = /^(toko|tk|sales|warung|agen|mitra)\b/i;
// Kata tanya dan pengisi yang kadang ikut disalin model sebagai produk ("toko c basreng berapa").
const NOT_PRODUCT = new Set(['berapa', 'brp', 'berapaan', 'apa', 'apa aja', 'apa saja', 'aja', 'saja', 'semua',
    'semuanya', 'sisa', 'stok', 'stock', 'laku', 'terjual', 'penjualan']);
function cleanQuantity(q) {
    return typeof q === 'number' && Number.isFinite(q) ? q : null;
}
const FOREIGN_UNIT_PREFIX_RE = new RegExp(`^(?:${FOREIGN_UNITS})\\s+`, 'i');
// "3 toples makaroni" yang jumlahnya dilupakan model: angkanya dibaca dari pesan sekarang, hanya bila tertulis
// tepat di depan nama produk dengan satuan katalog dan hanya satu kali. Selain itu pemilik yang ditanya.
function writtenAmount(message, name) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const found = [...message.matchAll(new RegExp(`(?<![\\d.,/-])(\\d+)\\s*(${UNITS.join('|')})\\s+${escaped}(?![a-z0-9])`, 'g'))];
    return found.length === 1 ? { quantity: Number(found[0][1]), unit: found[0][2] } : null;
}

// profileAnswerer: RAG profil usaha dan SOP (bot/knowledge/rag.js). Tanpa itu, tanya_profil menjawab belum tersedia.
export function createLocalInterpreter({ prisma, chooser, profileAnswerer = null, historyLimit = 8 }) {
    async function loadCatalog() {
        const [products, partners] = await Promise.all([
            prisma.product.findMany({
                where: { active: true },
                select: { id: true, sku: true, name: true, unit: true, stock: true },
                orderBy: [{ name: 'asc' }, { id: 'asc' }],
            }),
            prisma.partner.findMany({ select: { name: true } }),
        ]);
        return { catalog: createCatalog(products), partners: partners.map((p) => p.name) };
    }

    return {
        // history: [{ role: 'user' | 'bot', text }] tanpa pesan sekarang. Melempar AiServiceError bila LLM gagal,
        // supaya conversation.js membalas "Layanan AI belum tersedia" seperti sebelumnya.
        async interpret({ text, business_date: businessDate, history = [] }) {
            const recent = history.filter((h) => h.role === 'user').slice(-historyLimit);
            const { catalog, partners } = await loadCatalog();
            const { masked: maskedTexts, mapping } = maskPartners([...recent.map((h) => h.text), text], partners);
            const masked = maskedTexts.map(normalizeUnits);
            let call;
            try {
                call = await chooser.chooseTool({
                    history: recent.map((h, i) => ({ role: h.role, text: masked[i] })),
                    text: masked.at(-1),
                });
            } catch (err) {
                if (err instanceof LlmError) throw new AiServiceError(err.message, err);
                throw err;
            }
            const spoken = (value) => lower(normalizeUnits(value)).trim();
            const ownerText = spoken([...recent.map((h) => h.text), text].join('\n'));
            const said = (value, where = ownerText) => Boolean(value) && where.includes(spoken(value));

            const intent = TOOL_TO_INTENT[call.name] ?? 'di_luar_konteks';
            const args = call.args ?? {};
            const base = { intent, items: [], partner_name_raw: null, missing_fields: [], llm_model: call.model ?? null };
            if (['di_luar_konteks', 'bantuan', 'daftar_mitra'].includes(intent)) return base;
            if (intent === 'tanya_profil') {
                if (!profileAnswerer) return { ...base, answer_text: PROFILE_NOT_READY };
                // Yang dicari dan dikirim ke Gemini adalah pesan sekarang yang nama mitranya sudah disamarkan.
                const rag = await profileAnswerer.answer(masked.at(-1));
                return {
                    ...base,
                    answer_text: unmask(rag.answer_text, mapping) ?? PROFILE_NOT_READY,
                    profile_sources: rag.sources,
                    profile_mode: rag.mode,
                    profile_retrieval: rag.retrieval,
                };
            }

            const matchName = (raw) => {
                const name = unmask(raw, mapping);
                // Satuan bukan produk: "toko A ambil 5 bal" tidak menyebut produk.
                // Nama yang tidak ada di percakapan adalah karangan LLM: dibuang, bukan "produk tidak dikenal".
                if (!name || UNITS.includes(lower(name)) || NOT_PRODUCT.has(lower(name).trim()) || !said(name)) return null;
                const product = catalog.match(name);
                // Nama penerima ("toko C", "sales B") bukan produk; penerimanya sudah dibaca terpisah.
                if (!product && RECIPIENT_RE.test(name)) return null;
                return { product_name_raw: name, product_id: product?.id ?? null, matched: Boolean(product), product };
            };
            const partnerArg = unmask(args.penerima, mapping);
            // Mitra terdaftar yang disebut di pesan SEKARANG (terdeteksi saat penyamaran, bukan oleh LLM).
            // Bila LLM lupa mengisi penerima dan pesan menyebut tepat satu mitra, kode yang mengisinya.
            const namedNow = [...new Set(masked.at(-1).match(/MITRA_\d+/g) ?? [])].map((t) => mapping.get(t));
            const partner = said(partnerArg) ? partnerArg : (namedNow.length === 1 ? namedNow[0] : null);

            if (intent === 'cek_stok') {
                const items = (args.produk ?? []).map(matchName).filter(Boolean)
                    .map(({ product, ...i }) => ({ ...i, stock: product?.stock ?? null }));
                return { ...base, items };
            }
            if (intent === 'tanya_ringkasan') {
                const items = (args.produk ?? []).map(matchName).filter(Boolean).map(({ product, ...i }) => i);
                // Periode dari ungkapan yang disalin model (boleh dari riwayat, "kalau kerupuk?"), tetapi tanggalnya
                // tetap dihitung aturan. Ungkapan yang tidak ada di percakapan diabaikan, pesan sekarang yang dibaca.
                const phrase = said(args.periode) ? args.periode : text;
                return { ...base, items, partner_name_raw: partner, period: findPeriod(phrase, businessDate) };
            }
            // catat_penjualan / catat_barang_masuk
            let recipientFromItems = null;
            const items = (args.items ?? []).map((entry) => {
                const raw = unmask(entry?.produk, mapping);
                if (isDirectBuyer(raw)) {
                    recipientFromItems ??= raw;
                    return null;
                }
                if (raw && RECIPIENT_RE.test(raw) && !catalog.match(raw)) {
                    recipientFromItems ??= raw;
                    return null;
                }
                let m = matchName(entry?.produk);
                // "4 dus basreng" yang disalin sebagai produk "dus basreng": kemasannya bukan bagian nama.
                if (m && !m.matched) {
                    const bare = matchName(m.product_name_raw.replace(FOREIGN_UNIT_PREFIX_RE, ''));
                    if (bare?.matched) m = bare;
                }
                if (!m) return null;
                const { product, ...item } = m;
                const unit = spoken(entry.satuan);
                const quantity = cleanQuantity(entry.jumlah);
                const written = quantity === null ? writtenAmount(spoken(text), spoken(item.product_name_raw)) : null;
                return {
                    ...item,
                    quantity: quantity ?? written?.quantity ?? null,
                    unit: UNITS.includes(unit) ? unit : written?.unit ?? null,
                };
            }).filter(Boolean);
            const missing = [];
            // Barang masuk dibukukan sebagai satu batch: baris yang tidak terbaca menahan semuanya, supaya pemilik
            // tidak menyetujui ringkasan yang kehilangan satu barang.
            const lostLine = intent === 'catat_barang_masuk' && items.length < (args.items ?? []).length;
            if (items.length === 0 || lostLine) missing.push('produk');
            // Tanpa produk, jumlah hanya dianggap ada bila pesan menyebut angka ("toko A ambil 5 bal").
            if (items.some((i) => i.quantity === null) || (items.length === 0 && !/\d/.test(text))) missing.push('jumlah');
            const result = { ...base, items, missing_fields: missing, mentioned_date: mentionedDate(text, businessDate) };
            if (intent === 'catat_barang_masuk') return result;
            // Penerima campuran dinilai dari pesan SEKARANG saja: sebutan di teks ditambah penerima yang disalin model,
            // termasuk toko yang belum terdaftar. Satu transaksi hanya punya satu penerima.
            const now = spoken(text);
            const named = [args.penerima, ...(args.items ?? []).map((entry) => entry?.penerima)]
                .map((value) => unmask(value, mapping)).concat(recipientFromItems).filter((value) => said(value, now));
            if (args.pembeli_langsung === true && /\blangsung\b/.test(now)) named.push(DIRECT_BUYER);
            const recipients = mentionedRecipients(text, partners, named);
            if (recipients.length > 1) return { ...result, mixed_recipients: true };

            const recipient = [partner, said(recipientFromItems) ? recipientFromItems : null, ...named]
                .find((value) => value && !isDirectBuyer(value)) ?? null;
            const direct = args.pembeli_langsung === true || recipients.includes(DIRECT_BUYER)
                || [partner, recipientFromItems].some((value) => isDirectBuyer(value) && said(value));
            if (!recipient && !direct) missing.push('penerima');
            return { ...result, partner_name_raw: recipient, mixed_recipients: false };
        },
    };
}
