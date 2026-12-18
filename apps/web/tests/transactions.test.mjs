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

const { getTransactions, getTransaction } = await import("../src/lib/mock-transactions.ts");
const inventory = await import("../src/lib/mock-inventory.ts");
const { getPartner, updatePartner } = await import("../src/lib/mock-partners.ts");
const admin = { id: randomUUID(), name: "Admin demo" };

test("filter kontrak menerapkan tanggal inklusif, nama snapshot, seluruh item, dan paginasi", () => {
  const sale = getTransactions().data.find(row => row.number === "TRX-025");
  assert.equal(sale.matched_quantity, null);
  assert.equal(sale.net_sales, "85500");
  assert.equal(sale.item_count, 2);
  assert.deepEqual(getTransactions({ partner_name: "pembeli langsung" }).data, []);
  for (const item of sale.product_summary) {
    const result = getTransactions({
      type: "penjualan", product_id: item.product_id, partner_name: sale.buyer.name.toUpperCase().slice(1),
      from: sale.transaction_date, to: sale.transaction_date, page_size: 1,
    });
    assert.deepEqual(result, { data: [{ ...sale, matched_quantity: -item.quantity }], total: 1, page: 1, page_size: 1 });
    assert.equal(inventory.getProduct(item.product_id).unit, "bal");
  }
  assert.deepEqual(getTransactions({ page: 2, page_size: 1 }).data, getTransactions().data.slice(1, 2));
  const detail = getTransaction(sale.id);
  assert.deepEqual(detail.items.map(item => [item.item_discount, item.allocated_transaction_discount, item.net_sales]), [
    ["5000", "6500", "58500"], ["0", "3000", "27000"],
  ]);
  assert.deepEqual(detail.totals, {
    gross_sales: "100000", item_discount: "5000", after_item_discounts: "95000", transaction_discount: "9500",
    net_sales: "85500", cost_of_goods: "76000", profit: "9500",
  });
  assert.equal(getTransaction(randomUUID()), null);
});

test("riwayat membuka revisi penjualan yang sama dan membedakan perubahan stok terakhir dari kuantitas", () => {
  const id = "8c36ba0d-d5d5-4b55-b80f-ff601bf47024";
  const detail = getTransaction(id);
  assert.equal(detail.revision, 2);
  assert.equal(detail.number, "TRX-024");
  assert.deepEqual(detail.items[0].stock_change, { before: 47, after: 48 });
  assert.deepEqual(detail.items[0].original_stock_change, { before: 52, after: 47 });
  const row = getTransactions({ product_id: detail.items[0].product_id }).data.find(row => row.id === id);
  assert.equal(row.product_summary[0].quantity, 4);
  assert.equal(row.matched_quantity, -4);
});

test("mengubah nama mitra tidak mengubah filter dan tampilan nama pada penjualan lama", () => {
  const sale = getTransactions().data.find(row => row.number === "TRX-025");
  const renamed = updatePartner(sale.buyer.partner_id, { name: "Mitra Berganti Nama" });
  assert.equal(renamed.name, "Mitra Berganti Nama");
  assert.equal(getPartner(sale.buyer.partner_id).name, renamed.name);
  assert.equal(getTransaction(sale.id).buyer.name, "Toko A");
  assert.deepEqual(getTransactions({ partner_name: "TOKO A" }).data, [sale]);
  assert.deepEqual(getTransactions({ partner_name: renamed.name }).data, []);
});

test("stok awal, penerimaan, dan penyesuaian terbaca dari catatan Produk yang sama", () => {
  const { product, opening_transaction_id } = inventory.createProduct({
    name: "Produk uji FS-07", category: "Keripik", unit: "pak", opening_stock: 12, purchase_price: "1000",
  }, randomUUID(), randomUUID(), admin);
  const today = inventory.getInventoryBusinessDate();
  const receipt = inventory.saveStockReceipt({ items: [{ product_id: product.id, quantity: 8 }], transaction_date: today }, randomUUID(), admin);
  const adjustment = inventory.saveStockAdjustment(product.id, {
    counted_stock: 17, reason: "selisih_hitung_fisik", expected_stock_before: 20, note: "Audit",
  }, randomUUID(), admin);
  const rows = getTransactions({ product_id: product.id }).data;
  const opening = getTransaction(opening_transaction_id);
  assert.equal(opening.source, "opening_stock");
  assert.deepEqual(opening.items[0].stock_change, { before: 0, after: 12 });
  for (const [detail, expected] of [[receipt, 8], [adjustment, -3], [opening, 12]]) {
    assert.deepEqual(getTransaction(detail.id), detail);
    const row = rows.find(row => row.id === detail.id);
    assert.equal(row.number, detail.number);
    assert.equal(row.matched_quantity, expected);
    assert.equal(row.product_summary[0].quantity, Math.abs(expected));
  }
  assert.deepEqual(getTransaction(receipt.id).items[0].stock_change, { before: 12, after: 20 });
  assert.equal(getTransaction(adjustment.id).adjustment_reason, "selisih_hitung_fisik");
});
