// Membuktikan hitungan penjualan FS-06 (kontrak §6 / §10) tanpa database: fixture TRX-025,
// pembulatan setengah ke atas, alokasi sisa terbesar dengan seri product_id, batas diskon, peringatan.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    allocateTransactionDiscount, calculateSale, calculateSaleLine, discountAmount, discountError, saleWarnings,
} from '../src/utils/sale-calculation.js';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

test('fixture TRX-025: bersih 85.500, modal 76.000, laba 9.500, alokasi 6.500/3.000', () => {
    const lines = [
        calculateSaleLine({ productId: B, quantity: 5, salePrice: '14000', purchasePrice: '11000',
            discount: { type: 'rp', value: '5000' } }),
        calculateSaleLine({ productId: A, quantity: 3, salePrice: 10000n, purchasePrice: 7000n }),
    ];
    const sale = calculateSale(lines, { type: 'persen', value: '10' });
    assert.equal(sale.error, null);
    assert.deepEqual(sale.totals, {
        gross_sales: '100000', item_discount: '5000', after_item_discounts: '95000',
        transaction_discount: '9500', net_sales: '85500', cost_of_goods: '76000', profit: '9500',
    });
    assert.deepEqual(sale.items.map((i) => i.allocated_transaction_discount), ['6500', '3000']);
    assert.deepEqual(sale.items.map((i) => i.net_sales), ['58500', '27000']);
    assert.deepEqual(sale.items.map((i) => i.profit), ['3500', '6000']);
    assert.deepEqual(saleWarnings(sale.totals), []);
});

test('persen dibulatkan setengah rupiah ke atas', () => {
    assert.equal(discountAmount({ type: 'persen', value: '2.5' }, 1010n), 25n); // 25,25
    assert.equal(discountAmount({ type: 'persen', value: '2.5' }, 1020n), 26n); // 25,5
    assert.equal(discountAmount({ type: 'persen', value: '33.33' }, 100n), 33n);
    assert.equal(discountAmount({ type: 'rp', value: '700' }, 100n), 700n);
    assert.equal(discountAmount(null, 100n), 0n);
});

test('alokasi sisa terbesar selalu berjumlah sama dengan potongan transaksi', () => {
    const lines = [{ productId: A, base: 333n }, { productId: B, base: 333n }, { productId: 'c', base: 334n }];
    for (const discount of [1n, 2n, 7n, 100n, 999n, 1000n]) {
        const shares = allocateTransactionDiscount(lines, discount);
        assert.equal(shares.reduce((s, x) => s + x, 0n), discount);
    }
    // 10 dari basis 3/3/4: jatah 3/3/4 tepat.
    assert.deepEqual(allocateTransactionDiscount(lines, 10n), [3n, 3n, 4n]);
});

test('pecahan sama: product_id terkecil mendapat sisa, tidak tergantung urutan item', () => {
    assert.deepEqual(allocateTransactionDiscount([{ productId: A, base: 50n }, { productId: B, base: 50n }], 1n),
        [1n, 0n]);
    assert.deepEqual(allocateTransactionDiscount([{ productId: B, base: 50n }, { productId: A, base: 50n }], 1n),
        [0n, 1n]);
});

test('basis nol: semua alokasi nol', () => {
    assert.deepEqual(allocateTransactionDiscount([{ productId: A, base: 0n }, { productId: B, base: 0n }], 0n),
        [0n, 0n]);
    const sale = calculateSale([
        calculateSaleLine({ productId: A, quantity: 1, salePrice: '0', purchasePrice: '100' }),
    ], { type: 'persen', value: '50' });
    assert.equal(sale.error, null);
    assert.deepEqual(sale.items.map((i) => i.allocated_transaction_discount), ['0']);
});

test('potongan melebihi basis dan persen di atas 100 ditolak; 100% diterima', () => {
    const over = discountError({ type: 'rp', value: '1001' }, 1001n, 1000n, '/items/0/discount');
    assert.deepEqual(over, { path: '/items/0/discount', message: 'Diskon tidak boleh melebihi subtotal Rp1.000.',
        max_discount: '1000' });
    const persen = { type: 'persen', value: '110' };
    assert.equal(discountError(persen, discountAmount(persen, 0n), 0n, '/discount').path, '/discount');
    const full = { type: 'persen', value: '100' };
    assert.equal(discountError(full, discountAmount(full, 1000n), 1000n, '/discount'), null);
    const lines = [calculateSaleLine({ productId: A, quantity: 1, salePrice: '1000', purchasePrice: '500' })];
    assert.equal(calculateSale(lines, persen).error.max_discount, '1000');
});

test('peringatan laba negatif dan bersih nol', () => {
    const lines = [calculateSaleLine({ productId: A, quantity: 2, salePrice: '1000', purchasePrice: '700' })];
    const sale = calculateSale(lines, { type: 'persen', value: '100' });
    assert.equal(sale.totals.net_sales, '0');
    assert.equal(sale.totals.profit, '-1400');
    assert.deepEqual(saleWarnings(sale.totals).map((w) => w.code), ['NEGATIVE_PROFIT', 'ZERO_NET_SALES']);
});
