import { HttpException } from '../exceptions/http-exception.js';

function ymdJakarta(date) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(date);
}

function parseBusinessDate(value, field) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)
        || new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value) {
        throw new HttpException({
            status: 422, title: 'Unprocessable Entity', code: 'VALIDATION_ERROR',
            detail: `Tanggal ${field} tidak valid.`,
            errors: [{ path: `/${field}`, message: 'Gunakan YYYY-MM-DD yang sah.' }],
        });
    }
    return new Date(`${value}T00:00:00Z`);
}

function itemNet(item) {
    return BigInt(item.quantity) * (item.salePrice ?? 0n)
        - item.discountAmount - item.allocatedTransactionDiscount;
}
function txNet(trx) {
    return trx.items.reduce((sum, item) => sum + itemNet(item), 0n);
}

export function createDashboardController({ prisma }) {
    return {
        async overview(req, res, next) {
            try {
                const today = ymdJakarta(new Date());
                const from = req.validatedQuery.from ?? `${today.slice(0, 7)}-01`;
                const to = req.validatedQuery.to ?? today;
                const fromDate = parseBusinessDate(from, 'from');
                const toDate = parseBusinessDate(to, 'to');
                if (fromDate > toDate) {
                    throw new HttpException({
                        status: 422, title: 'Unprocessable Entity', code: 'VALIDATION_ERROR',
                        detail: 'Rentang tanggal tidak valid.',
                        errors: [{ path: '/from', message: 'from tidak boleh setelah to.' }],
                    });
                }

                const [activeProductCount, sales, recent] = await Promise.all([
                    prisma.product.count({ where: { active: true } }),
                    prisma.transaction.findMany({
                        where: { type: 'penjualan', date: { gte: fromDate, lte: toDate } },
                        include: { items: true },
                    }),
                    prisma.transaction.findMany({
                        where: { date: { gte: fromDate, lte: toDate } },
                        include: { items: true },
                        orderBy: { createdAt: 'desc' },
                        take: 5,
                    }),
                ]);

                let netSales = 0n;
                let costOfGoods = 0n;
                for (const trx of sales) {
                    for (const item of trx.items) {
                        netSales += itemNet(item);
                        costOfGoods += BigInt(item.quantity) * item.purchasePrice;
                    }
                }

                const productIds = [...new Set(recent.flatMap((t) => t.items.map((i) => i.productId)))];
                const products = productIds.length
                    ? await prisma.product.findMany({
                        where: { id: { in: productIds } }, select: { id: true, sku: true },
                    })
                    : [];
                const skuById = new Map(products.map((p) => [p.id, p.sku]));

                const recentTransactions = recent.map((t) => ({
                    id: t.id,
                    number: t.number,
                    type: t.type,
                    transaction_date: ymdJakarta(t.date),
                    created_at: t.createdAt.toISOString(),
                    item_count: t.items.length,
                    product_summary: t.items.map((i) => ({
                        product_id: i.productId,
                        name: i.productName,
                        sku: skuById.get(i.productId) ?? null,
                        quantity: i.quantity,
                        unit: i.unit,
                    })),
                    buyer: t.type === 'penjualan'
                        ? {
                            type: t.partnerId ? 'partner' : 'direct',
                            name: t.partnerName ?? t.buyerName ?? 'Pembeli langsung',
                        }
                        : null,
                    source: t.stockInSource ?? null,
                    net_sales: t.type === 'penjualan' ? String(txNet(t)) : null,
                    matched_quantity: null,
                }));

                return res.status(200).json({
                    period: { from, to },
                    active_product_count: activeProductCount,
                    net_sales: String(netSales),
                    cost_of_goods: String(costOfGoods),
                    profit: String(netSales - costOfGoods),
                    recent_transactions: recentTransactions,
                });
            } catch (err) {
                return next(err);
            }
        },
    };
}