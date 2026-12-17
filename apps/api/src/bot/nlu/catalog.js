// Pencocokan nama produk dari pesan ke katalog PostgreSQL. Kode biasa, bukan LLM.
// Nama tidak pernah ditebak: cocok hanya bila persis sama dengan nama resmi atau alias di kamus,
// atau sangat mirip (typo) dengan TEPAT SATU produk.
import { readFileSync } from 'node:fs';

const KAMUS = JSON.parse(readFileSync(new URL('./kamus-nama-produk.json', import.meta.url), 'utf8'));
export const FUZZY_THRESHOLD = 0.85;

// "pack" ditulis pengelola untuk satuan katalog "pak".
export const normalizeUnits = (text) => String(text ?? '').replace(/\bpack\b/gi, 'pak');

export function normalizeName(text) {
    return normalizeUnits(text).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}

// Kemiripan Ratcliff/Obershelp (sama dengan difflib.SequenceMatcher.ratio): 2*M / (|a| + |b|).
export function similarity(a, b) {
    if (!a.length && !b.length) return 1;
    const matches = (s, t) => {
        if (!s.length || !t.length) return 0;
        let best = 0, bi = 0, bj = 0;
        for (let i = 0; i < s.length; i++) {
            for (let j = 0; j < t.length; j++) {
                let k = 0;
                while (i + k < s.length && j + k < t.length && s[i + k] === t[j + k]) k++;
                if (k > best) { best = k; bi = i; bj = j; }
            }
        }
        if (best === 0) return 0;
        return best + matches(s.slice(0, bi), t.slice(0, bj)) + matches(s.slice(bi + best), t.slice(bj + best));
    };
    return (2 * matches(a, b)) / (a.length + b.length);
}

// products: [{ id, sku, name, unit, stock }]
export function createCatalog(products, { kamus = KAMUS } = {}) {
    const bySku = new Map(products.map((p) => [p.sku, p]));
    const alias = new Map();
    for (const p of products) alias.set(normalizeName(p.name), p.sku);
    for (const [sku, names] of Object.entries(kamus)) {
        if (sku.startsWith('_') || !bySku.has(sku)) continue;
        for (const n of names) alias.set(normalizeName(n), sku);
    }
    return {
        products,
        match(nameRaw) {
            const key = normalizeName(nameRaw);
            if (!key) return null;
            if (alias.has(key)) return bySku.get(alias.get(key));
            const candidates = new Set();
            for (const [a, sku] of alias) {
                if (similarity(key, a) >= FUZZY_THRESHOLD) candidates.add(sku);
            }
            return candidates.size === 1 ? bySku.get([...candidates][0]) : null;
        },
    };
}
