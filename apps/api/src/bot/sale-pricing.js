import { normalizeUnits } from './nlu/catalog.js';
import { DIRECT_BUYER_PATTERN } from './recipients.js';

const PRICING_WORD = /\b(?:diskon(?:nya|an)?|discount|potong(?:an|annya)?|dipotong|harga(?:nya)?|hrg|promo|gratis|free|bonus|cashback|nego|korting|rabat)\b|@(?=\s*(?:rp\s*)?\d)/i;
const CURRENCY = /\brp\s*[-+]?\d|\b\d+(?:[.,]\d+)*\s*(?:rb|ribu|k|jt|juta|persen)\b|\d\s*%/i;
const BARE_PRICE = /\b(?:\d{4,}|\d{1,3}(?:\.\d{3})+)(?!\w|[.,]\d)(?=\s*(?:[.!?]?$|per\b|\/|total\b))/i;
const DISCOUNT = /^(?:diskon(?:nya)?|discount|potong(?:an|annya)?|dipotong)\s+/;
const PRICE = /^(?:(?:harga(?:nya)?|hrg)(?:\s+khusus)?\s+|@\s*)/;
const AMOUNT = /^(?:rp\s*)?(\d+(?:[.,]\d+)*)(?:\s*(%|persen|ribu|rb|k|juta|jt)(?![a-z]))?(.*)$/;
const TOTAL = /^total(?:\s+transaksi)?$|^(?:satu\s+)?transaksi$/;
const PER_UNIT = /^(?:per\s+|\/\s*|tiap\s+|masing-masing\s+)(bal|pak|toples|satuan|unit)$/;
const PRICE_UNIT_PREFIX = /^(satuan|per\s+(bal|pak|toples|satuan|unit))\s+/;
const PRICE_CONDITION = /\b(?:tanpa|bukan|jangan|gak|nggak|tidak|ga|tak|enggak|hapus|batal(?:kan|in)?|kalau|jika|atau)\s+(?:(?:pakai|ada|kasih|mau|dapat|usah|perlu|jadi)\s+)*$/i;

const normalize = (text) => normalizeUnits(text).toLowerCase().trim().replace(/\s+/g, ' ');
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function pricingStart(text, names) {
    let search = text;
    for (const name of new Set(names.filter(Boolean))) {
        const pattern = new RegExp('(?<![\\p{L}\\p{N}])' + escapeRegExp(name)
            + '(?![\\p{L}\\p{N}])', 'giu');
        search = search.replace(pattern, (match) => ' '.repeat(match.length));
    }
    // Nominal tanpa kata "harga" juga ditahan agar tidak berubah menjadi penjualan harga biasa.
    const matches = [PRICING_WORD, CURRENCY, BARE_PRICE].map((re) => search.search(re)).filter((index) => index >= 0);
    return matches.length === 0 ? -1 : Math.min(...matches);
}

export const mentionsSalePricing = (text, names = []) => pricingStart(text, names) >= 0;
export function isPricingScopeAnswer(text) {
    const [scope, target, extra] = text.split(/(?:^|\s+)untuk\s+/);
    return extra === undefined && (target ? !scope || PER_UNIT.test(scope) : TOTAL.test(scope) || PER_UNIT.test(scope));
}

function amountOf(number, suffix) {
    if (suffix === '%' || suffix === 'persen') {
        if (!/^\d{1,19}(?:[.,]\d{1,2})?$/.test(number)) return null;
        const [whole, decimal = ''] = number.split(/[.,]/);
        const fraction = decimal.replace(/0+$/, '');
        return { type: 'persen', value: String(BigInt(whole)) + (fraction ? '.' + fraction : '') };
    }
    if (suffix) {
        if (!/^\d{1,19}(?:,\d{1,3}|\.\d{1,2})?$/.test(number)) return null;
        const [whole, fraction = ''] = number.split(/[.,]/);
        const places = suffix === 'juta' || suffix === 'jt' ? 6 : 3;
        return { type: 'rp', value: String(BigInt(whole + fraction.padEnd(places, '0'))) };
    }
    if (!/^(?:\d{1,19}|\d{1,3}(?:\.\d{3}){1,6})$/.test(number)) return null;
    return { type: 'rp', value: String(BigInt(number.replaceAll('.', ''))) };
}

