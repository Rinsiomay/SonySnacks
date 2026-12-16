// Basis pengetahuan statis bot (profil usaha dan SOP pengelola) dan pencariannya.
// Isinya hanya informasi statis (AGENTS.md root): stok, harga, omzet, dan laba tidak pernah dari sini.
// Pencarian memakai kata kunci, tanpa vector DB, karena dokumennya kecil (belasan bagian).
import { readFileSync } from 'node:fs';
import { readBusinessProfile } from '../../controllers/public.js';

export const KNOWLEDGE_PATH = new URL('./profil-sop.md', import.meta.url);

const slug = (title) => title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Kata yang terlalu umum untuk membedakan bagian. Kata yang bermakna (stok, barang, harga) tidak masuk sini.
const STOPWORDS = new Set([
    'apa', 'aja', 'saja', 'gimana', 'bagaimana', 'gmn', 'gmana', 'berapa', 'brp', 'kapan', 'kalau', 'kalo', 'klo',
    'yang', 'yg', 'di', 'ke', 'dari', 'dan', 'atau', 'itu', 'ini', 'kita', 'kami', 'aku', 'saya', 'kamu', 'dong',
    'sih', 'ya', 'ga', 'gak', 'nggak', 'tidak', 'bisa', 'ada', 'buat', 'untuk', 'utk', 'cara', 'mau', 'tolong',
    'bot', 'sony', 'snack', 'gudang', 'nya', 'kah', 'lah', 'deh', 'nih', 'tuh', 'juga', 'jg', 'sama', 'dengan',
    'dgn', 'pas', 'lagi', 'udah', 'sudah', 'belum', 'blm', 'biasanya', 'harus', 'perlu', 'boleh', 'kok', 'tau',
    'tahu', 'info', 'informasi', 'soal', 'tentang', 'mas', 'bu', 'ibu', 'jadi', 'kak', 'min', 'admin', 'sop',
    'aturan', 'ketentuan',
]);
const SLANG = new Map([
    ['brg', 'barang'], ['tgl', 'tanggal'], ['bln', 'bulan'], ['stock', 'stok'], ['opnam', 'opname'],
    ['kadaluarsa', 'kedaluwarsa'], ['kadaluwarsa', 'kedaluwarsa'], ['kedaluarsa', 'kedaluwarsa'], ['exp', 'expired'],
]);

