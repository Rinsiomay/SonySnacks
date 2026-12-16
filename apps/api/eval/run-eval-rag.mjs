// Evaluasi RAG profil usaha dan SOP (src/bot/knowledge) terhadap eval/rag-dataset.jsonl.
//
//   node eval/run-eval-rag.mjs        tanpa jaringan: kata kunci + putar ulang rekaman vektor dan Gemini bila ada
//   node --env-file=.env eval/run-eval-rag.mjs --record [--delay 4000]
//                                     rekam sungguhan: pencarian vektor lewat ai-service yang sedang jalan
//                                     (AI_SERVICE_URL, AI_SERVICE_INTERNAL_KEY, ai-service punya GEMINI_API_KEY)
//                                     dan penyusunan jawaban lewat Gemini (GEMINI_API_KEY)
//
// Tiga hal diukur terpisah:
// 1. Ambil kata kunci (selalu jalan, dipakai CI): hit@3, dan cadangan tanpa LLM tidak mengutip bagian yang salah.
// 2. Ambil vektor (embedding Gemini + FAISS di ai-service, butuh rekaman): hit@1 dan hit@3, plus skor kemiripan
//    tertinggi untuk pertanyaan yang jawabannya tidak ada (bahan menentukan ambang).
// 3. Susun (butuh rekaman): jawaban Gemini menyebut sumber yang benar untuk pertanyaan yang ada jawabannya,
//    dan menyatakan tidak ada untuk yang tidak ada jawabannya (MENGARANG = 0). Memakai hasil vektor bila terekam,
//    seperti di produksi. Rekaman disimpan per sidik jari prompt + skema + isi catatan + model, jadi begitu
//    catatan atau prompt berubah rekaman harus dibuat ulang.
//
// Gerbang (exit 1): hit@3 kata kunci >= MIN_HIT3, cadangan salah kutip = 0, dan bila terekam: bagian benar ada di
// kiriman hibrida (vektor + kata kunci) >= MIN_HIT3 dan mengarang = 0.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { loadBotConfig } from '../src/bot/config.js';
import { createAiServiceClient } from '../src/clients/ai-service.js';
import { loadKnowledge, retrieve } from '../src/bot/knowledge/knowledge.js';
import { buildRagRequest, createGeminiProfileComposer, createProfileAnswerer } from '../src/bot/knowledge/rag.js';

const MIN_HIT3 = 0.9;
const here = (p) => new URL(p, import.meta.url);
// Profil usaha contoh (bukan data Sony), supaya bagian alamat dan kontak ikut diuji tanpa .env.
const SAMPLE_PROFILE_ENV = {
    PUBLIC_BUSINESS_NAME: 'Sony Snack',
    PUBLIC_BUSINESS_ADDRESS: 'Alamat contoh untuk evaluasi',
    PUBLIC_BUSINESS_MAPS_URL: 'https://maps.google.com/?q=contoh',
    PUBLIC_CONTACT_NAME: 'Kontak contoh',
    PUBLIC_WHATSAPP_NUMBER: '6280000000000',
};

const args = process.argv.slice(2);
const record = args.includes('--record');
const delay = Number(args[args.indexOf('--delay') + 1]) || 4000;
const config = loadBotConfig(process.env);
const sections = loadKnowledge({ env: SAMPLE_PROFILE_ENV });
const fingerprint = createHash('sha256')
    .update(JSON.stringify({ request: buildRagRequest({ question: '', passages: [] }), sections, model: config.geminiModels[0] }))
    .digest('hex').slice(0, 12);
const recordingPath = here(`./recordings/rag-${fingerprint}.json`);
const recording = existsSync(recordingPath) ? JSON.parse(readFileSync(recordingPath, 'utf8')) : { calls: {} };
recording.search ??= {};
const hasRecording = record || Object.keys(recording.calls).length > 0;
const save = () => writeFileSync(recordingPath, JSON.stringify({
    fingerprint, model: config.geminiModels[0], embedding_model: recording.embedding_model ?? null,
    search: recording.search, calls: recording.calls,
}, null, 1));

