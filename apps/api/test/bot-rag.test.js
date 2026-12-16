// RAG profil usaha dan SOP (src/bot/knowledge): pencarian, penyusunan jawaban, cadangan, dan sambungan ke
// penerjemah bot. Tanpa database dan tanpa jaringan.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    businessProfileSection, isDraft, loadKnowledge, parseKnowledge, readKnowledgeFile, retrieve, tokenize,
} from '../src/bot/knowledge/knowledge.js';
import {
    buildRagRequest, createGeminiProfileComposer, createProfileAnswerer, DRAFT_NOTE, parseRagResponse,
    PROFILE_NOT_FOUND_REPLY,
} from '../src/bot/knowledge/rag.js';
import { createLocalInterpreter, PROFILE_NOT_READY } from '../src/bot/nlu/interpreter.js';
import { LlmError } from '../src/bot/nlu/llm.js';

const PROFILE_ENV = {
    PUBLIC_BUSINESS_NAME: 'Sony Snack',
    PUBLIC_BUSINESS_ADDRESS: 'Jl. Uji No. 1',
    PUBLIC_BUSINESS_MAPS_URL: 'https://maps.google.com/?q=uji',
    PUBLIC_CONTACT_NAME: 'Kontak Uji',
    PUBLIC_WHATSAPP_NUMBER: '+62 800-0000-0000',
};
const sections = loadKnowledge({ env: PROFILE_ENV });
const ids = (hits) => hits.map((h) => h.section.id);

test('parseKnowledge membaca judul, kata kunci, dan isi; catatan penulis di atas dilewati', () => {
    const parsed = parseKnowledge('# Judul berkas\nCatatan penulis.\n\n## Tutup buku\nKata kunci: tutup buku, closing\n\n'
        + 'Tidak ada tutup buku.\nTransaksi boleh dikoreksi.\n\n## Kosong\nKata kunci: x\n');
    assert.deepEqual(parsed, [{
        id: 'tutup-buku', title: 'Tutup buku', keywords: ['tutup buku', 'closing'],
        text: 'Tidak ada tutup buku. Transaksi boleh dikoreksi.',
    }]);
});

test('berkas profil-sop.md terbaca, id unik, dan tidak memuat angka uang', () => {
    const fromFile = loadKnowledge({ env: {} });
    assert.ok(fromFile.length >= 10);
    assert.equal(new Set(fromFile.map((s) => s.id)).size, fromFile.length);
    for (const s of fromFile) {
        assert.ok(s.keywords.length > 0, `${s.id} tanpa kata kunci`);
        assert.doesNotMatch(s.text, /Rp\s?\d/, `${s.id} memuat nominal rupiah`);
    }
});

test('alamat dan kontak diambil dari env PUBLIC_*; tanpa env lengkap bagian itu tidak ada', () => {
    const section = businessProfileSection(PROFILE_ENV);
    assert.match(section.text, /Jl\. Uji No\. 1/);
    assert.match(section.text, /\+6280000000000/);
    assert.equal(businessProfileSection({}), null);
    assert.equal(loadKnowledge({ env: {} }).some((s) => s.id === 'alamat-dan-kontak'), false);
});

test('tokenize membuang kata umum, akhiran -nya, dan menyamakan ejaan kedaluwarsa', () => {
    assert.deepEqual(tokenize('Kalau barang rusak, returnya gimana?'), ['barang', 'rusak', 'retur']);
    assert.deepEqual(tokenize('brg kadaluarsa'), ['barang', 'kedaluwarsa']);
});

for (const [question, expected] of [
    ['alamat gudang dimana?', 'alamat-dan-kontak'],
    ['kapan biasanya stok bulanan dihitung?', 'stok-bulanan-hitung-stok-fisik'],
    ['kalau salah catat gimana benerinnya', 'koreksi-transaksi'],
    ['1 bal isinya berapa pak?', 'pecah-kemasan-bal-jadi-pak'],
    ['ada tutup buku ga', 'tutup-buku'],
]) {
    test(`retrieve: "${question}" -> ${expected}`, () => {
        const hits = retrieve(question, sections);
        assert.equal(ids(hits)[0], expected);
        assert.equal(hits[0].strong, true);
    });
}

