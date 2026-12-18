import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { test } from "node:test";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") return { url: "data:text/javascript,export {}", shortCircuit: true };
    if (context.parentURL?.includes("/src/lib/") && /^\.\/[a-z-]+$/.test(specifier)) {
      return nextResolve(specifier + ".ts", context);
    }
    return nextResolve(specifier, context);
  },
});

const inventory = await import("../src/lib/mock-inventory.ts");
const { getTransactions } = await import("../src/lib/mock-transactions.ts");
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
  assert.deepEqual(inventory.createProductOption("unit", "sachet"), { name: "sachet" });
  assert.deepEqual(inventory.renameProductOption("unit", "sachet", "kantong"), { name: "kantong" });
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

  assert.equal(inventory.updateProduct(created.product.id, { category: "Keripik" }, firstSession).product.category, "Keripik");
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
  assert.equal(getTransactions({ product_id: repacked.id }).data[0].matched_quantity, 3);
});

test("penyesuaian menolak pratinjau usang tanpa menulis dan percobaan ulang sukses hanya menulis sekali", () => {
  const product = inventory.getProducts({ q: "Keripik Pisang" }).data[0];
  const startingHistory = getTransactions({ product_id: product.id }).total;
  const startingMovements = inventory.getProductStockMovements(product.id).total;
  const input = { counted_stock: 45, expected_stock_before: 48, reason: "selisih_hitung_fisik" };
  const competing = { ...input, counted_stock: 46 };
  const staleKey = randomUUID();
  assert.equal(typeof inventory.saveStockAdjustment, "function");
  const invalid = inventory.saveStockAdjustment(product.id, { ...input, counted_stock: 48 }, randomUUID(), admin);
  assert.deepEqual(invalid, { code: "NO_CHANGES" });
  assert.equal(inventory.saveStockAdjustment(product.id, competing, randomUUID(), admin).type, "penyesuaian_stok");
  assert.deepEqual(inventory.saveStockAdjustment(product.id, input, staleKey, admin), { code: "PREVIEW_CHANGED", stock: 46 });
  assert.equal(getTransactions({ product_id: product.id }).total, startingHistory + 1);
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
  const history = getTransactions({ product_id: product.id });
  assert.equal(history.total, startingHistory + 2);
  assert.equal(history.data.find(row => row.id === saved.id).matched_quantity, -46);
  const movements = inventory.getProductStockMovements(product.id);
  assert.equal(movements.total, startingMovements + 2);
  assert.equal(movements.data[0].stock_after, 0);
  assert.equal(movements.data[0].direction, "out");
});

test("penerimaan mencatat saldo aktual, berbagi nomor dengan stok awal, dan aman dikirim ulang", () => {
  const { product } = inventory.createProduct({
    ...productInput, name: "Uji penerimaan", category: "Keripik", unit: "pak", opening_stock: 48,
  }, randomUUID(), randomUUID(), admin);
  const previewed = { items: [{ product_id: product.id, quantity: 20 }], transaction_date: "2025-06-30", note: "Kemasan utuh" };
  const withQuantity = quantity => ({ ...previewed, items: [{ product_id: product.id, quantity }] });
  assert.equal(getTransactions({ product_id: product.id }).data.some(row => row.source === "pabrik"), false);
  const key = randomUUID();

  const competing = inventory.saveStockReceipt({ ...withQuantity(5), transaction_date: "2025-07-01" }, randomUUID(), admin);
  const saved = inventory.saveStockReceipt(previewed, key, admin);
  assert.equal(saved.type, "barang_masuk");
  assert.equal(saved.source, "pabrik");
  assert.equal(saved.channel, "dashboard");
  assert.equal(saved.transaction_date, previewed.transaction_date);
  assert.notEqual(saved.created_at.slice(0, 10), saved.transaction_date);
  assert.equal(saved.note, "Kemasan utuh");
  assert.equal(saved.totals, null);
  assert.equal(saved.discount, null);
  assert.deepEqual(saved.items[0].stock_change, { before: 53, after: 73 });
  assert.deepEqual(saved.items[0].original_stock_change, { before: 53, after: 73 });
  assert.equal(saved.items[0].purchase_price, product.purchase_price);
  assert.equal(inventory.getProduct(product.id).stock, 73);
  assert.deepEqual(inventory.saveStockReceipt(previewed, key, admin), saved);
  assert.deepEqual(inventory.saveStockReceipt(withQuantity(21), key, admin), { code: "IDEMPOTENCY_KEY_REUSED" });
  assert.equal(inventory.getProduct(product.id).stock, 73);

  const rows = getTransactions({ product_id: product.id }).data;
  const opening = rows.find(row => row.source === "opening_stock");
  assert.equal(new Set(rows.map(row => row.number)).size, 3);
  assert.ok(opening.number.startsWith("BM-"));
  assert.deepEqual(rows.filter(row => row.source === "pabrik").map(row => row.id), [competing.id, saved.id]);
  assert.equal(rows.find(row => row.id === saved.id).matched_quantity, 20);
  const { data: moves } = inventory.getProductStockMovements(product.id);
  assert.deepEqual(moves.map(move => move.transaction_number), [saved.number, competing.number, opening.number]);
  assert.equal(moves[0].direction, "in");
  assert.equal(moves[0].quantity, 20);
});

