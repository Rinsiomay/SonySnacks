import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { test } from "node:test";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") return { url: "data:text/javascript,export {}", shortCircuit: true };
    if (context.parentURL?.includes("/src/lib/") && specifier.startsWith("./")) return nextResolve(specifier + ".ts", context);
    return nextResolve(specifier, context);
  },
});

const { previewTransactionCorrection: preview, commitTransactionCorrection: commit } = await import("../src/lib/mock-corrections.ts");
const { getTransactions, getTransaction } = await import("../src/lib/mock-transactions.ts");
const { createProduct, getInventoryBusinessDate, getProduct, getProductStockMovements, getStockReceipt,
  saveStockAdjustment, saveStockReceipt } = await import("../src/lib/mock-inventory.ts");
const admin = { id: randomUUID(), name: "Admin demo" };
const saleId = "8c36ba0d-d5d5-4b55-b80f-ff601bf47025";
const discountSaleId = "8c36ba0d-d5d5-4b55-b80f-ff601bf47026";

const draftFor = (transaction, quantity) => ({ revision: transaction.revision, items: [{ item_id: transaction.items[0].id, quantity }] });

function receiptFixture(stock = 12) {
  const { product, opening_transaction_id } = createProduct({
    name: `Produk ${randomUUID()}`, category: "Keripik", unit: "pak", opening_stock: stock, purchase_price: "1000",
  }, randomUUID(), randomUUID(), admin);
  const receipt = saveStockReceipt({ items: [{ product_id: product.id, quantity: 20 }], transaction_date: getInventoryBusinessDate() }, randomUUID(), admin);
  return { product, receipt, opening_transaction_id };
}

test("koreksi penjualan memperbarui angka, Riwayat dan ledger satu kali dengan snapshot awal", () => {
  const sale = getTransaction(saleId);
  const [first, second] = sale.items;
  const before = getProduct(first.product_id).stock;
  const secondLedger = getProductStockMovements(second.product_id);
  const draft = draftFor(sale, 4);
  const review = preview(saleId, draft, admin);
  assert.equal(review.totals_before.net_sales, "85500");
  assert.equal(review.totals_after.net_sales, "72900");
  assert.equal(review.totals_after.cost_of_goods, "65000");
  assert.equal(review.totals_after.profit, "7900");
  assert.equal(review.items_after[0].allocated_transaction_discount, "5100");
  assert.deepEqual(review.changes[0], {
    item_id: first.id, product_id: first.product_id, quantity_before: 5, quantity_after: 4,
    stock_delta: 1, stock_before: before, stock_after: before + 1,
  });
  assert.equal(getProduct(first.product_id).stock, before);

  const request = { ...draft, preview_token: review.preview_token };
  const key = randomUUID();
  const result = commit(saleId, request, key, admin);
  assert.deepEqual(commit(saleId, request, key, admin), result);
  assert.equal(commit(saleId, { ...request, items: [{ ...draft.items[0], quantity: 3 }] }, key, admin).code, "IDEMPOTENCY_KEY_REUSED");
  assert.equal(commit(saleId, request, randomUUID(), admin).code, "REVISION_CONFLICT");
  assert.equal(getProduct(first.product_id).stock, before + 1);
  assert.deepEqual(getProductStockMovements(second.product_id), secondLedger);
  const ledger = getProductStockMovements(first.product_id).data.filter(row => row.transaction_id === saleId);
  assert.equal(ledger.length, 2);
  assert.equal(ledger[0].transaction_number, sale.number);
  assert.equal(ledger[0].correction_id, result.correction_id);
  assert.deepEqual([ledger[0].direction, ledger[0].quantity], ["in", 1]);
  const corrected = getTransaction(saleId);
  assert.deepEqual(corrected, result.transaction);
  assert.deepEqual([corrected.number, corrected.revision, corrected.transaction_date, corrected.buyer],
    [sale.number, 2, sale.transaction_date, sale.buyer]);
  assert.deepEqual(corrected.items[0].original_stock_change, first.original_stock_change);
  const rows = getTransactions({ product_id: first.product_id }).data.filter(row => row.id === saleId);
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].matched_quantity, rows[0].net_sales], [-4, "72900"]);
});

