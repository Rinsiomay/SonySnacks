import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { HttpException } from '../exceptions/http-exception.js';

//Foto produk (FS-04, kontrak §3 "POST /products/photo-uploads").
// Berkas disimpan di disk; metadata kecil (pemilik + kadaluwarsa) di berkas .json
// Nama berkas selalu UUID + ekstensi tetap: tidak ada input pengguna yang masuk ke path.
export const UPLOAD_TTL_MS = 24 * 60 * 60 * 1000;
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
export const PHOTO_BASE_PATH = '/api/v1/uploads/products';

const EXTENSIONS = {
    'image/jpeg' : 'jpg',
    'image/png' : 'png',
    'image/webp' : 'webp'
};
const MIME_BY_EXTENSION = {
    jpg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp'
};
const DEFAULT_DIR = fileURLToPath(new URL('../../uploads', import.meta.url));

const root = () => process.env.UPLOAD_DIR || DEFAULT_DIR;
const photoDir = () => join(root(), 'products');
const metaDir = () => join(root(), 'meta');
const isUuid = (value) => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

export function isPhotoFileName(file) {
    return typeof file === 'string' && /^[0-9a-f-]{36}\.(jpg|png|webp)$/i.test(file);
}

export function photoMime(file) {
    return MIME_BY_EXTENSION[file.slice(file.lastIndexOf('.') + 1).toLowerCase()] ?? null;
}

export function photoUrl(file) {
    return `${PHOTO_BASE_PATH}/${file}`;
}

// Jenis berkas ditentukan dari isi berkas, bukan dari header klien.
export function sniffMime(buffer) {
    if (buffer.length >= 3 && buffer[0] === 0xFF && buffer[1] === 0xD8 && buffer[2] === 0xFF) return 'image/jpeg';
    if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]))) return 'image/png';
    if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
    return null;
}

function validationError(field, message) {
    return new HttpException({
        status: 422, 
        title: 'Unprocessable Entity',
        code: 'VALIDATION_ERROR',
        detail: message,
        errors: [{ path: `/${field}`, message }],
    });
}

const uploadMissing = () => validationError('photo_upload_id', 'Unggahan foto tidak ditemukan atau sudah kadaluwarsa.');

// Bersihkan unggahan kedaluwarsa; dipanggil tiap ada unggahan baru.
async function sweepExpired() {
    let names;
    try {
        names = await readdir(metaDir());
    } catch {
        return;
    }
    const now = Date.now();
    for (const name of names) {
        if (!name.endsWith('.json')) continue;
        try {
            const meta = JSON.parse(await readFile(join(metaDir(), name), 'utf8'));
            if (Date.parse(meta.expiresAt) > now) continue;
            await rm(join(metaDir(), name), { force: true });
            if (isPhotoFileName(meta.file)) await rm(join(photoDir(), meta.file), { force: true });
        } catch {
            /* metadata rusak: abaikan, jangan gagalkan unggahan lain */ 
        }
    }
}

export async function saveUpload({ userId, sessionId, buffer }) {
    const mime = sniffMime(buffer);
    if (!mime) throw validationError('file', 'Foto harus berformat JPEG, PNG, atau WebP.');
    await mkdir(photoDir(), { recursive: true });
    await mkdir(metaDir(), { recursive: true });
    await sweepExpired();
    const uploadId = randomUUID();
    const file = `${uploadId}.${EXTENSIONS[mime]}`;
    const expiresAt = new Date(Date.now() + UPLOAD_TTL_MS);
    await writeFile(join(photoDir(), file), buffer);
    await writeFile(join(metaDir(), `${uploadId}.json`), JSON.stringify({
        userId,
        sessionId,
        file,
        expiresAt: expiresAt.toISOString(),
    }));
    return { 
        upload_id: uploadId,
        expires_at: expiresAt.toISOString(),
    };
}

// Pastikan unggahan milik pengguna itu dan belum kedaluwarsa; kembalikan nama berkasnya.
export async function claimUpload(uploadId, userId) {
    if (!isUuid(uploadId)) throw uploadMissing();
    let meta;
    try {
        meta = JSON.parse(await readFile(join(metaDir(), `${uploadId}.json`), 'utf8'));
    } catch {
        throw uploadMissing();
    }
    if (meta.userId !== userId || !isPhotoFileName(meta.file)) throw uploadMissing();
    if (Date.parse(meta.expiresAt) <= Date.now()) {
        await rm(join(metaDir(), `${uploadId}.json`), { force: true });
        await rm(join(photoDir(), meta.file), { force: true });
        throw uploadMissing();
    }
    return meta.file;
}

// Setelah produk tersimpan: unggahan tidak bisa dipakai ulang.
export async function releaseUpload(uploadId) {
    if (isUuid(uploadId)) await rm(join(metaDir(), `${uploadId}.json`), { force: true });
}

export async function readPhoto(file) {
    if (!isPhotoFileName(file)) return null;
    try {
        return await readFile(join(photoDir(), file));
    } catch {
        return null;
    }
}