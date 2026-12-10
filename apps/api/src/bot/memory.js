// Penyimpanan sementara bot di memori proses Express (keputusan AI-02 Q-AI-2):
// draf penjualan per nomor pemilik dan id pesan yang sudah diproses, umur 10 menit
// (masa berlaku preview kontrak §6). Hilang saat restart, hanya untuk satu proses.

export function createBotMemory({ ttlMs = 600000, now = () => Date.now() } = {}) {
    const seen = new Map(); // messageId -> waktu pertama diterima
    const drafts = new Map(); // sender -> draft

    function purgeSeen(current) {
        for (const [id, at] of seen) {
            if (current - at > ttlMs) seen.delete(id);
        }
    }

    return {
        ttlMs,
        now,
        // false bila id sudah pernah diterima dalam rentang TTL.
        markSeen(id) {
            const current = now();
            purgeSeen(current);
            if (seen.has(id)) return false;
            seen.set(id, current);
            return true;
        },
        // Mengembalikan draf walau sudah kedaluwarsa; pemanggil yang memeriksa expiresAt.
        getDraft(sender) {
            return drafts.get(sender) ?? null;
        },
        setDraft(sender, draft) {
            const stored = { ...draft, expiresAt: now() + ttlMs };
            drafts.set(sender, stored);
            return stored;
        },
        deleteDraft(sender) {
            drafts.delete(sender);
        },
    };
}
