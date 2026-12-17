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

const FOR = 'ke|buat|untuk|kepada|di';
const JOIN = 'dan|sama|terus|trus';
// "ke warung Bu Ani": sampai angka, tanda baca, atau kata sambung berikutnya.
const UNREGISTERED = new RegExp(`\\b(?:${FOR})\\s+((?:toko|tk|sales|warung|agen)(?:\\s+(?!(?:${FOR}|${JOIN})\\b)\\p{L}+)+)`, 'giu');
const MASKED = /MITRA_\d+/;

// "langsung" yang menempel pada satu barang ("..., 2 pak kacang atom langsung") adalah pembeli langsung.
// Di potongan kalimat yang menyebut penerima ("ke Toko A langsung") itu hanya keterangan cara kirim.
function hasDirectItem(text) {
    return new RegExp(`\\b(?:${FOR})\\s+langsung\\b`, 'i').test(text)
        || text.split(new RegExp(`[,;]|\\b(?:${JOIN})\\b`, 'i')).some((part) => /\d.*\blangsung\W*$/i.test(part)
            && !MASKED.test(part) && !new RegExp(UNREGISTERED.source, 'iu').test(part));
}

// Nama belum terdaftar yang hanya beda ekor ("warung x" dan "warung x tadi pagi") dihitung satu penerima.
function distinctRecipients(certain, guessed = []) {
    const key = (name) => (isDirectBuyer(name) ? DIRECT_BUYER : name.trim().toLowerCase().replace(/\s+/g, ' '));
    const found = new Set(certain.map(key));
    for (const name of guessed.map(key)) {
        if (![...found].some((other) => `${other} `.startsWith(`${name} `) || `${name} `.startsWith(`${other} `))) found.add(name);
    }
    return [...found];
}

// Penerima berbeda yang disebut teks ini. partners: nama semua mitra terdaftar. Tidak bergantung pada model,
// karena model sering hanya menyalin penerima pertama.
export function mentionedRecipients(text, partners, guessed = []) {
    const { masked: [rest], mapping } = maskPartners([text], partners);
    const direct = DIRECT_BUYER_IN_TEXT.test(rest) || hasDirectItem(rest);
    const unregistered = [...rest.matchAll(UNREGISTERED)].map((m) => m[1]);
    return distinctRecipients([...mapping.values(), ...(direct ? [DIRECT_BUYER] : [])], [...unregistered, ...guessed]);
}
