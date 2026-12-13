import test from 'node:test';
import assert from 'node:assert/strict';
import { createReportsController } from '../src/controllers/reports.js';
import { createTransactionsController } from '../src/controllers/transactions.js';

function createMockRes() {
    return {
        statusCode: 200,
        body: null,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(payload) {
            this.body = payload;
            return this;
        },
    };
}

test('GET /reports/sales-summary mengagregasi omzet, modal, laba, dan produk', async () => {
    const prisma = {
        transaction: {
            async findMany() {
                return [
                    {
                        items: [
                            {
                                productId: 'prod-1',
                                productName: 'Basreng',
                                unit: 'bal',
                                quantity: 5,
                                salePrice: 14000n,
                                purchasePrice: 10000n,
                                discountAmount: 5000n,
                                allocatedTransactionDiscount: 6500n,
                                product: { id: 'prod-1', name: 'Basreng', unit: 'bal' },
                            },
                            {
                                productId: 'prod-2',
                                productName: 'Kerupuk',
                                unit: 'bal',
                                quantity: 3,
                                salePrice: 10000n,
                                purchasePrice: 8666n,
                                discountAmount: 0n,
                                allocatedTransactionDiscount: 3000n,
                                product: { id: 'prod-2', name: 'Kerupuk', unit: 'bal' },
                            },
                        ],
                    },
                ];
            },
        },
    };

    const controller = createReportsController({ prisma });
    const req = { query: { from: '2026-12-01', to: '2026-12-13' } };
    const res = createMockRes();
    let nextErr = null;

    await controller.salesSummary(req, res, (err) => { nextErr = err; });

    assert.equal(nextErr, null);
    assert.equal(res.body.transaction_count, 1);
    assert.equal(res.body.net_sales, '85500');
    assert.equal(res.body.cost_of_goods, '75998');
    assert.equal(res.body.profit, '9502');
    assert.equal(res.body.products.length, 2);
    assert.equal(res.body.products[0].name, 'Basreng');
    assert.equal(res.body.products[0].net_sales, '58500');
});

test('POST /transactions/:id/corrections/dry-run menghitung delta stok 5 -> 4 menjadi +1', async () => {
    const prisma = {
        transaction: {
            async findUnique() {
                return {
                    id: 'tx-1',
                    number: 'TRX-025',
                    type: 'penjualan',
                    revision: 1,
                    discountType: null,
                    discountValue: null,
                    grossSales: 70000n,
                    itemDiscountTotal: 0n,
                    transactionDiscountAmount: 0n,
                    netSales: 70000n,
                    costOfGoods: 50000n,
                    profit: 20000n,
                    items: [
                        {
                            id: 'item-1',
                            productId: 'prod-1',
                            productNameSnapshot: 'Basreng',
                            quantity: 5,
                            salePrice: 14000n,
                            purchasePrice: 10000n,
                            discountType: null,
                            discountValue: null,
                            grossSales: 70000n,
                            itemDiscountAmount: 0n,
                            allocatedTransactionDiscount: 0n,
                            netSales: 70000n,
                            costOfGoods: 50000n,
                            profit: 20000n,
                            product: { id: 'prod-1', name: 'Basreng', stock: 10 },
                        },
                    ],
                };
            },
        },
    };

    const controller = createTransactionsController({ prisma });
    const req = {
        params: { id: 'tx-1' },
        user: { id: 'user-1' },
        body: {
            revision: 1,
            items: [{ item_id: 'item-1', quantity: 4 }],
        },
    };
    const res = createMockRes();
    let nextErr = null;

    await controller.dryRunCorrection(req, res, (err) => { nextErr = err; });

    assert.equal(nextErr, null);
    assert.ok(res.body.preview_token);
    assert.equal(res.body.changes[0].quantity_before, 5);
    assert.equal(res.body.changes[0].quantity_after, 4);
    assert.equal(res.body.changes[0].stock_delta, 1);
    assert.equal(res.body.changes[0].stock_before, 10);
    assert.equal(res.body.changes[0].stock_after, 11);
    assert.equal(res.body.totals_after.net_sales, '56000');
});