export function tokenize(text) {
    return String(text ?? '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
        .split(/[^a-z0-9]+/).filter(Boolean)
        .map((w) => SLANG.get(w) ?? w)
        // Akhiran -nya/-kah/-lah ("returnya", "dihitungnya") dibuang agar cocok dengan bentuk dasarnya.
        .map((w) => (w.length > 5 ? w.replace(/(nya|kah|lah)$/, '') : w))
        .filter((w) => w.length > 1 && !STOPWORDS.has(w));
}

// Dua kata dianggap sama bila persis sama, atau yang satu awalan/akhiran yang lain dan keduanya cukup panjang
// ("hitung"~"dihitung"). Sengaja tanpa jarak edit; ejaan lain yang umum ditangani SLANG.
function wordMatch(a, b) {
    if (a === b) return true;
    if (a.length < 4 || b.length < 4) return false;
    const [short, long] = a.length <= b.length ? [a, b] : [b, a];
    return long.startsWith(short) || (short.length >= 5 && long.endsWith(short));
}
const has = (words, w) => words.some((x) => wordMatch(x, w));

// Format berkas: bagian diawali "## Judul", baris "Kata kunci: a, b, c", lalu isi. Teks sebelum "##" pertama
// adalah catatan untuk penulis dan tidak dipakai.
export function parseKnowledge(markdown) {
    const sections = [];
    for (const block of String(markdown).split(/^## /m).slice(1)) {
        const [titleLine, ...rest] = block.split('\n');
        const title = titleLine.trim();
        let keywords = [];
        const body = [];
        for (const line of rest) {
            const m = line.match(/^Kata kunci:\s*(.*)$/i);
            if (m) keywords = m[1].split(',').map((k) => k.trim()).filter(Boolean);
            else body.push(line);
        }
        const text = body.join('\n').replace(/\s*\n\s*/g, ' ').trim();
        if (title && text) sections.push({ id: slug(title), title, keywords, text });
    }
    return sections;
}

// Alamat dan kontak memakai konfigurasi publik yang sama dengan GET /public/business-profile (satu sumber).
// Bila konfigurasinya belum lengkap, bagian ini tidak ada dan bot menjawab belum ada info.
export function businessProfileSection(env = process.env) {
    const profile = readBusinessProfile(env);
    if (!profile) return null;
    return {
        id: 'alamat-dan-kontak',
        title: 'Alamat dan kontak',
        keywords: ['alamat', 'lokasi', 'maps', 'peta', 'letak', 'kontak', 'nomor', 'whatsapp', 'wa', 'telepon', 'hp'],
        text: `${profile.name}. Alamat: ${profile.address}. Google Maps: ${profile.maps_url}. `
            + `Kontak untuk pembeli: ${profile.contact_name}, WhatsApp +${profile.whatsapp_number}.`,
    };
}

// Dokumen masih draf selama baris "Status:" di bagian atas (sebelum "##" pertama) memuat kata DRAF.
// Selama draf, jawaban bot diberi tanda bahwa isinya belum disetujui Mas Sony.
export function isDraft(markdown) {
    const head = String(markdown).split(/^## /m)[0];
    return /^Status:.*\bDRAF\b/im.test(head);
}
export function readKnowledgeFile() {
    return readFileSync(KNOWLEDGE_PATH, 'utf8');
}

export function loadKnowledge({ env = process.env, markdown } = {}) {
    const sections = parseKnowledge(markdown ?? readKnowledgeFile());
    const profile = businessProfileSection(env);
    return profile ? [profile, ...sections] : sections;
}

// Skor tiap bagian, dikali bobot kelangkaan kata (IDF) supaya kata yang muncul di banyak bagian tidak menentukan:
// - kata yang termasuk frasa kata kunci yang cocok UTUH (semua katanya ada di pertanyaan), atau judul yang cocok utuh,
//   bernilai 3. "minggu" saja tidak membuat frasa "minggu depan" cocok;
// - kata lain yang muncul di judul, kata kunci, atau isi bernilai 1.
// `strong` = kata yang cocok dengan frasa utuh tadi menutup minimal separuh bobot IDF pertanyaan (kata yang tidak
// ada di catatan mana pun diberi bobot tertinggi, karena itulah yang ditanyakan tetapi tidak tercatat). Hanya bagian seperti ini yang boleh dikutip
// langsung tanpa LLM (cadangan saat Gemini gagal), supaya pertanyaan yang tidak ada jawabannya tidak dijawab
// dengan bagian yang kebetulan berbagi satu kata.
export function retrieve(question, sections, { limit = 3 } = {}) {
    const words = [...new Set(tokenize(question))];
    if (words.length === 0) return [];
    const indexed = sections.map((s) => {
        const title = tokenize(s.title);
        const phrases = [title, ...s.keywords.map(tokenize)].filter((p) => p.length > 0);
        return {
            section: s,
            all: [...title, ...phrases.flat(), ...tokenize(s.text)],
            head: phrases.filter((p) => p.every((k) => has(words, k))).flat(),
        };
    });
    const n = indexed.length;
    const idf = (w) => {
        const df = indexed.filter((x) => has(x.all, w)).length;
        return Math.log(1 + n / Math.max(df, 1));
    };
    const weights = new Map(words.map((w) => [w, idf(w)]));
    const total = [...weights.values()].reduce((a, b) => a + b, 0);
    return indexed.map((x) => {
        let score = 0;
        let headWeight = 0;
        const matched = [];
        for (const w of words) {
            const inHead = has(x.head, w);
            if (!inHead && !has(x.all, w)) continue;
            score += (inHead ? 3 : 1) * weights.get(w);
            if (inHead) headWeight += weights.get(w);
            matched.push(w);
        }
        return { section: x.section, score, strong: headWeight * 2 >= total, matched };
    }).filter((h) => h.score > 0)
        .sort((a, b) => b.score - a.score || (b.strong - a.strong))
        .slice(0, limit);
}