test("penerimaan memvalidasi jumlah, tanggal WIB, produk, dan kapasitas stok", () => {
  const { product } = inventory.createProduct({
    ...productInput, name: "Penerimaan stok nol", category: "Keripik", unit: "pak",
  }, randomUUID(), randomUUID(), admin);
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Jakarta" }).format(new Date());
  const valid = { items: [{ product_id: product.id, quantity: 1 }], transaction_date: today };
  const withQuantity = quantity => ({ ...valid, items: [{ product_id: product.id, quantity }] });
  for (const quantity of [0, -1, 1.5, "1", undefined, 2147483648]) {
    assert.deepEqual(inventory.saveStockReceipt(withQuantity(quantity), randomUUID(), admin), { code: "VALIDATION_ERROR" });
  }
  for (const transaction_date of ["", "9999-01-01", "2025-02-29", "1/2/2025"]) {
    assert.deepEqual(inventory.saveStockReceipt({ ...valid, transaction_date }, randomUUID(), admin), { code: "VALIDATION_ERROR" });
  }
  assert.deepEqual(inventory.saveStockReceipt({ ...valid, items: [{ product_id: randomUUID(), quantity: 1 }] }, randomUUID(), admin), { code: "NOT_FOUND" });
  assert.equal(inventory.getProductStockMovements(product.id).total, 0);

  const first = inventory.saveStockReceipt(withQuantity(2147483646), randomUUID(), admin);
  assert.deepEqual(first.items[0].stock_change, { before: 0, after: 2147483646 });
  assert.deepEqual(inventory.saveStockReceipt(withQuantity(2), randomUUID(), admin), { code: "STOCK_LIMIT_EXCEEDED" });
  assert.equal(inventory.getProductStockMovements(product.id).total, 1);
});

test("satu penerimaan berisi banyak produk memakai satu nomor, dan satu item bermasalah membatalkan semuanya", () => {
  const [a, b] = ["Batch A", "Batch B"].map(name => inventory.createProduct({
    ...productInput, name, category: "Keripik", unit: "pak", opening_stock: 10,
  }, randomUUID(), randomUUID(), admin).product);
  const items = [{ product_id: b.id, quantity: 3 }, { product_id: a.id, quantity: 4 }];
  const batch = { items, transaction_date: "2025-06-30" };
  const before = getTransactions({}).total;
  for (const rejected of [
    [], [...items, items[0]], [...items, { product_id: randomUUID(), quantity: 1 }], [items[0], { ...items[1], quantity: 0 }],
  ]) {
    assert.ok("code" in inventory.saveStockReceipt({ ...batch, items: rejected }, randomUUID(), admin));
  }
  assert.equal(getTransactions({}).total, before);
  assert.deepEqual([a, b].map(({ id }) => inventory.getProduct(id).stock), [10, 10]);

  const key = randomUUID();
  const saved = inventory.saveStockReceipt(batch, key, admin);
  assert.deepEqual(saved.items.map(item => [item.product_id, item.stock_change]),
    [[b.id, { before: 10, after: 13 }], [a.id, { before: 10, after: 14 }]]);
  assert.deepEqual(inventory.saveStockReceipt(batch, key, admin), saved);
  assert.equal(getTransactions({}).total, before + 1);
  for (const { id } of [a, b]) {
    assert.equal(inventory.getProductStockMovements(id).data[0].transaction_number, saved.number);
    assert.equal(getTransactions({ product_id: id }).data.find(row => row.id === saved.id).product_summary.length, 2);
  }
});

