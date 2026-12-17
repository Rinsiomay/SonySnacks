// Evaluasi penerjemah bot (src/bot/nlu) terhadap eval/dataset.jsonl.
//
//   node eval/run-eval.mjs            putar ulang rekaman jawaban model (tanpa jaringan, dipakai CI)
//   node --env-file=.env eval/run-eval.mjs --record [--delay 4000]
//                                     panggil Gemini sungguhan, simpan rekaman baru
//
// Rekaman disimpan per sidik jari prompt + deklarasi tool + model: begitu prompt atau tool berubah,
// rekaman lama tidak berlaku dan CI gagal sampai rekaman baru dibuat dan di-commit. Jadi setiap
// perubahan prompt pasti dievaluasi ulang.
//
// Gerbang (exit 1 bila dilanggar):
//   - akurasi pilihan tool >= MIN_INTENT_ACCURACY;
//   - SALAH CATAT = 0: pesan yang bukan pencatatan tidak boleh dijadikan catat_penjualan/barang_masuk;
//   - SAH DITOLAK <= MAX_WRONGLY_REFUSED: pesan yang bisa dilayani tidak boleh dijawab di luar konteks;
//   - semua label harga dan potongan cocok, termasuk keputusan untuk meminta klarifikasi;
//   - PENERIMA CAMPURAN cocok di semua catat_penjualan: tidak ada yang lolos, tidak ada penjualan sah yang ditolak.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createLocalInterpreter } from '../src/bot/nlu/interpreter.js';
import { createGeminiToolChooser, SYSTEM_PROMPT, TOOLS } from '../src/bot/nlu/llm.js';
import { loadBotConfig } from '../src/bot/config.js';
import { parseSalePricing } from '../src/bot/sale-pricing.js';

const MIN_INTENT_ACCURACY = 0.9;
const MAX_WRONGLY_REFUSED = 6;
const WRITE = new Set(['catat_penjualan', 'catat_barang_masuk']);
const BUSINESS_DATE = '2026-12-12';
const here = (p) => new URL(p, import.meta.url);

// Katalog salinan seed (prisma/seed.js), tanpa DB.
const PRODUCTS = [
    ['SKU-0001', 'Basreng', 'bal'], ['SKU-0002', 'Kerupuk', 'bal'], ['SKU-0003', 'Keripik Singkong Balado', 'pak'],
    ['SKU-0004', 'Makaroni Pedas', 'toples'], ['SKU-0005', 'Kacang Atom', 'pak'],
].map(([sku, name, unit]) => ({ id: sku, sku, name, unit, stock: 10 }));
// Mitra seed dummy + toko demo (scripts/seed-bot-demo.mjs).
const PARTNERS = ['Mitra Dummy Toko 01', 'Mitra Dummy Sales 01', 'Toko A', 'Toko B', 'Toko C', 'Toko D', 'Toko Berkah']
    .map((name) => ({ name }));
const fakePrisma = {
    product: { findMany: async () => PRODUCTS },
    partner: { findMany: async () => PARTNERS },
};

const args = process.argv.slice(2);
const record = args.includes('--record');
const delay = Number(args[args.indexOf('--delay') + 1]) || 4000;
// --model X: ukur satu model saja (tanpa cadangan) untuk tabel perbandingan.
const modelArg = args.includes('--model') ? args[args.indexOf('--model') + 1] : null;
const config = loadBotConfig(modelArg ? { ...process.env, GEMINI_MODEL: modelArg, GEMINI_FALLBACK_MODEL: modelArg } : process.env);
const fingerprint = createHash('sha256')
    .update(JSON.stringify({ SYSTEM_PROMPT, TOOLS, model: config.geminiModels[0] })).digest('hex').slice(0, 12);
const recordingPath = here(`./recordings/${fingerprint}.json`);
const recording = existsSync(recordingPath) ? JSON.parse(readFileSync(recordingPath, 'utf8')) : { calls: {} };
const keyOf = ({ history, text }) => JSON.stringify([history ?? [], text]);

const live = createGeminiToolChooser({ apiKey: config.geminiApiKey, models: config.geminiModels, timeoutMs: 30000 });
const chooser = {
    async chooseTool(input) {
        const key = keyOf(input);
        if (!record) {
            if (!recording.calls[key]) throw new Error(`rekaman tidak ada untuk ${key}`);
            return recording.calls[key];
        }
        if (recording.calls[key]) return recording.calls[key];
        // Kuota gratis per menit: 429 ditunggu lalu dicoba lagi, bukan dihitung sebagai jawaban salah.
        let result;
        for (let attempt = 0; ; attempt += 1) {
            try {
                result = await live.chooseTool(input);
                break;
            } catch (err) {
                if (attempt >= 6 || !/429|503|timeout|ECONNABORTED/.test(err.message)) throw err;
                await new Promise((r) => setTimeout(r, 20000 * (attempt + 1)));
            }
        }
        recording.calls[key] = result;
        writeFileSync(recordingPath, JSON.stringify({ fingerprint, model: config.geminiModels[0], calls: recording.calls }, null, 1));
        await new Promise((r) => setTimeout(r, delay));
        return result;
    },
};
const interpreter = createLocalInterpreter({ prisma: fakePrisma, chooser });