test('retrieve: frasa kata kunci harus cocok utuh untuk dianggap kuat ("minggu" bukan "minggu depan")', () => {
    const hits = retrieve('hari minggu buka ga?', sections);
    assert.equal(hits.some((h) => h.strong), false);
    assert.deepEqual(retrieve('dan yang itu apa', sections), []);
});

test('answerer: jawaban Gemini dipakai bila menyebut sumber yang ikut diambil', async () => {
    let seen;
    const answerer = createProfileAnswerer({ draft: false,
        sections,
        composer: { async compose(input) {
            seen = input;
            return { ada_jawaban: true, jawaban: 'Tidak ada tutup buku.', sumber: ['tutup-buku'], model: 'm1' };
        } },
    });
    const res = await answerer.answer('ada tutup buku ga');
    assert.equal(res.mode, 'llm');
    assert.deepEqual(res.sources, ['tutup-buku']);
    assert.equal(res.answer_text, 'Tidak ada tutup buku.\n\n(Sumber: Tutup buku)');
    assert.equal(seen.question, 'ada tutup buku ga');
    assert.ok(seen.passages.length <= 3);
    assert.ok(seen.passages.every((p) => typeof p.text === 'string'));
});

test('answerer: ada_jawaban=false menjadi "belum ada info", tidak mengarang', async () => {
    const answerer = createProfileAnswerer({ draft: false,
        sections, composer: { compose: async () => ({ ada_jawaban: false, jawaban: '', sumber: [] }) },
    });
    const res = await answerer.answer('jam buka gudang jam berapa?');
    assert.equal(res.mode, 'tidak_ada');
    assert.equal(res.answer_text, PROFILE_NOT_FOUND_REPLY);
});

test('answerer: tanpa bagian yang cocok, Gemini tidak dipanggil', async () => {
    let called = false;
    const answerer = createProfileAnswerer({ draft: false, sections, composer: { compose: async () => { called = true; } } });
    assert.equal((await answerer.answer('berdiri tahun berapa')).mode, 'tidak_ada');
    assert.equal(called, false);
});

test('answerer: sumber yang tidak ikut diambil tidak dipercaya, turun ke kutipan', async () => {
    const answerer = createProfileAnswerer({ draft: false,
        sections,
        composer: { compose: async () => ({ ada_jawaban: true, jawaban: 'Buka jam 8.', sumber: ['jam-buka'] }) },
    });
    const res = await answerer.answer('ada tutup buku ga');
    assert.equal(res.mode, 'kutipan');
    assert.equal(res.reason, 'sumber_tidak_sah');
    assert.match(res.answer_text, /^Dari catatan "Tutup buku":\n/);
    assert.doesNotMatch(res.answer_text, /jam 8/);
});

test('answerer: Gemini gagal -> kutip bagian kuat, atau belum ada info bila tidak ada yang kuat', async () => {
    const answerer = createProfileAnswerer({ draft: false,
        sections, composer: { compose: async () => { throw new LlmError('LLM gagal (m: 429)'); } },
    });
    const strong = await answerer.answer('kapan stok bulanan dihitung');
    assert.equal(strong.mode, 'kutipan');
    assert.equal(strong.reason, 'llm_gagal');
    assert.deepEqual(strong.sources, ['stok-bulanan-hitung-stok-fisik']);
    const weak = await answerer.answer('hari minggu buka ga?');
    assert.equal(weak.mode, 'tidak_ada');
});

test('dokumen berstatus DRAF: jawaban diberi tanda belum disetujui, "belum ada info" tidak', async () => {
    assert.equal(isDraft(readKnowledgeFile()), true);
    assert.equal(isDraft('# x\nStatus: disetujui Mas Sony 20 Des 2026\n\n## A\nisi'), false);
    const composer = { compose: async () => ({ ada_jawaban: true, jawaban: 'Tidak ada.', sumber: ['tutup-buku'] }) };
    const answered = await createProfileAnswerer({ sections, composer }).answer('ada tutup buku ga');
    assert.ok(answered.answer_text.endsWith(`\n${DRAFT_NOTE}`));
    const none = await createProfileAnswerer({ sections, composer }).answer('berdiri tahun berapa');
    assert.equal(none.answer_text, PROFILE_NOT_FOUND_REPLY);
});