function itemIndex(items, target) {
    if (!target) return items.length === 1 ? 0 : -1;
    const matches = items.flatMap((item, index) => [item.raw, item.name].some(
        (name) => name && normalize(name) === target,
    ) ? [index] : []);
    return matches.length === 1 ? matches[0] : -1;
}

const clarify = (reason, canAppend = false) => ({ status: 'clarify', reason, canAppend });

export function parseSalePricing(text, items, partnerName) {
    const start = pricingStart(text, [partnerName, ...items.flatMap(({ name, raw }) => [name, raw])]);
    if (start === -1) return { status: 'none' };
    const saleText = text.slice(0, start);
    if (!saleText.trim() || PRICE_CONDITION.test(saleText)
        || items.some(({ quantity }) => !Number.isInteger(quantity) || quantity < 1)) {
        return clarify('format');
    }
    const recipient = partnerName ? escapeRegExp(normalize(partnerName)) : `(?:langsung|${DIRECT_BUYER_PATTERN})`;
    const buyerSuffix = new RegExp('\\s+(?:ke|buat|untuk|kepada|di)\\s+' + recipient + '$');
    const terms = normalize(text.slice(start)).replace(/[.!?]+$/, '');
    const clauses = terms.replace(buyerSuffix, '').split(
        /\s*(?:[,;]|(?:\s+dan\s+))\s*(?=(?:diskon|discount|potong|dipotong|harga|hrg)\b)/,
    );
    const canAppend = clauses.length === 1 && !buyerSuffix.test(terms);
    const pricing = items.map(() => ({}));
    let discount = null;
    for (const clause of clauses) {
        const keyword = clause.match(DISCOUNT) ?? clause.match(PRICE);
        if (!keyword) return clarify('format');
        const isPrice = PRICE.test(keyword[0]);
        let rest = clause.slice(keyword[0].length);
        const unitPrefix = isPrice ? PRICE_UNIT_PREFIX.exec(rest) : null;
        if (unitPrefix) rest = rest.slice(unitPrefix[0].length);
        const totalPrefix = /^(?:total(?:\s+transaksi)?|transaksi)\s+/.exec(rest);
        if (totalPrefix) rest = rest.slice(totalPrefix[0].length);
        const match = rest.match(AMOUNT);
        if (!match) return clarify('format');
        const [, number, suffix, tail] = match;
        const amount = amountOf(number, suffix);
        if (!amount || (isPrice && amount.type !== 'rp')) return clarify('format');

        const [scope, target, extra] = tail.trim().split(/(?:^|\s+)untuk\s+/);
        const prefixUnit = unitPrefix?.[2] ?? (unitPrefix || keyword[0].startsWith('@') ? 'satuan' : null);
        const explicitUnit = scope.match(PER_UNIT)?.[1];
        if (prefixUnit && explicitUnit && prefixUnit !== 'satuan' && prefixUnit !== explicitUnit) return clarify('price_unit');
        const perUnit = explicitUnit ?? prefixUnit;
        const total = TOTAL.test(scope) || Boolean(totalPrefix && !scope);
        if (extra !== undefined || (totalPrefix && (scope || target))) return clarify('scope');
        const unscoped = !total && !target && !scope && !perUnit;
        if (isPrice && unscoped) return clarify('price_unit', canAppend);
        if (!isPrice && (total || (unscoped && amount.type === 'persen' && items.length === 1 && clauses.length === 1))) {
            if (discount || target) return clarify('scope');
            discount = amount;
            continue;
        }
        if (unscoped) return clarify('scope', canAppend);
        if ((scope && !explicitUnit) || (isPrice && (!perUnit || total))) return clarify(isPrice ? 'price_unit' : 'scope');

        const index = itemIndex(items, target);
        if (index === -1) return clarify('scope');
        const { unit, quantity } = items[index];
        if (perUnit && ![unit, 'satuan', 'unit'].includes(perUnit)) return clarify('scope');
        if (isPrice) {
            if (pricing[index].sale_price !== undefined) return clarify('scope');
            pricing[index].sale_price = amount.value;
        } else {
            if (pricing[index].discount) return clarify('scope');
            pricing[index].discount = perUnit && amount.type === 'rp'
                ? { ...amount, value: String(BigInt(amount.value) * BigInt(quantity)) }
                : amount;
        }
    }
    return { status: 'ready', items: pricing, discount };
}
