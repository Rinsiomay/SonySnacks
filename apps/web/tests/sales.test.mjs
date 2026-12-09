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

process.env.SONY_SNACK_SALES_QA = "trx025";
const { previewSale, saveSale } = await import("../src/lib/sales.ts");
const { getProduct, createProduct, getProductStockMovements, getInventoryBusinessDate, saveStockReceipt } =
  await import("../src/lib/products.ts");
const { getTransaction, getTransactions } = await import("../src/lib/transactions.ts");
const { getSalesSummary } = await import("../src/lib/reports.ts");
const { getDashboardOverview } = await import("../src/lib/dashboard.ts");
const { getAnalytics } = await import("../src/lib/analytics.ts");
const { previewTransactionCorrection, commitTransactionCorrection } = await import("../src/lib/transaction-corrections.ts");

const admin = { id: randomUUID(), name: "Admin demo" };
const otherAdmin = { id: randomUUID(), name: "Admin kedua" };
const basreng = "de305d54-75b4-431b-adb2-eb6b9e546014";
const kerupuk = "2cf4f7e4-ff2e-4d6f-83bc-55a10144c1b1";
const fixtureDate = "2026-06-30";
const item = (product_id, quantity, sale_price) => ({ product_id, quantity, price_mode: "manual", sale_price });
const direct = (items, discount) => ({ transaction_date: getInventoryBusinessDate(), buyer: { type: "direct" }, items, discount });
function product(stock, purchase_price = "1000") {
  return createProduct({ name: `Produk ${randomUUID()}`, category: "Keripik", unit: "bal",
    opening_stock: stock, purchase_price }, randomUUID(), randomUUID(), admin).product.id;
}

test("wizard menghasilkan TRX-025 dengan alokasi, stok, detail dan rekap konsisten", () => {
  const draft = {
    transaction_date: fixtureDate, buyer: { type: "partner", partner_id: "a557d5f0-53ba-4214-991f-30e18849c002" },
    items: [
      { product_id: basreng, quantity: 5, price_mode: "auto", discount: { type: "rp", value: "5000" } },
      { product_id: kerupuk, quantity: 3, price_mode: "normal" },
    ], discount: { type: "persen", value: "10" },
  };
  const review = previewSale(draft, admin);
  assert.deepEqual(review.totals, {
    gross_sales: "100000", item_discount: "5000", after_item_discounts: "95000",
    transaction_discount: "9500", net_sales: "85500", cost_of_goods: "76000", profit: "9500",
  });
  assert.deepEqual(review.items.map(row => row.price_source), ["mitra", "normal"]);
  assert.deepEqual(review.items.map(row => row.allocated_transaction_discount), ["6500", "3000"]);
  assert.equal("id" in review.items[0], false);
  assert.equal("original_stock_change" in review.items[0], false);
  assert.equal(getProduct(basreng).stock, 12);
  assert.equal(getTransactions().data.some(row => row.number === "TRX-025"), false);

  const request = { ...draft, preview_token: review.preview_token };
  const key = randomUUID();
  const saved = saveSale(request, key, admin);
  assert.equal(saved.number, "TRX-025");
  assert.deepEqual(getTransaction(saved.id), saved);
  assert.deepEqual(saved.items.map(row => row.stock_change), [{ before: 12, after: 7 }, { before: 8, after: 5 }]);
  assert.deepEqual(saved.items.map(row => row.original_stock_change), saved.items.map(row => row.stock_change));
  assert.deepEqual(getTransactions({ product_id: basreng }).data.filter(row => row.id === saved.id).map(row => row.matched_quantity), [-5]);
  assert.equal(getProductStockMovements(kerupuk).data.filter(row => row.transaction_id === saved.id).length, 1);
  assert.equal(getProduct(kerupuk).stock, 5);
  assert.equal(getSalesSummary({ from: fixtureDate, to: fixtureDate }).net_sales, "85500");

  const correction = { revision: 1, items: [{ item_id: saved.items[0].id, quantity: 4 }] };
  const correctedPreview = previewTransactionCorrection(saved.id, correction, admin);
  const corrected = commitTransactionCorrection(saved.id, { ...correction, preview_token: correctedPreview.preview_token }, randomUUID(), admin);
  assert.deepEqual(getTransaction(saved.id), corrected.transaction);
  assert.equal(getTransaction(saved.id).totals.net_sales, "72900");
  assert.deepEqual(saveSale(request, key, admin), saved);
  assert.equal(getTransactions({ product_id: basreng }).data.filter(row => row.id === saved.id).length, 1);
});

