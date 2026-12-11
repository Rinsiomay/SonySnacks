import { randomUUID } from 'node:crypto';

// Penyimpanan token pratinjau penjualan (kontrak §6): berlaku 10 menit, terikat admin,
// draft ternormalisasi (draftHash) dan angka/proyeksi yang ditampilkan (impactHash).
// ERD tidak punya tabel pratinjau, jadi disimpan di memori proses API. Restart proses
// menghapus pratinjau; klien mendapat PREVIEW_EXPIRED dan memeriksa ulang.
export const PREVIEW_TTL_MS = 10 * 60 * 1000;

export function createSalePreviewStore({ now = Date.now, ttlMs = PREVIEW_TTL_MS } = {}) {
    const records = new Map();
    return {
        issue({ adminId, draftHash, impactHash }) {
            const current = now();
            for (const [token, record] of records) {
                if (record.expiresAt <= current) records.delete(token);
            }
            const token = randomUUID();
            const expiresAt = current + ttlMs;
            records.set(token, { adminId, draftHash, impactHash, expiresAt });
            return { token, expiresAt: new Date(expiresAt) };
        },
        find(token, adminId) {
            const record = records.get(token);
            if (!record || record.adminId !== adminId || record.expiresAt <= now()) return null;
            return record;
        },
        remove(token) {
            records.delete(token);
        },
    };
}

export const defaultSalePreviewStore = createSalePreviewStore();
