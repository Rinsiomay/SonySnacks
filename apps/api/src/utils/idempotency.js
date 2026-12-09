import { createHash } from 'node:crypto';
import { HttpException } from '../exceptions/http-exception.js';

// Idempotensi aksi simpan (kontrak §1 "Error dan pengiriman ulang"). Semua fungsi
// menerima klien transaksi Prisma, supaya hasil sukses tersimpan bersama perubahan data.
export const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

// Pemanggil menyusun payload dengan urutan key tetap.
export function hashRequest(payload) {
    return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

// Kunci giliran per (user, operasi, key): dua permintaan identik yang datang bersamaan
// menunggu di sini, jadi yang kedua membaca respons tersimpan alih-alih menabrak unique index.
export async function lockIdempotencyKey(tx, { userId, operation, requestKey }) {
    const key = `idempotency:${userId}:${operation}:${requestKey}`;
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))::text AS locked`;
}

// Kembalikan respons tersimpan untuk key + payload identik, null bila belum ada,
// atau 422 IDEMPOTENCY_KEY_REUSED bila key dipakai untuk payload lain.
export async function findReplay(tx, { userId, operation, requestKey, requestHash }) {
    await tx.idempotencyRequest.deleteMany({
        where: { userId, operation, requestKey, expiresAt: { lte: new Date() } },
    });
    let row;
    try {
        row = await tx.idempotencyRequest.findUnique({
            where: { userId_operation_requestKey: { userId, operation, requestKey } },
        });
    } catch (err) {
        if (err?.code === 'P2002') {
            throw new HttpException({
                status: 409, title: 'Conflict', code: 'IDEMPOTENCY_IN_PROGRESS',
                detail: 'Permintaan dengan kunci ini masih diproses. Coba lagi sebentar.',
            });
        }
        throw err;
    }
   
    if (!row) return null;
    if (row.requestHash !== requestHash) {
        throw new HttpException({
            status: 422, title: 'Unprocessable Entity', code: 'IDEMPOTENCY_KEY_REUSED',
            detail: 'Kunci idempotensi sudah dipakai untuk isian lain. Gunakan kunci baru.',
        });
    }
    return { status: row.responseStatus, body: row.responseBody };
}

export async function saveResult(tx, { userId, operation, requestKey, requestHash, status, body }) {
    await tx.idempotencyRequest.create({
        data: {
            userId, operation, requestKey, requestHash,
            responseStatus: status,
            responseBody: body,
            expiresAt: new Date(Date.now() + IDEMPOTENCY_TTL_MS),
        },
    });
}
