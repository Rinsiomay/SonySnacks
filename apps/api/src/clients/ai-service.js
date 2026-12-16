import axios from 'axios';
import Joi from 'joi';
import { parseYmd } from '../utils/business-date.js';

// Klien HTTP ke ai-service (kontrak §12): Express mengirim isi pesan, ai-service
// mengembalikan terjemahan terstruktur. Jawaban divalidasi Joi di batas kepercayaan ini.

const interpretResponseSchema = Joi.object({
    intent: Joi.string().valid('catat_penjualan', 'catat_barang_masuk', 'cek_stok', 'tanya_profil', 'di_luar_konteks').required(),
    items: Joi.array().items(Joi.object({
        product_name_raw: Joi.string().allow('').required(),
        product_id: Joi.string().allow(null),
        matched: Joi.boolean().required(),
        quantity: Joi.number().allow(null),
        unit: Joi.string().allow(null, ''),
        stock: Joi.number().integer().allow(null),
    }).unknown(true)).required(),
    partner_name_raw: Joi.string().allow(null, ''),
    missing_fields: Joi.array().items(Joi.string().valid('produk', 'jumlah', 'penerima')).required(),
    answer_text: Joi.string().allow(null, ''),
    // Tanggal ISO YYYY-MM-DD yang benar-benar ada di kalender, atau null/absen (kontrak §12).
    mentioned_date: Joi.string().allow(null)
        .custom((v, helpers) => (v === null || parseYmd(v) ? v : helpers.error('any.invalid'))),
}).unknown(true);

// Isi forecasts divalidasi ketat lagi oleh validateForecastPayload sebelum ditulis; di sini cukup bentuk luarnya.
const forecastResponseSchema = Joi.object({
    as_of_date: Joi.string().required(),
    model: Joi.string().required(),
    forecasts: Joi.array().items(Joi.object().unknown(true)).min(1).required(),
    intervals: Joi.array().items(Joi.object().unknown(true)).required(),
    guidance: Joi.string().allow('').required(),
}).unknown(true);

// Pencarian vektor RAG profil/SOP (POST /internal/profile/search): hanya id bagian dan skor kemiripan.
const profileSearchResponseSchema = Joi.object({
    hits: Joi.array().items(Joi.object({
        id: Joi.string().required(),
        score: Joi.number().min(-1.001).max(1.001).required(),
    }).unknown(true)).required(),
    embedding_model: Joi.string().required(),
    vector_store: Joi.string().required(),
}).unknown(true);

export class AiServiceError extends Error {
    constructor(message, cause) {
        super(message);
        this.name = 'AiServiceError';
        this.cause = cause;
    }
}

// internalKey dikirim di header X-Internal-Key pada setiap panggilan (kontrak §12 "Gerbang masuk").
// Kunci kosong: tidak ada yang diteruskan, pemanggil membalas layanan AI belum tersedia.
export function createAiServiceClient({ baseURL, timeout, internalKey }) {
    const http = axios.create({ baseURL, timeout });
    return {
        async interpret({ message_id, text, business_date }) {
            if (!internalKey) throw new AiServiceError('AI_SERVICE_INTERNAL_KEY belum diisi');
            let res;
            try {
                res = await http.post('/internal/interpret', { message_id, text, business_date },
                    { headers: { 'X-Internal-Key': internalKey } });
            } catch (err) {
                throw new AiServiceError(`ai-service gagal: ${err.response?.status ?? err.code ?? 'network'}`, err);
            }
            const { error, value } = interpretResponseSchema.validate(res.data);
            if (error) throw new AiServiceError(`jawaban ai-service tidak sesuai kontrak: ${error.message}`, error);
            return value;
        },
        // RAG profil/SOP: embedding Gemini + FAISS di ai-service. sections = [{ id, title, text }].
        async profileSearch({ question, sections, limit = 3 }) {
            if (!internalKey) throw new AiServiceError('AI_SERVICE_INTERNAL_KEY belum diisi');
            let res;
            try {
                res = await http.post('/internal/profile/search', { question, sections, limit },
                    { headers: { 'X-Internal-Key': internalKey } });
            } catch (err) {
                throw new AiServiceError(`ai-service profile search gagal: ${err.response?.status ?? err.code ?? 'network'}`, err);
            }
            const { error, value } = profileSearchResponseSchema.validate(res.data);
            if (error) throw new AiServiceError(`jawaban profile search tidak sesuai kontrak: ${error.message}`, error);
            return value;
        },
        // Perkiraan omzet (POST /internal/forecast). Fitting model butuh beberapa detik: timeout sendiri.
        async forecast({ as_of_date, model, history }, { timeoutMs = 120000 } = {}) {
            if (!internalKey) throw new AiServiceError('AI_SERVICE_INTERNAL_KEY belum diisi');
            let res;
            try {
                res = await http.post('/internal/forecast', { as_of_date, model, history },
                    { headers: { 'X-Internal-Key': internalKey }, timeout: timeoutMs });
            } catch (err) {
                const detail = err.response?.data?.detail ? `: ${err.response.data.detail}` : '';
                throw new AiServiceError(`ai-service forecast gagal: ${err.response?.status ?? err.code ?? 'network'}${detail}`, err);
            }
            const { error, value } = forecastResponseSchema.validate(res.data);
            if (error) throw new AiServiceError(`jawaban forecast tidak sesuai kontrak: ${error.message}`, error);
            return value;
        },
    };
}
