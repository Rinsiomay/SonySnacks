// Penerima di satu pesan penjualan: mitra terdaftar dan sebutan pembeli langsung. Kode biasa, bukan LLM.
// Satu transaksi hanya punya satu penerima, jadi dua penerima berbeda dalam satu pesan harus ketahuan di sini.
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function maskPartners(texts, partners) {
    const mapping = new Map(); // token -> nama
    const names = partners.filter((name) => name.trim()).sort((a, b) => b.length - a.length);
    if (names.length === 0) return { masked: texts, mapping };

    const nameBySpelling = new Map(names.map((name) => [name.toLowerCase(), name]));
    const tokenByName = new Map();
    const alternatives = names.map(escapeRe).join('|');
    // Nama lengkap boleh diikuti -nya, -ku, atau -mu. "Toko A" tetap tidak cocok dengan "toko ambil".
    const namePattern = new RegExp(
        `(?<![\\p{L}\\p{M}\\p{N}])(${alternatives})(?:-?(?:nya|ku|mu))?(?![\\p{L}\\p{M}\\p{N}])`, 'giu',
    );
    const masked = texts.map((text) => text.replace(namePattern, (_match, spelling) => {
        const name = nameBySpelling.get(spelling.toLowerCase()) ?? spelling;
        if (!tokenByName.has(name)) {
            const token = `MITRA_${mapping.size + 1}`;
            tokenByName.set(name, token);
            mapping.set(token, name);
        }
        return tokenByName.get(name);
    }));
    return { masked, mapping };
}

export const DIRECT_BUYER = 'pembeli langsung';
// "langsung" saja tidak masuk daftar: "langsung kirim ke Toko A" bukan pembeli langsung.
export const DIRECT_BUYER_PATTERN = 'pembeli\\s+langsung|non[\\s-]?mitra|bukan\\s+mitra|tanpa\\s+mitra|eceran';
const DIRECT_BUYER_IN_TEXT = new RegExp(`\\b(?:${DIRECT_BUYER_PATTERN})\\b`, 'i');
const DIRECT_BUYER_ONLY = new RegExp(`^(?:langsung|${DIRECT_BUYER_PATTERN})$`, 'i');
export const isDirectBuyer = (name) => DIRECT_BUYER_ONLY.test(String(name ?? '').trim());

// Penerima berbeda yang pasti disebut teks ini. partners: nama semua mitra terdaftar.
export function mentionedRecipients(text, partners) {
    const { masked: [rest], mapping } = maskPartners([text], partners);
    return [...mapping.values(), ...(DIRECT_BUYER_IN_TEXT.test(rest) ? [DIRECT_BUYER] : [])];
}