test("simpan penerimaan menolak stok kurang, menolak dampak berubah, lalu menyimpan hasil periksa terbaru", () => {
  const { product, receipt } = receiptFixture();
  const draft = draftFor(receipt, 18);
  const review = preview(receipt.id, draft, admin);
  assert.equal(review.totals_after, null);
  const save = token => commit(receipt.id, { ...draft, preview_token: token }, randomUUID(), admin);
  const adjust = (from, to) => saveStockAdjustment(product.id, {
    counted_stock: to, reason: "selisih_hitung_fisik", expected_stock_before: from,
  }, randomUUID(), admin);
  adjust(32, 1);
  assert.equal(save(review.preview_token).code, "STOCK_INSUFFICIENT");
  assert.equal(getProduct(product.id).stock, 1);
  assert.deepEqual(getStockReceipt(receipt.id), receipt);
  assert.equal(getProductStockMovements(product.id).data.filter(row => row.correction_id).length, 0);
  adjust(1, 10);
  assert.equal(save(review.preview_token).code, "PREVIEW_CHANGED");
  const refreshed = preview(receipt.id, draft, admin);
  const result = save(refreshed.preview_token);
  assert.equal(getProduct(product.id).stock, 8);
  assert.equal(result.transaction.items[0].quantity, 18);
  assert.deepEqual(getStockReceipt(receipt.id), result.transaction);
  assert.deepEqual(result.transaction.items[0].original_stock_change, { before: 12, after: 32 });
  assert.equal(getTransactions({ product_id: product.id }).data.find(row => row.id === receipt.id).matched_quantity, 18);
});

test("pratinjau terikat admin, jumlah dan masa berlaku, sementara replay memakai respons simpan awal", t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date() });
  const { receipt } = receiptFixture();
  const draft = draftFor(receipt, 18);
  const review = preview(receipt.id, draft, admin);
  const request = { ...draft, preview_token: review.preview_token };
  const key = randomUUID();
  assert.equal(commit(receipt.id, request, key, { id: randomUUID(), name: "Admin lain" }).code, "PREVIEW_EXPIRED");
  assert.equal(commit(receipt.id, { ...request, items: draftFor(receipt, 19).items }, key, admin).code, "PREVIEW_CHANGED");
  const saved = commit(receipt.id, request, key, admin);
  assert.ok(saved.correction_id);
  const next = draftFor(saved.transaction, 17);
  const nextReview = preview(receipt.id, next, admin);
  t.mock.timers.setTime(Date.parse(nextReview.expires_at));
  assert.equal(commit(receipt.id, { ...next, preview_token: nextReview.preview_token }, randomUUID(), admin).code, "PREVIEW_EXPIRED");
  assert.deepEqual(commit(receipt.id, request, key, admin), saved);
});

test("diskon nominal mengikuti path Q-03, menerima nol, dan menyimpan hanya mutasi untuk perubahan jumlah", () => {
  const sale = getTransaction(discountSaleId);
  const draft = draftFor(sale, 4);
  assert.equal(preview(sale.id, draftFor(sale, 0), admin).code, "VALIDATION_ERROR");
  assert.equal(preview(sale.id, draftFor(sale, 5), admin).code, "NO_CHANGES");
  assert.equal(preview(sale.id, draft, admin).errors[0].path, "/items/0/discount");
  const itemAdjusted = { ...draft, items: [{ ...draft.items[0], discount: { type: "rp", value: "50000" } }] };
  assert.equal(preview(sale.id, itemAdjusted, admin).errors[0].path, "/discount");
  const adjusted = { ...itemAdjusted, discount: { type: "rp", value: "0" } };
  const review = preview(sale.id, adjusted, admin);
  assert.equal(review.totals_after.net_sales, "36000");
  const result = commit(sale.id, { ...adjusted, preview_token: review.preview_token }, randomUUID(), admin);
  assert.equal(result.transaction.discount.value, "0");
  assert.equal(result.transaction.items[0].discount.value, "50000");
  assert.equal(result.changes.length, 1);
});
