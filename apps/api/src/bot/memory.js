import { randomUUID } from 'node:crypto';
// Penyimpanan sementara bot di memori proses Express (keputusan AI-02 Q-AI-2):
// draf penjualan per nomor pemilik dan id pesan yang sudah diproses, umur 10 menit
// (masa berlaku preview kontrak §6). Hilang saat restart, hanya untuk satu proses.

// Riwayat menyimpan pesan pengelola per nomor dan kedaluwarsa setelah historyTtlMs tanpa pesan baru.
export function createBotMemory({
    ttlMs = 600000, now = () => Date.now(), historyTtlMs = 1800000, historyTurns = 10,
} = {}) {
    const seen = new Map(); // messageId -> waktu pertama diterima
    const drafts = new Map(); // sender -> draft
    const histories = new Map(); // sender -> { at, turns: [{ role, text }] }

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
        // Setiap draf baru mendapat draftId unik, supaya konfirmasi lewat polling WAHA terikat
        // ke ringkasan yang benar-benar dilihat pemilik.
        setDraft(sender, draft) {
            const stored = { ...draft, draftId: randomUUID(), expiresAt: now() + ttlMs };
            drafts.set(sender, stored);
            return stored;
        },
        deleteDraft(sender) {
            drafts.delete(sender);
        },
        getHistory(sender) {
            const h = histories.get(sender);
            if (!h || now() - h.at > historyTtlMs) return [];
            return [...h.turns];
        },
        clearHistory(sender) {
            histories.delete(sender);
        },
        rememberUserMessage(sender, text) {
            const current = now();
            const h = histories.get(sender);
            const turns = h && current - h.at <= historyTtlMs ? h.turns : [];
            turns.push({ role: 'user', text: String(text) });
            histories.set(sender, { at: current, turns: turns.slice(-historyTurns) });
        },
    };
}