test('buildRagRequest: hanya pertanyaan dan catatan yang dikirim, keluaran JSON terstruktur', () => {
    const body = buildRagRequest({ question: 'tutup buku?', passages: [sections[1]] });
    const input = JSON.parse(body.contents[0].parts[0].text);
    assert.deepEqual(Object.keys(input), ['pertanyaan', 'catatan']);
    assert.deepEqual(Object.keys(input.catatan[0]), ['id', 'judul', 'isi']);
    assert.equal(body.generationConfig.responseMimeType, 'application/json');
    assert.equal(body.generationConfig.temperature, 0);
    assert.equal(body.tools, undefined);
});

test('parseRagResponse menolak jawaban yang bukan JSON atau tanpa ada_jawaban', () => {
    const wrap = (text) => ({ candidates: [{ content: { parts: [{ text }] } }] });
    assert.deepEqual(parseRagResponse(wrap('{"ada_jawaban":true,"jawaban":" Ya. ","sumber":["a",1]}')),
        { ada_jawaban: true, jawaban: 'Ya.', sumber: ['a'] });
    assert.throws(() => parseRagResponse(wrap('bukan json')), LlmError);
    assert.throws(() => parseRagResponse(wrap('{"jawaban":"x"}')), LlmError);
});

test('composer Gemini: 429 pindah ke model cadangan, tanpa kunci langsung gagal', async () => {
    const calls = [];
    const http = { async post(url) {
        calls.push(url);
        if (url.includes('utama')) throw Object.assign(new Error('quota'), { response: { status: 429 } });
        return { data: { candidates: [{ content: { parts: [{ text: '{"ada_jawaban":false,"jawaban":"","sumber":[]}' }] } }] } };
    } };
    const composer = createGeminiProfileComposer({ apiKey: 'k', models: ['utama', 'cadangan'], http });
    const out = await composer.compose({ question: 'q', passages: [] });
    assert.equal(out.model, 'cadangan');
    assert.equal(calls.length, 2);
    await assert.rejects(createGeminiProfileComposer({ apiKey: '', models: ['m'], http }).compose({ question: 'q', passages: [] }),
        LlmError);
});

function fakePrisma() {
    return {
        product: { findMany: async () => [{ id: 'p1', sku: 'SKU-1', name: 'Basreng', unit: 'bal', stock: 5 }] },
        partner: { findMany: async () => [{ name: 'Toko Uji' }] },
    };
}
const infoChooser = { chooseTool: async () => ({ name: 'info_usaha', args: { pertanyaan: 'x' }, model: 'm1' }) };

test('interpreter: tanya_profil memakai RAG; nama mitra disamarkan sebelum dicari dan dikembalikan di jawaban', async () => {
    let asked;
    const profileAnswerer = { async answer(question) {
        asked = question;
        return { answer_text: 'Untuk MITRA_1, lihat Koreksi Transaksi.', sources: ['koreksi-transaksi'], mode: 'llm' };
    } };
    const result = await createLocalInterpreter({ prisma: fakePrisma(), chooser: infoChooser, profileAnswerer })
        .interpret({ text: 'salah catat buat Toko Uji gimana benerinnya', business_date: '2026-12-16' });
    assert.equal(asked, 'salah catat buat MITRA_1 gimana benerinnya');
    assert.equal(result.intent, 'tanya_profil');
    assert.equal(result.answer_text, 'Untuk Toko Uji, lihat Koreksi Transaksi.');
    assert.deepEqual(result.profile_sources, ['koreksi-transaksi']);
    assert.equal(result.profile_mode, 'llm');
});

test('interpreter: tanpa profileAnswerer tanya_profil tetap menjawab belum tersedia', async () => {
    const result = await createLocalInterpreter({ prisma: fakePrisma(), chooser: infoChooser })
        .interpret({ text: 'alamat gudang', business_date: '2026-12-16' });
    assert.equal(result.answer_text, PROFILE_NOT_READY);
});
