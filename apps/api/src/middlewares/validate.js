import Joi from 'joi';
import { sendProblem } from '../utils/problem.js';
// Validasi input berbasis Joi sebelum request mencapai handler.
// Hasil tervalidasi disimpan di req.validatedQuery / req.validatedParams —
// req.query dan req.params tidak ditimpa (getter di Express, mode strict ESM).
// Gagal → 422 VALIDATION_ERROR dengan daftar field (kontrak §1).
// Skema ditempel di middleware (properti openapi) supaya src/docs/openapi.js membangkitkan dokumentasi
// dari validasi yang benar-benar dipakai, bukan salinan yang bisa basi.
const describeFor = (where, schema, mw) => Object.assign(mw, { openapi: { in: where, schema } });
export function validateQuery(schema) {
    return describeFor('query', schema, (req, res, next) => {
        const { value, error } = schema.validate(req.query, {
            abortEarly: false,
            convert: true,
            stripUnknown: true,
        });
        if (error) {
            return sendProblem(res, {
                status: 422,
                title: 'Unprocessable Entity',
                code: 'VALIDATION_ERROR',
                detail: 'Parameter permintaan tidak valid.',
                errors: error.details.map((d) => ({
                    path: `/${d.path.join('/')}`,
                    message: d.message,
                })),
            });
        }
        req.validatedQuery = value;
        return next();
    });
}
export function validateParams(schema) {
    return describeFor('path', schema, (req, res, next) => {
        const { value, error } = schema.validate(req.params, {
            abortEarly: false,
            convert: true,
        });
        if (error) {
            return sendProblem(res, {
                status: 422,
                title: 'Unprocessable Entity',
                code: 'VALIDATION_ERROR',
                detail: 'Parameter permintaan tidak valid.',
                errors: error.details.map((d) => ({
                    path: `/${d.path.join('/')}`,
                    message: d.message,
                })),
            });
        }
        req.validatedParams = value;
        return next();
    });
}
export function validateBody(schema) {
    return describeFor('body', schema, (req, res, next) => {
        const { value, error } = schema.validate(req.body ?? {}, {
            abortEarly: false,
            convert: true,
            stripUnknown: true,
        });
        if (error) {
            return sendProblem(res, {
                status: 422,
                title: 'Unprocessable Entity',
                code: 'VALIDATION_ERROR',
                detail: 'Body permintaan tidak valid.',
                errors: error.details.map((d) => ({
                    path: `/${d.path.join('/')}`,
                    message: d.message,
                })),
            });
        }
        req.validatedBody = value;
        return next();
    });
}