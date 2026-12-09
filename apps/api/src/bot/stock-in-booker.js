import { bookStockIn } from '../controllers/stock-in.js';
import { BOT_STOCK_IN_OPERATION } from './idempotency-key.js';
// Pembukuan barang masuk setelah pemilik membalas YA (kontrak §12 butir 5): jalur simpan yang sama
// dengan POST /stock-in, dengan channel=whatsapp, tanggal business_date dari draf, recorded_by akun
// admin yang terikat ke nomor, dan kunci UUIDv5 dari message_id. Melempar HttpException bila ditolak.
export function createStockInBooker({ prisma }) {
    return {
        async book(draft) {
            const [item] = draft.items;
            const { body } = await bookStockIn(prisma, {
                recorder: draft.recorded_by,
                productId: item.product_id,
                quantity: item.quantity,
                transactionDate: draft.transaction_date,
                note: null,
                channel: 'whatsapp',
                operation: BOT_STOCK_IN_OPERATION,
                requestKey: draft.idempotency_key,
            });
            return body;
        },
    };
}
