import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { test } from "node:test";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") return { url: "data:text/javascript,export {}", shortCircuit: true };
    return nextResolve(specifier, context);
  },
});

const inventory = await import("../src/lib/products.ts");
const admin = { id: randomUUID(), name: "Admin demo" };
const productInput = { name: "Produk satuan dus", category: "Biskuit", unit: "dus", opening_stock: 0, purchase_price: "10000" };

test("opsi trim dan tahan login ulang, pilihan terkunci mengikuti jumlah pemakaian", () => {
  const firstSession = randomUUID();
  const nextSession = randomUUID();
  assert.equal(typeof inventory.createProductOption, "function");
  assert.deepEqual(inventory.createProductOption("category", " Biskuit "), { name: "Biskuit" });
  assert.deepEqual(inventory.createProductOption("unit", " dus "), { name: "dus" });
  assert.deepEqual(inventory.createProductOption("unit", " DUS "), { code: "DUPLICATE_NAME" });
  assert.equal(inventory.getProducts().options.categories.includes("Biskuit"), true);
  assert.deepEqual(inventory.getProductOptions("category").find(option => option.name === "Biskuit"),
    { name: "Biskuit", product_count: 0 });
  assert.deepEqual(inventory.renameProductOption("unit", "bal", "kantong"), { name: "kantong" });
  assert.equal(inventory.deleteProductOption("unit", "kantong"), undefined);
  assert.equal(inventory.getProducts().options.units.includes("kantong"), false);

  const photo = inventory.mockProductPhotoUpload(firstSession, "image/png", Buffer.from("demo"));
  const wrongSession = inventory.createProduct({ ...productInput, photo_upload_id: photo.upload_id }, nextSession, randomUUID(), admin);
  assert.deepEqual(wrongSession, { code: "VALIDATION_ERROR" });
  const created = inventory.createProduct({ ...productInput, photo_upload_id: photo.upload_id }, firstSession, randomUUID(), admin);
  assert.ok(created.product?.photo_url);
  assert.equal(inventory.getProduct(created.product.id)?.unit, "dus");
  assert.equal(inventory.getProducts({ category: "Biskuit" }).total, 1);
  assert.deepEqual(inventory.renameProductOption("category", "Biskuit", "Biskuit kering"), { code: "OPTION_IN_USE" });
  assert.deepEqual(inventory.deleteProductOption("category", "Biskuit"), { code: "OPTION_IN_USE" });
  assert.deepEqual(inventory.deleteProductOption("unit", "dus"), { code: "OPTION_IN_USE" });

  // Simulasikan perpindahan kategori dari Edit Produk pada fixture inventori.
  inventory.getProduct(created.product.id).category = "Keripik";
  assert.deepEqual(inventory.getProductOptions("category").find(option => option.name === "Biskuit"),
    { name: "Biskuit", product_count: 0 });
  assert.deepEqual(inventory.renameProductOption("category", "Biskuit", "Biskuit kering"), { name: "Biskuit kering" });
  assert.equal(inventory.deleteProductOption("category", "Biskuit kering"), undefined);
  assert.equal(inventory.getProducts().options.categories.includes("Biskuit kering"), false);
  assert.deepEqual(inventory.deleteProductOption("unit", "dus"), { code: "OPTION_IN_USE" });
});

