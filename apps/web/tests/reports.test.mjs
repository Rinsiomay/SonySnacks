import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { test } from "node:test";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") return { url: "data:text/javascript,export {}", shortCircuit: true };
    if (context.parentURL?.includes("/src/lib/") && specifier.startsWith("./")) {
      return nextResolve(specifier + ".ts", context);
    }
    return nextResolve(specifier, context);
  },
});

const { getSalesSummary, summarizeSales } = await import("../src/lib/mock-reports.ts");
const { defaultReportPeriod, readReportPeriod } = await import("../src/lib/report-period.ts");
const { getTransaction, getTransactions } = await import("../src/lib/mock-transactions.ts");
const { previewTransactionCorrection, commitTransactionCorrection } = await import("../src/lib/mock-corrections.ts");
const { getProduct } = await import("../src/lib/mock-inventory.ts");

const day = { from: "2026-06-30", to: "2026-06-30" };
const allDays = { from: "2026-06-23", to: "2026-06-30" };
const emptyPeriod = { from: "2026-06-26", to: "2026-06-26" };
const sum = rows => rows.reduce((total, row) => total + BigInt(row.net_sales), 0n).toString();

test("periode wajib lengkap dan sah, dengan bulan bawaan mengikuti pergantian hari di Jakarta", () => {
  assert.deepEqual(defaultReportPeriod(new Date("2026-06-30T17:00:00Z")), { from: "2026-07-01", to: "2026-07-01" });
  assert.deepEqual(readReportPeriod(day.from, day.to), day);
  assert.equal(readReportPeriod(day.from, ""), null);
  assert.equal(readReportPeriod("2026-02-30", day.to), null);
  assert.equal(readReportPeriod("2026-07-01", day.to), null);
  assert.throws(() => getSalesSummary({ from: day.from, to: "" }), RangeError);
});

test("rekap menghitung setiap pesanan pada kedua batas dan mengabaikan penerimaan", () => {
  const { generated_at, ...report } = getSalesSummary(allDays);
  assert.equal(new Date(generated_at).toISOString(), generated_at);
  assert.deepEqual(report.period, allDays);
  assert.equal(report.transaction_count, 4);
  assert.deepEqual([report.net_sales, report.cost_of_goods, report.profit], ["284500", "302000", "-17500"]);
  assert.equal(sum(report.products), report.net_sales);
  assert.deepEqual(report.products.map(({ name, quantity, unit, net_sales }) => [name, quantity, unit, net_sales]), [
    ["Basreng", 10, "bal", "58750"], ["Kerupuk", 6, "bal", "27750"], ["Keripik Pisang", 12, "pak", "198000"],
  ]);
  const { generated_at: emptyGeneratedAt, ...empty } = getSalesSummary(emptyPeriod);
  assert.ok(emptyGeneratedAt);
  assert.ok(getTransactions({ ...emptyPeriod, type: "barang_masuk" }).data.some(row => row.number === "BM-018"));
  assert.deepEqual(empty, { period: emptyPeriod, transaction_count: 0, net_sales: "0", cost_of_goods: "0", profit: "0", products: [] });
});

test("agregasi mengelompokkan satuan terpisah dan tetap eksak setelah lebih dari 100 pesanan", () => {
  const detail = getTransaction(getTransactions({ ...day, type: "penjualan" }).data[0].id);
  const net = "9007199254740993";
  const sales = Array.from({ length: 105 }, (_, index) => ({
    ...detail, id: String(index), totals: { net_sales: net, cost_of_goods: "7", profit: "9007199254740986" },
    items: [{ ...detail.items[0], quantity: 1, unit: index === 104 ? "pak" : "bal", net_sales: net }],
  }));
  const report = summarizeSales(sales, allDays, "2026-07-01T00:00:00.000Z");
  assert.equal(report.transaction_count, 105);
  assert.equal(report.net_sales, (BigInt(net) * 105n).toString());
  assert.equal(sum(report.products), report.net_sales);
  assert.deepEqual(report.products.map(row => [row.unit, row.quantity]), [["bal", 104], ["pak", 1]]);
});

test("rekap membaca revisi yang sama dengan Detail setelah koreksi Basreng 5 ke 4", () => {
  const rows = getTransactions({ ...day, type: "penjualan" }).data;
  const detail = getTransaction(rows[0].id);
  const basreng = detail.items[0];
  const stock = getProduct(basreng.product_id).stock;
  const before = getSalesSummary(day);
  assert.equal(before.transaction_count, 1);
  assert.deepEqual([before.net_sales, before.cost_of_goods, before.profit], ["85500", "76000", "9500"]);
  assert.deepEqual(before.products.map(row => row.net_sales), ["58500", "27000"]);

  const admin = { id: randomUUID(), name: "Admin demo" };
  const draft = { revision: detail.revision, items: [{ item_id: basreng.id, quantity: 4 }] };
  const preview = previewTransactionCorrection(detail.id, draft, admin);
  const saved = commitTransactionCorrection(detail.id, { ...draft, preview_token: preview.preview_token }, randomUUID(), admin);
  assert.equal(saved.transaction.revision, detail.revision + 1);
  assert.equal(getProduct(basreng.product_id).stock, stock + 1);

  const currentDetail = getTransaction(detail.id);
  const after = getSalesSummary(day);
  assert.equal(after.transaction_count, 1);
  assert.deepEqual(after.period, before.period);
  assert.equal(currentDetail.transaction_date, day.from);
  assert.deepEqual([after.net_sales, after.cost_of_goods, after.profit], ["72900", "65000", "7900"]);
  assert.deepEqual(after.products.map(row => [row.quantity, row.net_sales]), [[4, "45900"], [3, "27000"]]);
  assert.equal(sum(after.products), after.net_sales);
  assert.equal(currentDetail.totals.net_sales, after.net_sales);
  assert.equal(getTransactions({ ...day, type: "penjualan" }).data[0].net_sales, after.net_sales);
  assert.equal(before.net_sales, "85500");
});
