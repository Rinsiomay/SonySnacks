// Hitungan penjualan (FS-06, kontrak §6 / §10): jumlah × harga jual → diskon item →
// diskon transaksi dari subtotal sesudah diskon item → alokasi proporsional → bersih, modal, laba.
// Fungsi murni tanpa akses database, dipakai pratinjau, simpan, dan koreksi (FS-07).
// Semua rupiah BigInt; keluaran berupa string desimal.

// Persen dalam "poin" seperseratus persen: "2.5" → 250, "100" → 10000.
export function percentPoints(value) {
    const [whole, fraction = ''] = value.split('.');
    return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
}

// Potongan rupiah dari { type, value } atas basis. Persen dibulatkan setengah ke atas.
export function discountAmount(discount, base) {
    if (!discount) return 0n;
    if (discount.type === 'rp') return BigInt(discount.value);
    return (base * percentPoints(discount.value) + 5000n) / 10000n;
}

// Entri error DISCOUNT_EXCEEDS_BASE bila potongan melebihi basis atau persen > 100, selain itu null.
export function discountError(discount, amount, base, path) {
    if (!discount) return null;
    if (amount <= base && (discount.type !== 'persen' || percentPoints(discount.value) <= 10000n)) return null;
    return {
        path,
        message: `Diskon tidak boleh melebihi subtotal Rp${new Intl.NumberFormat('id-ID').format(base)}.`,
        max_discount: String(base),
    };
}

export function calculateSaleLine({ productId, quantity, salePrice, purchasePrice, discount = null, index = 0 }) {
    const qty = BigInt(quantity);
    const gross = qty * BigInt(salePrice);
    const cost = qty * BigInt(purchasePrice);
    const itemDiscount = discountAmount(discount, gross);
    const error = discountError(discount, itemDiscount, gross, `/items/${index}/discount`);
    return { productId, gross, cost, itemDiscount, base: gross - itemDiscount, discount, error };
}

// Bagi potongan transaksi ke tiap baris sebanding basisnya: bulat ke bawah, sisa rupiah
// ke pecahan terbesar, seri diurutkan product_id. Hasil BigInt[] sesuai urutan masukan.
export function allocateTransactionDiscount(lines, discount) {
    const basis = lines.reduce((sum, line) => sum + line.base, 0n);
    if (basis === 0n || discount === 0n) return lines.map(() => 0n);
    const shares = lines.map((line) => (discount * line.base) / basis);
    const order = lines.map((line, index) => ({
        index, productId: line.productId, remainder: (discount * line.base) % basis,
    }));
    order.sort((a, b) => {
        if (a.remainder !== b.remainder) return a.remainder > b.remainder ? -1 : 1;
        if (a.productId === b.productId) return 0;
        return a.productId < b.productId ? -1 : 1;
    });
    let leftover = discount - shares.reduce((sum, share) => sum + share, 0n);
    for (const { index } of order) {
        if (leftover === 0n) break;
        shares[index] += 1n;
        leftover -= 1n;
    }
    return shares;
}

// lines dari calculateSaleLine. Mengembalikan { totals, items, error } dengan error
// entri /discount bila potongan transaksi melebihi subtotal sesudah diskon item.
export function calculateSale(lines, transactionDiscount = null) {
    const sum = (key) => lines.reduce((total, line) => total + line[key], 0n);
    const gross = sum('gross');
    const itemDiscount = sum('itemDiscount');
    const base = sum('base');
    const cost = sum('cost');
    const discount = discountAmount(transactionDiscount, base);
    const error = discountError(transactionDiscount, discount, base, '/discount');
    const allocations = error ? lines.map(() => 0n) : allocateTransactionDiscount(lines, discount);
    const net = base - discount;
    return {
        totals: {
            gross_sales: String(gross),
            item_discount: String(itemDiscount),
            after_item_discounts: String(base),
            transaction_discount: String(discount),
            net_sales: String(net),
            cost_of_goods: String(cost),
            profit: String(net - cost),
        },
        items: lines.map((line, index) => {
            const itemNet = line.base - allocations[index];
            return {
                gross_sales: String(line.gross),
                item_discount: String(line.itemDiscount),
                allocated_transaction_discount: String(allocations[index]),
                net_sales: String(itemNet),
                cost_of_goods: String(line.cost),
                profit: String(itemNet - line.cost),
            };
        }),
        error,
    };
}

// Peringatan pratinjau (kontrak §6, asumsi sementara Q-02): laba negatif dan bersih Rp0.
export function saleWarnings(totals) {
    const warnings = [];
    if (BigInt(totals.profit) < 0n) {
        warnings.push({ code: 'NEGATIVE_PROFIT', message: 'Laba negatif. Total penjualan di bawah modal.' });
    }
    if (totals.net_sales === '0') {
        warnings.push({ code: 'ZERO_NET_SALES', message: 'Total penjualan setelah diskon Rp0.' });
    }
    return warnings;
}
