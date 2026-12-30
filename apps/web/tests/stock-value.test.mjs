import assert from "node:assert/strict";
import { test } from "node:test";

const { formatRupiah, stockValue, summarizeStock } = await import("../src/lib/stock-value.ts");

const product = (stock, purchase_price, unit) => ({ stock, purchase_price, unit });

test("nilai stok adalah stok dikali harga beli, stok nol menghasilkan Rp0", () => {
  assert.equal(stockValue(product(25, "35000", "bal")), 875000n);
  assert.equal(formatRupiah(stockValue(product(0, "8500", "pak"))), "Rp0");
  // Harga besar tetap eksak karena BigInt, bukan floating point.
  assert.equal(stockValue(product(3, "9007199254740993", "bal")), 27021597764222979n);
});

test("ringkasan menjumlah nilai stok dan merinci stok per satuan tanpa menggabung satuan", () => {
  const summary = summarizeStock([
    product(25, "35000", "bal"),
    product(40, "10000", "pak"),
    product(0, "8500", "pak"),
    product(5, "20000", "bal"),
  ]);
  assert.equal(summary.totalValue, 1375000n);
  assert.deepEqual(summary.stockByUnit, [
    { unit: "bal", stock: 30 },
    { unit: "pak", stock: 40 },
  ]);
});

test("belum ada produk aktif menghasilkan total Rp0 dan stok tersedia kosong", () => {
  const summary = summarizeStock([]);
  assert.equal(formatRupiah(summary.totalValue), "Rp0");
  assert.deepEqual(summary.stockByUnit, []);
});
