import { HttpException } from '../exceptions/http-exception.js';
import { toYmd, parseYmd } from '../utils/business-date.js';

// Rekap penjualan dan cetak (FS-07, kontrak §9 / PRD FR-13).
export function createReportsController({ prisma }) {
    return {
        async salesSummary(req, res, next) {
            try {
                const { from, to } = req.validatedQuery;
                const fromDate = parseYmd(from);
                const toDate = parseYmd(to);
                if (!fromDate || !toDate || from > to) {
                    throw new HttpException({
                        status: 422,
                        title: 'Unprocessable Entity',
                        code: 'VALIDATION_ERROR',
                        detail: 'Rentang tanggal tidak valid.',
                        errors: [{ path: '/from', message: 'Pastikan from <= to dengan format YYYY-MM-DD.' }],
                    });
                }

                const transactions = await prisma.transaction.findMany({
                    where: {
                        type: 'penjualan',
                        date: { gte: fromDate, lte: toDate },
                    },
                    include: {
                        items: {
                            include: { product: { select: { id: true, name: true, unit: true } } },
                        },
                    },
                });

                let netSales = 0n;
                let costOfGoods = 0n;
                let profit = 0n;
                const productMap = new Map();

                for (const tx of transactions) {
                    for (const item of tx.items) {
                        const qty = BigInt(item.quantity);
                        const gross = BigInt(item.salePrice ?? 0) * qty;
                        const itemNet = gross - BigInt(item.discountAmount ?? 0) - BigInt(item.allocatedTransactionDiscount ?? 0);
                        const itemCost = BigInt(item.purchasePrice ?? 0) * qty;
                        const itemProfit = itemNet - itemCost;

                        netSales += itemNet;
                        costOfGoods += itemCost;
                        profit += itemProfit;

                        const unit = item.unit ?? item.product?.unit ?? '';
                        const key = `${item.productId}::${unit}`;
                        const existing = productMap.get(key) ?? {
                            product_id: item.productId,
                            name: item.productName ?? item.product?.name ?? '',
                            quantity: 0,
                            unit,
                            net_sales: 0n,
                        };
                        existing.quantity += item.quantity;
                        existing.net_sales += itemNet;
                        productMap.set(key, existing);
                    }
                }

                const products = Array.from(productMap.values())
                    .sort((a, b) => a.name.localeCompare(b.name, 'id'))
                    .map((p) => ({
                        ...p,
                        net_sales: p.net_sales.toString(),
                    }));

                res.json({
                    period: { from: toYmd(fromDate), to: toYmd(toDate) },
                    generated_at: new Date().toISOString(),
                    transaction_count: transactions.length,
                    net_sales: netSales.toString(),
                    cost_of_goods: costOfGoods.toString(),
                    profit: profit.toString(),
                    products,
                });
            } catch (err) {
                next(err);
            }
        },
    };
}
