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

test('GET /reports/sales-summary periode kosong mengembalikan nol dan products: []', async () => {
    const prisma = { transaction: { async findMany() { return []; } } };
    const controller = createReportsController({ prisma });
    const res = createMockRes();
    let nextErr = null;

    await controller.salesSummary({ query: { from: '2026-12-01', to: '2026-12-02' } }, res, (err) => { nextErr = err; });

    assert.equal(nextErr, null);
    assert.equal(res.body.transaction_count, 0);
    assert.equal(res.body.net_sales, '0');
    assert.deepEqual(res.body.products, []);
});

test('GET /transactions mengembalikan data[] dan matched_quantity negatif untuk penyesuaian_stok out', async () => {
    const prisma = {
        transaction: {
            async count() { return 1; },
            async findMany() {
                return [
                    {
                        id: 'tx-adj-1',
                        number: 'PS-001',
                        type: 'penyesuaian_stok',
                        date: new Date('2026-12-10T00:00:00Z'),
                        createdAt: new Date('2026-12-10T10:00:00Z'),
                        items: [
                            {
                                productId: 'prod-1',
                                productName: 'Basreng',
                                unit: 'bal',
                                quantity: 2,
                                product: { id: 'prod-1', sku: 'SKU-0001', unit: 'bal' },
                                stockMovements: [{ direction: 'out', stockBefore: 10, stockAfter: 8 }],
                            },
                        ],
                    },
                ];
            },
        },
    };

    const controller = createTransactionsController({ prisma });
    const res = createMockRes();
    let nextErr = null;

    await controller.list({ query: { product_id: 'prod-1', page: 1, page_size: 20 } }, res, (err) => { nextErr = err; });

    assert.equal(nextErr, null);
    assert.ok(Array.isArray(res.body.data));
    assert.equal(res.body.items, undefined);
    assert.equal(res.body.data[0].matched_quantity, -2);
});

test('GET /transactions menolak from tanpa to dengan 422 VALIDATION_ERROR', async () => {
    const controller = createTransactionsController({ prisma: {} });
    const res = createMockRes();
    let nextErr = null;

    await controller.list({ query: { from: '2026-12-01' } }, res, (err) => { nextErr = err; });

    assert.equal(nextErr.status, 422);
    assert.equal(nextErr.code, 'VALIDATION_ERROR');
});

test('GET /transactions/:id mengembalikan totals dengan item_discount dan after_item_discounts', async () => {
    const prisma = {
        transaction: {
            async findUnique() {
                return {
                    id: 'tx-1',
                    number: 'TRX-025',
                    type: 'penjualan',
                    date: new Date('2026-12-10T00:00:00Z'),
                    createdAt: new Date('2026-12-10T10:00:00Z'),
                    recordedBy: 'user-1',
                    recorder: { id: 'user-1', name: 'Admin' },
                    revision: 1,
                    buyerName: null,
                    partnerId: null,
                    partnerName: null,
                    stockInSource: null,
                    channel: 'web',
                    note: null,
                    discountType: 'persen',
                    discountValue: '10',
                    discountAmount: 9500n,
                    items: [
                        {
                            id: 'item-1',
                            productId: 'prod-1',
                            productName: 'Basreng',
                            unit: 'bal',
                            quantity: 5,
                            salePrice: 14000n,
                            purchasePrice: 10000n,
                            priceSource: 'normal',
                            discountType: 'rp',
                            discountValue: '5000',
                            discountAmount: 5000n,
                            allocatedTransactionDiscount: 6500n,
                            product: { id: 'prod-1', name: 'Basreng', sku: 'SKU-0001', unit: 'bal', stock: 10 },
                            stockMovements: [{ correctionLogId: null, stockBefore: 15, stockAfter: 10 }],
                        },
                    ],
                };
            },
        },
    };

    const controller = createTransactionsController({ prisma });
    const res = createMockRes();
    let nextErr = null;

    await controller.detail({ params: { id: 'tx-1' } }, res, (err) => { nextErr = err; });

    assert.equal(nextErr, null);
    assert.equal(res.body.totals.item_discount, '5000');
    assert.equal(res.body.totals.after_item_discounts, '65000');
    assert.equal(res.body.totals.item_discount_total, undefined);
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
                    discountAmount: 0n,
                    items: [
                        {
                            id: 'item-1',
                            productId: 'prod-1',
                            productName: 'Basreng',
                            quantity: 5,
                            salePrice: 14000n,
                            purchasePrice: 10000n,
                            discountType: null,
                            discountValue: null,
                            discountAmount: 0n,
                            allocatedTransactionDiscount: 0n,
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

test('POST /transactions/:id/corrections/dry-run menolak diskon identik dengan 422 NO_CHANGES dan item_id ganda dengan 422 VALIDATION_ERROR', async () => {
    const prisma = {
        transaction: {
            async findUnique() {
                return {
                    id: 'tx-1',
                    type: 'penjualan',
                    revision: 1,
                    discountType: 'rp',
                    discountValue: '5000',
                    discountAmount: 5000n,
                    items: [
                        {
                            id: 'item-1',
                            productId: 'prod-1',
                            productName: 'Basreng',
                            quantity: 5,
                            salePrice: 14000n,
                            purchasePrice: 10000n,
                            discountType: null,
                            discountValue: null,
                            discountAmount: 0n,
                            allocatedTransactionDiscount: 5000n,
                            product: { id: 'prod-1', name: 'Basreng', stock: 10 },
                        },
                    ],
                };
            },
        },
    };

    const controller = createTransactionsController({ prisma });
    let errNoChanges = null;
    await controller.dryRunCorrection({
        params: { id: 'tx-1' },
        user: { id: 'user-1' },
        body: {
            revision: 1,
            items: [{ item_id: 'item-1', quantity: 5 }],
            discount: { type: 'rp', value: '5000' },
        },
    }, createMockRes(), (err) => { errNoChanges = err; });
    assert.equal(errNoChanges.status, 422);
    assert.equal(errNoChanges.code, 'NO_CHANGES');

    let errDup = null;
    await controller.dryRunCorrection({
        params: { id: 'tx-1' },
        user: { id: 'user-1' },
        body: {
            revision: 1,
            items: [
                { item_id: 'item-1', quantity: 4 },
                { item_id: 'item-1', quantity: 3 },
            ],
        },
    }, createMockRes(), (err) => { errDup = err; });
    assert.equal(errDup.status, 422);
    assert.equal(errDup.code, 'VALIDATION_ERROR');
});