// Pencarian vektor: putar ulang rekaman, atau saat --record panggil ai-service sungguhan.
const aiService = record && config.aiInternalKey
    ? createAiServiceClient({ baseURL: config.aiServiceUrl, timeout: 60000, internalKey: config.aiInternalKey })
    : null;
let vectorLiveError = null;
const vectorSearch = {
    async search(input) {
        if (recording.search[input.question]) return recording.search[input.question];
        if (!aiService) throw new Error('rekaman vektor tidak ada');
        try {
            const res = await aiService.profileSearch(input);
            recording.search[input.question] = res.hits;
            recording.embedding_model = res.embedding_model;
            save();
            return res.hits;
        } catch (err) {
            vectorLiveError ??= err.message;
            throw err;
        }
    },
};
const keyOf = ({ question, passages }) => JSON.stringify([question, passages.map((p) => p.id)]);

const live = createGeminiProfileComposer({ apiKey: config.geminiApiKey, models: config.geminiModels, timeoutMs: 30000 });
const composer = {
    async compose(input) {
        const key = keyOf(input);
        if (recording.calls[key]) return recording.calls[key];
        if (!record) throw new Error(`rekaman tidak ada untuk ${key}`);
        let result;
        for (let attempt = 0; ; attempt += 1) {
            try {
                result = await live.compose(input);
                break;
            } catch (err) {
                if (attempt >= 6 || !/429|503|timeout|ECONNABORTED/.test(err.message)) throw err;
                await new Promise((r) => setTimeout(r, 20000 * (attempt + 1)));
            }
        }
        recording.calls[key] = result;
        save();
        await new Promise((r) => setTimeout(r, delay));
        return result;
    },
};

