// Penyimpanan penjualan setelah pemilik membalas YA.
// Belum tersambung: POST /sales (FS-06) beserta aturan harga, potongan, dan stoknya belum ada.
// FS-06 mengganti ini dengan jalur simpan POST /sales: channel=whatsapp, price_mode auto,
// idempotency key diturunkan dari draft.message_id (kontrak §12 butir 2), lalu balasan berisi
// nomor transaksi, sisa stok, dan laba. Aturan pemesanan tidak boleh ditulis ulang di sini.

export function createUnconnectedSaleBooker() {
    return {
        async book(_draft) {
            return { booked: false, reason: 'SALES_NOT_CONNECTED' };
        },
    };
}