test("laba FR-09, pratinjau berubah, dan jumlah ulang setelah respons hilang", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(Date.now() + 86_400_000) });
  const id = product(25, "10000");
  const draft = direct([item(id, 20, "25000")]);
  const first = previewSale(draft, admin);
  assert.equal(first.buyer.name, "Pembeli langsung");
  assert.equal(first.totals.profit, "300000");
  assert.equal(saveSale({ ...draft, preview_token: first.preview_token }, randomUUID(), otherAdmin).code, "PREVIEW_EXPIRED");
  saveStockReceipt({ product_id: id, quantity: 1, transaction_date: draft.transaction_date }, randomUUID(), admin);
  assert.equal(saveSale({ ...draft, preview_token: first.preview_token }, randomUUID(), admin).code, "PREVIEW_CHANGED");
  let review = previewSale(draft, admin);
  t.mock.timers.tick(600001);
  assert.equal(saveSale({ ...draft, preview_token: review.preview_token }, randomUUID(), admin).code, "PREVIEW_EXPIRED");
  review = previewSale(draft, admin);
  const request = { ...draft, preview_token: review.preview_token };
  const key = randomUUID();
  const saved = saveSale(request, key, admin);
  t.mock.timers.tick(600001);
  assert.deepEqual(saveSale(request, key, admin), saved);
  assert.equal(saveSale({ ...request, note: "beda" }, key, admin).code, "IDEMPOTENCY_KEY_REUSED");
  assert.equal(saveSale({ ...request, note: "  " }, key, admin).code, "IDEMPOTENCY_KEY_REUSED");
  assert.equal(getProduct(id).stock, 6);
  assert.equal(getProductStockMovements(id).data.filter(row => row.transaction_id === saved.id).length, 1);
  const dashboard = await getDashboardOverview();
  assert.equal(dashboard.profit, "300000");
  assert.equal(dashboard.recent_transactions[0].id, saved.id);
  const period = { from: draft.transaction_date, to: draft.transaction_date };
  const analytics = getAnalytics({ period, groupBy: "day" }, { asOf: period.to, demo: null }, { start: period.from, verified: [period] });
  assert.equal(analytics.series[0].revenue, "500000");
});

test("dua sesi berebut stok dan transaksi kedua tidak meninggalkan mutasi", () => {
  const id = product(2);
  const anotherId = product(2);
  const draft = direct([item(anotherId, 1, "2000"), item(id, 2, "2000")]);
  const first = previewSale(direct([draft.items[1]]), admin);
  const second = previewSale(draft, otherAdmin);
  const saved = saveSale({ ...direct([draft.items[1]]), preview_token: first.preview_token }, randomUUID(), admin);
  const rejected = saveSale({ ...draft, preview_token: second.preview_token }, randomUUID(), otherAdmin);
  assert.equal(rejected.code, "STOCK_INSUFFICIENT");
  assert.equal(rejected.errors[0].path, "/items/1/quantity");
  assert.equal(rejected.errors[0].available_quantity, 0);
  assert.equal(getProduct(id).stock, 0);
  assert.equal(getProduct(anotherId).stock, 2);
  assert.equal(getTransaction(saved.id).items.length, 1);
});

test("validasi harga dan diskon mempertahankan peringatan penjualan nol serta rugi", () => {
  const id = product(3);
  const missing = previewSale(direct([{ product_id: id, quantity: 1, price_mode: "auto" }]), admin);
  assert.equal(missing.code, "PRICE_REQUIRED");
  assert.equal(missing.errors[0].path, "/items/0/sale_price");
  const tooMuch = previewSale(direct([item(id, 1, "0")], { type: "persen", value: "110" }), admin);
  assert.equal(tooMuch.code, "DISCOUNT_EXCEEDS_BASE");
  assert.equal(tooMuch.errors[0].path, "/discount");
  const row = item(id, 1, "1");
  const badItem = previewSale(direct([{ ...row, discount: { type: "rp", value: "2" } }]), admin);
  assert.equal(badItem.errors[0].path, "/items/0/discount");
  const draft = direct([row], { type: "persen", value: "50" });
  const review = previewSale(draft, admin);
  assert.equal(review.totals.transaction_discount, "1");
  assert.deepEqual(review.warnings.map(warning => warning.code).sort(), ["NEGATIVE_PROFIT", "ZERO_NET_SALES"]);
  assert.equal(saveSale({ ...draft, preview_token: review.preview_token }, randomUUID(), admin).totals.net_sales, "0");
});

test("pecahan alokasi yang seri mengikuti product_id walau urutan item terbalik", () => {
  const ids = [product(1), product(1)].sort().reverse();
  const draft = direct(ids.map(id => item(id, 1, "1")), { type: "rp", value: "1" });
  const review = previewSale(draft, admin);
  assert.deepEqual(review.items.map(row => row.allocated_transaction_discount), ["0", "1"]);
});