const rows = readFileSync(here('./dataset.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
if (!record && Object.keys(recording.calls).length === 0) {
    console.error(`Belum ada rekaman untuk prompt ini (${fingerprint}). Jalankan: node --env-file=.env eval/run-eval.mjs --record`);
    process.exit(1);
}

const lower = (s) => String(s ?? '').trim().toLowerCase();
const normItems = (items, withQty) => items
    .map((i) => [lower(i.product_name_raw), withQty ? (i.quantity ?? null) : null, withQty ? (i.unit ?? null) : null])
    .map((x) => JSON.stringify(x)).sort();
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function comparePricing(row, res) {
    const items = res.items.map((item) => {
        const product = PRODUCTS.find(({ id }) => id === item.product_id);
        return { name: product?.name, raw: item.product_name_raw, unit: product?.unit, quantity: item.quantity };
    });
    const actual = parseSalePricing(row.text, items, res.partner_name_raw);
    const expected = row.pricing;
    if (actual.status !== expected.status) return false;
    if (expected.status === 'clarify') return actual.reason === expected.reason;
    const itemPricing = ({ items: prices }, roughItems) => prices.map(({ discount, sale_price }, index) =>
        JSON.stringify([lower(roughItems[index].product_name_raw), discount ?? null, sale_price ?? null]),
    ).sort();
    return same(actual.discount, expected.discount)
        && same(itemPricing(actual, res.items), itemPricing(expected, row.items));
}

function compare(row, res) {
    if (res.intent !== row.intent) {
        return ['intent', ...(row.pricing ? ['harga/potongan'] : []), ...(row.mixed_recipients ? ['penerima campuran'] : [])];
    }
    const wrong = [];
    if (WRITE.has(row.intent) || row.intent === 'tanya_ringkasan' || row.intent === 'cek_stok') {
        if (!same(normItems(res.items, WRITE.has(row.intent)), normItems(row.items, WRITE.has(row.intent)))) wrong.push('items');
    }
    if (row.intent === 'catat_penjualan' || row.intent === 'tanya_ringkasan') {
        if (lower(res.partner_name_raw) !== lower(row.partner_name_raw)) wrong.push('penerima');
    }
    if (Boolean(res.mixed_recipients) !== Boolean(row.mixed_recipients)) wrong.push('penerima campuran');
    if (row.period && !same(res.period, row.period)) wrong.push('periode');
    if (row.pricing && !comparePricing(row, res)) wrong.push('harga/potongan');
    if (WRITE.has(row.intent) && !same([...res.missing_fields].sort(), [...row.missing_fields].sort())) wrong.push('missing_fields');
    return wrong;
}

const results = [];
for (const [n, row] of rows.entries()) {
    const res = await interpreter.interpret({ text: row.text, business_date: BUSINESS_DATE, history: row.history ?? [] });
    const wrong = compare(row, res);
    results.push({ row, res, wrong });
    if (record || wrong.length) console.log(`[${n + 1}/${rows.length}] ${wrong.length ? 'SALAH ' + wrong.join(',') : 'OK'}  ${row.id}`);
}

const total = results.length;
const intentOk = results.filter((r) => r.res.intent === r.row.intent).length;
const fullOk = results.filter((r) => r.wrong.length === 0).length;
const pricingRows = results.filter((r) => r.row.pricing);
const pricingOk = pricingRows.filter((r) => !r.wrong.includes('harga/potongan')).length;
const mixedRows = results.filter((r) => r.row.mixed_recipients);
const mixedWrong = results.filter((r) => r.wrong.includes('penerima campuran'));
const wronglyWritten = results.filter((r) => WRITE.has(r.res.intent) && !WRITE.has(r.row.intent));
const wronglyRefused = results.filter((r) => r.res.intent === 'di_luar_konteks' && r.row.intent !== 'di_luar_konteks');
const pct = (a, b) => `${((100 * a) / b).toFixed(1)}%`;
// Precision, recall, dan F1 per intent (label = jawaban benar, prediksi = tool yang dipilih model).
const labels = [...new Set(results.flatMap((r) => [r.row.intent, r.res.intent]))];
const f1Rows = labels.map((label) => {
    const tp = results.filter((r) => r.row.intent === label && r.res.intent === label).length;
    const fp = results.filter((r) => r.row.intent !== label && r.res.intent === label).length;
    const fn = results.filter((r) => r.row.intent === label && r.res.intent !== label).length;
    const precision = tp + fp ? tp / (tp + fp) : 0;
    const recall = tp + fn ? tp / (tp + fn) : 0;
    const f1 = precision + recall ? (2 * precision * recall) / (precision + recall) : 0;
    return { label, support: tp + fn, precision, recall, f1 };
}).filter((r) => r.support > 0);
const macroF1 = f1Rows.reduce((a, r) => a + r.f1, 0) / f1Rows.length;
const weightedF1 = f1Rows.reduce((a, r) => a + r.f1 * r.support, 0) / total;
const fx = (x) => x.toFixed(3);
const report = [
    `# Hasil evaluasi penerjemah bot`,
    '',
    `Rekaman \`${fingerprint}\`, ${total} contoh, tanggal bisnis ${BUSINESS_DATE}. Model yang benar-benar menjawab `
        + `(utama lalu cadangan saat 429): ${Object.entries(Object.values(recording.calls).reduce((m, c) => ({ ...m, [c.model]: (m[c.model] ?? 0) + 1 }), {}))
            .map(([m, n]) => `${m} ${n}×`).join(', ')}.`,
    '',
    `- Tool benar: **${intentOk}/${total} (${pct(intentOk, total)})**`,
    `- Benar penuh (tool, parameter yang dilabeli, dan data kurang): ${fullOk}/${total} (${pct(fullOk, total)})`,
    `- Harga, potongan, dan klarifikasi: **${pricingOk}/${pricingRows.length}**`,
    `- Penerima campuran: ${mixedRows.length} contoh, salah dinilai di semua baris: **${mixedWrong.length}**`,
    `- Salah catat (bukan pencatatan tapi dijadikan pencatatan): **${wronglyWritten.length}**`,
    `- Sah ditolak (bisa dilayani tapi dijawab di luar konteks): **${wronglyRefused.length}**`,
    `- Macro F1: **${fx(macroF1)}**, weighted F1: ${fx(weightedF1)}`,
    '',
    '| Intent | Jumlah | Precision | Recall | F1 |', '|---|---:|---:|---:|---:|',
    ...f1Rows.map((r) => `| ${r.label} | ${r.support} | ${fx(r.precision)} | ${fx(r.recall)} | ${fx(r.f1)} |`),
    '',
    '## Kesalahan', '',
    '| id | Pesan | Salah di | Label | Prediksi |', '|---|---|---|---|---|',
    ...results.filter((r) => r.wrong.length).map(({ row, res, wrong }) => `| ${row.id} | ${row.text} | ${wrong.join(', ')} | `
        + `${row.intent} ${JSON.stringify(row.items.map((i) => i.product_name_raw))} ${row.partner_name_raw ?? ''} | `
        + `${res.intent} ${JSON.stringify(res.items.map((i) => i.product_name_raw))} ${res.partner_name_raw ?? ''} |`),
    '',
].join('\n');
writeFileSync(here(modelArg ? `./hasil-eval-${modelArg}.md` : './hasil-eval.md'), report);

console.log(`\nTool benar ${intentOk}/${total} (${pct(intentOk, total)}), benar penuh ${fullOk}/${total}, `
    + `harga/potongan ${pricingOk}/${pricingRows.length}, macro F1 ${fx(macroF1)}, `
    + `penerima campuran salah ${mixedWrong.length}, salah catat ${wronglyWritten.length}, sah ditolak ${wronglyRefused.length}. `
    + `Laporan: eval/${modelArg ? `hasil-eval-${modelArg}.md` : 'hasil-eval.md'}`);
const failures = [];
if (intentOk / total < MIN_INTENT_ACCURACY) failures.push(`akurasi tool < ${MIN_INTENT_ACCURACY * 100}%`);
if (wronglyWritten.length > 0) failures.push('ada salah catat');
if (wronglyRefused.length > MAX_WRONGLY_REFUSED) failures.push(`sah ditolak > ${MAX_WRONGLY_REFUSED}`);
if (pricingOk !== pricingRows.length) failures.push('ada label harga atau potongan yang meleset');
if (mixedWrong.length) failures.push('ada penerima campuran yang lolos atau penjualan sah yang dianggap campuran');
if (failures.length) {
    console.error(`GAGAL: ${failures.join('; ')}`);
    process.exit(1);
}
