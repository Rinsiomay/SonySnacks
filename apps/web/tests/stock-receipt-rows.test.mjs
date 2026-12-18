import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.includes("/src/lib/") && specifier.startsWith("./")) {
      return nextResolve(specifier + ".ts", context);
    }
    return nextResolve(specifier, context);
  },
});

const { receiptItems, receiptRowProblem, rowErrors, rowOptions } = await import("../src/lib/stock-receipt-rows.ts");
const basreng = { id: "a", name: "Basreng", stock: 36 };
const kerupuk = { id: "b", name: "Kerupuk", stock: 2147483640 };
const makaroni = { id: "c", name: "Makaroni", stock: 0 };
const products = [basreng, kerupuk, makaroni];
const row = (key, productId, quantity) => ({ key, productId, quantity });

test("baris kosong, desimal, nol, dan stok yang melewati batas dijelaskan per kolom", () => {
  assert.deepEqual(receiptRowProblem(row(1, "", ""), products),
    { product_id: "Pilih produk yang diterima.", quantity: "Masukkan bilangan bulat lebih dari 0." });
  for (const quantity of ["", "0", "2,5", "2.5", "-1", "1e3", "2147483648"]) {
    assert.deepEqual(receiptRowProblem(row(1, "a", quantity), products), { quantity: "Masukkan bilangan bulat lebih dari 0." }, quantity);
  }
  assert.deepEqual(receiptRowProblem(row(1, "b", "8"), products), { quantity: "Jumlah penerimaan melebihi kapasitas stok." });
  assert.deepEqual(receiptRowProblem(row(1, "hilang", "1"), products), { product_id: "Pilih produk yang diterima." });
  assert.deepEqual(receiptRowProblem(row(1, "a", "20"), products), {});
});

test("items mengikuti urutan baris dan hanya tersedia bila seluruh baris sah", () => {
  const rows = [row(7, "c", "12"), row(3, "a", "20")];
  assert.deepEqual(receiptItems(rows, products), [{ product_id: "c", quantity: 12 }, { product_id: "a", quantity: 20 }]);
  assert.equal(receiptItems([...rows, row(9, "", "5")], products), null);
  assert.equal(receiptItems([...rows, row(9, "a", "5")], products), null);
  assert.equal(receiptItems([], products), null);
});

test("pilihan baris tidak menawarkan produk baris lain atau produk yang baru ditolak server", () => {
  const rows = [row(1, "a", "1"), row(2, "", "")];
  const ids = (target, rejected = new Set()) => rowOptions(target, rows, products, rejected).map(({ id }) => id);
  assert.deepEqual(ids(rows[0]), ["a", "b", "c"]);
  assert.deepEqual(ids(rows[1]), ["b", "c"]);
  assert.deepEqual(ids(rows[1], new Set(["b"])), ["c"]);
  // Produk yang ditolak tetap tampil di barisnya sendiri supaya isian tidak hilang.
  assert.deepEqual(ids(rows[0], new Set(["a"])), ["a", "b", "c"]);
});

test("galat server menempel ke baris asalnya walau kunci baris tidak berurutan", () => {
  const rows = [row(7, "c", "12"), row(3, "a", "20")];
  assert.deepEqual(rowErrors(rows, [
    { item: 1, field: "product_id", message: "Produk Basreng sudah diarsipkan. Pilih produk lain." },
    { field: "transaction_date", message: "Tanggal transaksi tidak boleh di masa depan." },
    { item: 5, field: "quantity", message: "di luar daftar" },
  ]), { 3: { product_id: "Produk Basreng sudah diarsipkan. Pilih produk lain." } });
});
