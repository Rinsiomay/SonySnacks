// Rekap penjualan: satu-satunya rumus omzet bersih, HPP, dan laba. Dipakai GET /dashboard/overview
// dan bot (ringkasan_penjualan), jadi angka bot dan dashboard selalu sama.
// Angka dibaca dari snapshot per baris transaksi (sale_price, purchase_price, potongan), bukan harga sekarang.

export function itemNet(item) {
    return BigInt(item.quantity) * (item.salePrice ?? 0n)
        - item.discountAmount - item.allocatedTransactionDiscount;
}
export function itemCost(item) {
    return BigInt(item.quantity) * item.purchasePrice;
}

// fromDate/toDate: Date UTC tengah malam (tanggal bisnis). partnerId dan productIds opsional.
// Filter produk menghitung hanya baris produk itu, bukan seluruh transaksi.
export async function summarizeSales(prisma, { fromDate, toDate, partnerId = null, productIds = null }) {
    const sales = await prisma.transaction.findMany({
        where: {
            type: 'penjualan',
            date: { gte: fromDate, lte: toDate },
            ...(partnerId ? { partnerId } : {}),
        },
        include: { items: true },
    });
    const wanted = productIds?.length ? new Set(productIds) : null;
    const byProduct = new Map();
    let netSales = 0n;
    let costOfGoods = 0n;
    let transactionCount = 0;
    for (const trx of sales) {
        let counted = false;
        for (const item of trx.items) {
            if (wanted && !wanted.has(item.productId)) continue;
            counted = true;
            const net = itemNet(item);
            const cost = itemCost(item);
            netSales += net;
            costOfGoods += cost;
            const row = byProduct.get(item.productId)
                ?? { product_id: item.productId, name: item.productName, unit: item.unit, quantity: 0, net_sales: 0n, cost_of_goods: 0n };
            row.quantity += item.quantity;
            row.net_sales += net;
            row.cost_of_goods += cost;
            byProduct.set(item.productId, row);
        }
        if (counted) transactionCount += 1;
    }
    return {
        transactionCount,
        netSales,
        costOfGoods,
        profit: netSales - costOfGoods,
        products: [...byProduct.values()].sort((a, b) => a.name.localeCompare(b.name)),
    };
}
