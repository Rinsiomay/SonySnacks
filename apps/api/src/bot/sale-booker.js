import { bookSale, normalizeSaleDraft, previewSale } from '../controllers/sales.js';
import { defaultSalePreviewStore } from '../utils/sale-preview.js';
import { BOT_SALE_OPERATION } from './idempotency-key.js';

// Penjualan lewat bot (kontrak §12 butir 1–3): pratinjau dan simpan memakai fungsi yang sama
// dengan POST /sales/calculate-preview dan POST /sales (FS-06), jadi aturan harga, stok, dan
// pembukuan tidak ditulis ulang di sini. Galat FS-06 dilempar apa adanya (HttpException).
export function createSaleBooker({ prisma, previews = defaultSalePreviewStore }) {
    return {
        // SaleDraft ternormalisasi seperti dashboard: price_mode auto, tanpa potongan dan catatan.
        buildDraft({ transactionDate, buyer, items }) {
            return normalizeSaleDraft({
                transaction_date: transactionDate,
                buyer: buyer.type === 'partner' ? { type: 'partner', partner_id: buyer.partner_id } : { type: 'direct' },
                items: items.map((i) => ({ product_id: i.product_id, quantity: i.quantity, price_mode: 'auto' })),
            });
        },
        // Isi pratinjau POST /sales/calculate-preview (preview_token, items, totals, warnings).
        async preview(recorder, saleDraft) {
            const { body } = await previewSale(prisma, { recorder, draft: saleDraft, previews });
            return body;
        },
        // TransactionDetail penjualan; kunci yang sama memutar ulang hasil lama.
        async book(draft) {
            const { body } = await bookSale(prisma, {
                recorder: draft.recorded_by,
                draft: draft.sale_draft,
                previewToken: draft.preview_token,
                channel: 'whatsapp',
                operation: BOT_SALE_OPERATION,
                requestKey: draft.idempotency_key,
                previews,
            });
            return body;
        },
        // Hasil simpan yang sudah ada untuk kunci pesan ini, atau null. Dipakai saat BSP mengirim ulang
        // pesan setelah restart: token pratinjau baru membuat hash permintaan berbeda, jadi hasil lama
        // dibaca langsung dari idempotency_requests (hanya baca) alih-alih membuat ringkasan baru.
        async findBooked(recorder, idempotencyKey) {
            const row = await prisma.idempotencyRequest.findUnique({
                where: {
                    userId_operation_requestKey: {
                        userId: recorder.id, operation: BOT_SALE_OPERATION, requestKey: idempotencyKey,
                    },
                },
                select: { responseBody: true, expiresAt: true },
            });
            return row && row.expiresAt > new Date() ? row.responseBody : null;
        },
    };
}
