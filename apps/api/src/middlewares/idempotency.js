import Joi from 'joi';
import { HttpException } from '../exceptions/http-exception.js';

// Header Idempotency-Key wajib berisi UUID untuk aksi simpan tertentu (kontrak §1).
const keySchema = Joi.string().trim().guid().required().label('Idempotency-Key');

export function requireIdempotencyKey(req, res, next) {
    const { value, error } = keySchema.validate(req.get('Idempotency-Key'));
    if (error) {
        return next(new HttpException({
            status: 400, title: 'Bad Request', code: 'INVALID_REQUEST',
            detail: 'Header Idempotency-Key wajib berisi UUID.',
            errors: [{ path: '/headers/idempotency-key', message: error.message }],
        }));
    }
    req.idempotencyKey = value;
    return next();
}
requireIdempotencyKey.openapi = { idempotency: true };