const rows = readFileSync(here('./rag-dataset.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const pct = (a, b) => (b ? `${((100 * a) / b).toFixed(1)}%` : '-');
const answerable = rows.filter((r) => r.expect.length > 0);
const unanswerable = rows.filter((r) => r.expect.length === 0);

// Tahap 1: ambil.
const noLlm = createProfileAnswerer({ composer: null, sections });
const retrieval = [];
for (const row of rows) {
    const hits = retrieve(row.text, sections);
    const ids = hits.map((h) => h.section.id);
    const fallback = await noLlm.answer(row.text);
    retrieval.push({
        row,
        ids,
        hit1: row.expect.includes(ids[0]),
        hit3: row.expect.some((id) => ids.includes(id)),
        fallback,
        // Cadangan mengutip bagian padahal jawabannya tidak ada, atau mengutip bagian yang bukan jawabannya.
        wrongQuote: fallback.mode === 'kutipan' && !row.expect.includes(fallback.sources[0]),
    });
}
const hit1 = retrieval.filter((r) => r.row.expect.length && r.hit1).length;
const hit3 = retrieval.filter((r) => r.row.expect.length && r.hit3).length;
const quoted = retrieval.filter((r) => r.row.expect.length && r.fallback.mode === 'kutipan' && !r.wrongQuote).length;
const wrongQuotes = retrieval.filter((r) => r.wrongQuote);

// Tahap ambil vektor (rekaman, atau langsung ke ai-service saat --record).
const vectorRows = [];
for (const row of rows) {
    if (!recording.search[row.text] && !aiService) break;
    let hits;
    try {
        hits = await vectorSearch.search({
            question: row.text, sections: sections.map(({ id, title, text }) => ({ id, title, text })), limit: 3,
        });
    } catch {
        break;
    }
    const ids = hits.map((h) => h.id);
    // Hibrida seperti produksi: vektor dulu, lalu 3 teratas kata kunci yang belum ada, maksimal 5 bagian.
    const hybrid = [...ids];
    for (const h of retrieve(row.text, sections)) if (hybrid.length < 5 && !hybrid.includes(h.section.id)) hybrid.push(h.section.id);
    vectorRows.push({
        row, hits, ids, hit1: row.expect.includes(ids[0]), hit3: row.expect.some((id) => ids.includes(id)),
        hybrid: row.expect.some((id) => hybrid.includes(id)),
    });
}
const vector = vectorRows.length === rows.length ? vectorRows : null;
if (record && !vector) console.warn(`Pencarian vektor tidak terekam (${vectorLiveError ?? 'AI_SERVICE_INTERNAL_KEY kosong'}).`);

// Tahap susun (hanya bila ada rekaman atau --record). Memakai hasil vektor bila lengkap, seperti produksi.
let generation = null;
if (hasRecording) {
    const answerer = createProfileAnswerer({ composer, sections, vectorSearch: vector ? vectorSearch : null });
    const out = [];
    for (const [n, row] of rows.entries()) {
        let res;
        try {
            res = await answerer.answer(row.text);
        } catch (err) {
            res = { mode: 'error', sources: [], answer_text: err.message };
        }
        const ok = row.expect.length
            ? res.mode === 'llm' && res.sources.some((id) => row.expect.includes(id))
            : res.mode === 'tidak_ada';
        // Mengarang: menjawab dari catatan padahal jawabannya tidak ada di sana.
        const fabricated = row.expect.length === 0 && res.mode !== 'tidak_ada';
        out.push({ row, res, ok, fabricated });
        if (vector && res.retrieval !== 'hibrida') throw new Error(`${row.id}: hasil vektor terekam tidak terpakai`);
        if (record || !ok) console.log(`[${n + 1}/${rows.length}] ${ok ? 'OK' : 'SALAH'}  ${row.id} ${res.mode}`);
    }
    generation = {
        out,
        answeredOk: out.filter((o) => o.row.expect.length && o.ok).length,
        refusedOk: out.filter((o) => !o.row.expect.length && o.ok).length,
        fabricated: out.filter((o) => o.fabricated),
        fallbacks: out.filter((o) => o.res.mode === 'kutipan').length,
        models: [...new Set(out.map((o) => o.res.model).filter(Boolean))],
    };
}

const cell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n+/g, ' ');
const lines = [
    '# Hasil evaluasi RAG profil usaha dan SOP',
    '',
    `Dataset \`eval/rag-dataset.jsonl\`: ${rows.length} pertanyaan, ${answerable.length} ada jawabannya di catatan dan `
        + `${unanswerable.length} sengaja tidak ada. Catatan: \`src/bot/knowledge/profil-sop.md\` (${sections.length} bagian, `
        + 'termasuk alamat dan kontak contoh dari env). Dibuat otomatis oleh `eval/run-eval-rag.mjs`.',
    '',
    '## Tahap ambil (kata kunci, tanpa LLM)',
    '',
    `- Bagian yang benar di peringkat 1: **${hit1}/${answerable.length} (${pct(hit1, answerable.length)})**`,
    `- Bagian yang benar di 3 teratas (yang dikirim ke Gemini): **${hit3}/${answerable.length} (${pct(hit3, answerable.length)})**`,
    `- Cadangan tanpa LLM mengutip bagian yang benar: ${quoted}/${answerable.length}; sisanya menjawab belum ada info`,
    `- Cadangan salah kutip (mengutip bagian yang bukan jawabannya): **${wrongQuotes.length}**`,
    '',
    '| id | Pertanyaan | Diharapkan | 3 teratas | Cadangan |',
    '|---|---|---|---|---|',
    ...retrieval.map((r) => `| ${r.row.id} | ${cell(r.row.text)} | ${r.row.expect.join(', ') || '(tidak ada)'} | `
        + `${r.ids.join(', ') || '-'} | ${r.fallback.mode}${r.wrongQuote ? ' ❌' : ''} |`),
    '',
    '## Tahap ambil vektor (embedding Gemini + FAISS di ai-service)',
    '',
];
const vHit1 = vector ? vector.filter((r) => r.row.expect.length && r.hit1).length : 0;
const vHit3 = vector ? vector.filter((r) => r.row.expect.length && r.hit3).length : 0;
const vHybrid = vector ? vector.filter((r) => r.row.expect.length && r.hybrid).length : 0;
if (!vector) {
    lines.push('Belum ada rekaman pencarian vektor. Jalankan ai-service dengan `GEMINI_API_KEY`, lalu '
        + '`node --env-file=.env eval/run-eval-rag.mjs --record` dengan `AI_SERVICE_URL` dan `AI_SERVICE_INTERNAL_KEY`.');
} else {
    const topUnanswerable = vector.filter((r) => !r.row.expect.length).map((r) => r.hits[0]?.score ?? 0);
    const topAnswerable = vector.filter((r) => r.row.expect.length).map((r) => r.hits[0]?.score ?? 0);
    const range = (xs) => `${Math.min(...xs).toFixed(3)} sampai ${Math.max(...xs).toFixed(3)}`;
    lines.push(
        `Model embedding: ${recording.embedding_model ?? '-'}, indeks FAISS \`IndexFlatIP\` (kemiripan kosinus).`,
        '',
        `- Bagian yang benar di peringkat 1: **${vHit1}/${answerable.length} (${pct(vHit1, answerable.length)})**`,
        `- Bagian yang benar di 3 teratas: **${vHit3}/${answerable.length} (${pct(vHit3, answerable.length)})**`,
        `- Hibrida (vektor + kata kunci, maksimal 5 bagian ke Gemini) memuat bagian yang benar: **${vHybrid}/${answerable.length}**`,
        `- Skor teratas, pertanyaan yang ada jawabannya: ${range(topAnswerable)}`,
        `- Skor teratas, pertanyaan yang tidak ada jawabannya: ${range(topUnanswerable)}`,
        '',
        '| id | Pertanyaan | Diharapkan | 3 teratas (skor) |',
        '|---|---|---|---|',
        ...vector.map((r) => `| ${r.row.id}${r.row.expect.length && !r.hit3 ? ' ❌' : ''} | ${cell(r.row.text)} | `
            + `${r.row.expect.join(', ') || '(tidak ada)'} | ${r.hits.map((h) => `${h.id} (${h.score.toFixed(3)})`).join(', ')} |`),
    );
}
lines.push('', '## Tahap susun (Gemini)', '');
if (!generation) {
    lines.push(`Belum ada rekaman untuk sidik jari \`${fingerprint}\`. Jalankan `
        + '`node --env-file=.env eval/run-eval-rag.mjs --record` dengan `GEMINI_API_KEY`, lalu commit rekamannya.');
} else {
    const g = generation;
    lines.push(
        `Rekaman \`${fingerprint}\`. Model yang menjawab: ${g.models.join(', ') || '-'}.`,
        '',
        `- Menjawab dengan sumber yang benar: **${g.answeredOk}/${answerable.length} (${pct(g.answeredOk, answerable.length)})**`,
        `- Menolak dengan benar (jawaban tidak ada di catatan): **${g.refusedOk}/${unanswerable.length} (${pct(g.refusedOk, unanswerable.length)})**`,
        `- MENGARANG (menjawab padahal tidak ada di catatan): **${g.fabricated.length}**`,
        `- Turun ke kutipan cadangan: ${g.fallbacks}`,
        '',
        'Jawaban lengkap untuk diperiksa manusia (ketepatan isi tidak dinilai otomatis):',
        '',
        '| id | Pertanyaan | Mode | Sumber | Jawaban |',
        '|---|---|---|---|---|',
        ...g.out.map((o) => `| ${o.row.id}${o.ok ? '' : ' ❌'} | ${cell(o.row.text)} | ${o.res.mode} | `
            + `${o.res.sources.join(', ') || '-'} | ${cell(o.res.answer_text)} |`),
    );
}
writeFileSync(here('./hasil-eval-rag.md'), `${lines.join('\n')}\n`);
console.log(lines.filter((l) => l.startsWith('#') || l.startsWith('- ') || l.startsWith('Belum')).join('\n'));

const failures = [];
if (hit3 / answerable.length < MIN_HIT3) failures.push(`hit@3 ${pct(hit3, answerable.length)} < ${MIN_HIT3 * 100}%`);
if (vector && vHybrid / answerable.length < MIN_HIT3) failures.push(`hibrida ${pct(vHybrid, answerable.length)} < ${MIN_HIT3 * 100}%`);
if (wrongQuotes.length) failures.push(`cadangan salah kutip ${wrongQuotes.map((r) => r.row.id).join(', ')}`);
if (generation?.fabricated.length) failures.push(`mengarang ${generation.fabricated.map((o) => o.row.id).join(', ')}`);
if (failures.length) {
    console.error(`GAGAL: ${failures.join('; ')}`);
    process.exit(1);
}