test("edit menolak kategori draf yang dihapus dan mempertahankan nilai produk tersimpan", () => {
  const firstSession = randomUUID();
  const original = inventory.getProducts({ q: "Makaroni Pedas" }).data[0];
  const other = inventory.getProducts({ q: "Keripik Pisang" }).data[0];
  const category = "Kacang Panggang";
  inventory.createProductOption("category", category);
  const draftOptions = inventory.getProducts().options.categories;
  const photo = inventory.mockProductPhotoUpload(firstSession, "image/png", Buffer.from("edit"));
  const patch = { category, description: "Deskripsi dari draf", photo_upload_id: photo.upload_id };
  assert.deepEqual(inventory.getProductOptions("category").find(option => option.name === category),
    { name: category, product_count: 0 });
  assert.equal(inventory.deleteProductOption("category", category), undefined);
  assert.ok(draftOptions.includes(category));
  assert.deepEqual(inventory.updateProduct(original.id, patch, firstSession),
    { code: "VALIDATION_ERROR", field: "category" });
  assert.deepEqual(inventory.getProduct(original.id), original);
  assert.deepEqual(inventory.updateProduct(original.id, { name: ` ${other.name.toUpperCase()} ` }, firstSession),
    { code: "DUPLICATE_NAME" });

  const saved = inventory.updateProduct(original.id, { ...patch, category: original.category }, firstSession);
  assert.equal(saved.product.description, patch.description);
  assert.match(saved.product.photo_url, /^data:image\/png;base64,/);
});

test("edit parsial menjaga stok dan snapshot riwayat serta membedakan foto absen, diganti, dan dihapus", () => {
  const session = randomUUID();
  const { product } = inventory.createProduct({
    ...productInput, name: "Uji edit parsial", category: "Keripik", unit: "pak", opening_stock: 10,
    description: "Deskripsi awal", normal_sale_price: "15000",
  }, session, randomUUID(), admin);
  const receiptInput = { items: [{ product_id: product.id, quantity: 2 }], transaction_date: "2025-06-30" };
  const receipt = inventory.saveStockReceipt(receiptInput, randomUUID(), admin);
  const movements = inventory.getProductStockMovements(product.id);
  const history = getTransactions({ product_id: product.id });
  const photo = inventory.mockProductPhotoUpload(session, "image/png", Buffer.from("edit"));
  const patch = {
    name: ` ${product.name} `, purchase_price: "11000", normal_sale_price: null,
    description: null, photo_upload_id: photo.upload_id,
  };
  assert.deepEqual(inventory.updateProduct(product.id, patch, randomUUID()),
    { code: "VALIDATION_ERROR", field: "photo_upload_id" });
  assert.deepEqual(inventory.updateProduct(product.id, { purchase_price: "-1" }, session),
    { code: "VALIDATION_ERROR", field: "purchase_price" });
  const saved = inventory.updateProduct(product.id, { ...patch, stock: 0, sku: "lain", unit: "dus" }, session).product;
  assert.deepEqual([saved.name, saved.sku, saved.unit, saved.stock, saved.description, saved.normal_sale_price],
    [product.name, product.sku, "pak", 12, null, null]);
  assert.match(saved.photo_url, /^data:image\/png;base64,/);
  assert.deepEqual(inventory.getProductStockMovements(product.id), movements);
  assert.deepEqual(getTransactions({ product_id: product.id }), history);
  assert.equal(inventory.getStockReceipt(receipt.id).items[0].purchase_price, "10000");
  assert.equal(inventory.saveStockReceipt(receiptInput, randomUUID(), admin).items[0].purchase_price, "11000");
  assert.equal(inventory.updateProduct(product.id, { description: "Baru" }, session).product.photo_url, saved.photo_url);
  assert.equal(inventory.updateProduct(product.id, { photo_upload_id: null }, session).product.photo_url, null);
});
