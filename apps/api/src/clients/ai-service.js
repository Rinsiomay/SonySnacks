import axios from 'axios';
import Joi from 'joi';

// Klien HTTP ke ai-service (kontrak §12): Express mengirim isi pesan, ai-service
// mengembalikan terjemahan terstruktur. Jawaban divalidasi Joi di batas kepercayaan ini.

const interpretResponseSchema = Joi.object({
    intent: Joi.string().valid('catat_penjualan', 'cek_stok', 'tanya_profil', 'di_luar_konteks').required(),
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
}).unknown(true);

export class AiServiceError extends Error {
    constructor(message, cause) {
        super(message);
        this.name = 'AiServiceError';
        this.cause = cause;
    }
}

export function createAiServiceClient({ baseURL, timeout }) {
    const http = axios.create({ baseURL, timeout });
    return {
        async interpret({ message_id, text, business_date }) {
            let res;
            try {
                res = await http.post('/internal/interpret', { message_id, text, business_date });
            } catch (err) {
                throw new AiServiceError(`ai-service gagal: ${err.response?.status ?? err.code ?? 'network'}`, err);
            }
            const { error, value } = interpretResponseSchema.validate(res.data);
            if (error) throw new AiServiceError(`jawaban ai-service tidak sesuai kontrak: ${error.message}`, error);
            return value;
        },
    };
}