test("validasi hasil hitung dan pencatatan pecah kemasan per produk", () => {
  const sealed = inventory.getProducts({ q: "Makaroni Pedas" }).data[0];
  const repacked = inventory.getProducts({ q: "Kacang Bawang" }).data[0];
  const input = { counted_stock: sealed.stock - 1, expected_stock_before: sealed.stock, reason: "pecah_kemasan" };
  const initialMovements = inventory.getProductStockMovements(sealed.id).total;
  for (const counted_stock of [-1, 1.5, "", undefined]) {
    assert.deepEqual(inventory.saveStockAdjustment(sealed.id, { ...input, counted_stock }, randomUUID(), admin),
      { code: "VALIDATION_ERROR" });
  }
  assert.deepEqual(inventory.saveStockAdjustment(sealed.id, { ...input, reason: "" }, randomUUID(), admin),
    { code: "VALIDATION_ERROR" });
  assert.equal(inventory.getProductStockMovements(sealed.id).total, initialMovements);

  const out = inventory.saveStockAdjustment(sealed.id, input, randomUUID(), admin);
  assert.equal(out.items.length, 1);
  assert.equal(inventory.getProduct(repacked.id).stock, repacked.stock);
  const incoming = inventory.saveStockAdjustment(repacked.id,
    { ...input, expected_stock_before: repacked.stock, counted_stock: repacked.stock + 3 }, randomUUID(), admin);
  assert.notEqual(incoming.id, out.id);
  assert.equal(incoming.items.length, 1);
  const outMove = inventory.getProductStockMovements(sealed.id).data[0];
  const inMove = inventory.getProductStockMovements(repacked.id).data[0];
  assert.equal(outMove.transaction_id, out.id);
  assert.equal(outMove.direction, "out");
  assert.equal(inMove.transaction_id, incoming.id);
  assert.equal(inMove.direction, "in");
  assert.equal(inventory.getProductTransactions({ product_id: repacked.id }).data[0].matched_quantity, 3);
});

test("penyesuaian menolak pratinjau usang tanpa menulis dan percobaan ulang sukses hanya menulis sekali", () => {
  const product = inventory.getProducts({ q: "Keripik Pisang" }).data[0];
  const startingHistory = inventory.getProductTransactions({ product_id: product.id }).total;
  const startingMovements = inventory.getProductStockMovements(product.id).total;
  const input = { counted_stock: 45, expected_stock_before: 48, reason: "selisih_hitung_fisik" };
  const competing = { ...input, counted_stock: 46 };
  const staleKey = randomUUID();
  assert.equal(typeof inventory.saveStockAdjustment, "function");
  const invalid = inventory.saveStockAdjustment(product.id, { ...input, counted_stock: 48 }, randomUUID(), admin);
  assert.deepEqual(invalid, { code: "NO_CHANGES" });
  assert.equal(inventory.saveStockAdjustment(product.id, competing, randomUUID(), admin).type, "penyesuaian_stok");
  assert.deepEqual(inventory.saveStockAdjustment(product.id, input, staleKey, admin), { code: "PREVIEW_CHANGED", stock: 46 });
  assert.equal(inventory.getProductTransactions({ product_id: product.id }).total, startingHistory + 1);
  assert.equal(inventory.getProductStockMovements(product.id).total, startingMovements + 1);

  const revised = { ...input, expected_stock_before: 46, counted_stock: 0 };
  const key = randomUUID();
  const saved = inventory.saveStockAdjustment(product.id, revised, key, admin);
  assert.match(saved.number, /^PS-\d+$/);
  assert.deepEqual(saved.items[0].stock_change, { before: 46, after: 0 });
  assert.equal(saved.items[0].quantity, 46);
  assert.deepEqual(inventory.saveStockAdjustment(product.id, revised, key, admin), saved);
  assert.deepEqual(inventory.saveStockAdjustment(product.id, { ...revised, counted_stock: 1 }, key, admin), { code: "IDEMPOTENCY_KEY_REUSED" });
  assert.equal(inventory.getProduct(product.id).stock, 0);
  const history = inventory.getProductTransactions({ product_id: product.id });
  assert.equal(history.total, startingHistory + 2);
  assert.equal(history.data.find(row => row.id === saved.id).matched_quantity, -46);
  const movements = inventory.getProductStockMovements(product.id);
  assert.equal(movements.total, startingMovements + 2);
  assert.equal(movements.data[0].stock_after, 0);
  assert.equal(movements.data[0].direction, "out");
});
