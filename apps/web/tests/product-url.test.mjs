import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

const src = new URL("../src/", import.meta.url);
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) return nextResolve(new URL(specifier.slice(2) + ".ts", src).href, context);
    return nextResolve(specifier, context);
  },
});

const { editProductUrl, listSaleUrl, productSaleUrl, productsUrl, saleSource } = await import("../src/components/features/inventory/product-url.ts");
const basreng = "de305d54-75b4-431b-adb2-eb6b9e546014";

test("Catat penjualan dari Detail Produk membawa produk dan saringan daftar asalnya", () => {
  assert.equal(productSaleUrl(basreng, { page: 1, page_size: 20 }), `/dashboard/catat-penjualan?product=${basreng}`);
  assert.equal(productSaleUrl(basreng, { q: "bas", category: "Keripik", page: 2, page_size: 50 }),
    `/dashboard/catat-penjualan?q=bas&category=Keripik&page=2&page_size=50&product=${basreng}`);
});

test("Catat penjualan kembali ke halaman tempat tombolnya ditekan", () => {
  const list = { q: "bas", category: "Keripik", page: 2, page_size: 50 };
  assert.equal(listSaleUrl({ page: 1, page_size: 20 }), "/dashboard/catat-penjualan?from=list");
  assert.equal(listSaleUrl({ ...list, status: "archived" }),
    "/dashboard/catat-penjualan?q=bas&category=Keripik&status=archived&page=2&page_size=50&from=list");

  assert.deepEqual(saleSource({}, {}), { href: "/dashboard", label: "Dashboard" });
  assert.deepEqual(saleSource(list, { fromList: true }),
    { href: "/dashboard/produk?q=bas&category=Keripik&page=2&page_size=50", label: "Produk & Stok" });
  assert.deepEqual(saleSource({ status: "archived" }, { fromList: true }),
    { href: "/dashboard/produk?status=archived", label: "Produk & Stok" });
  assert.deepEqual(saleSource(list, { product: { id: basreng, name: "Basreng" } }),
    { href: `/dashboard/produk?q=bas&category=Keripik&page=2&page_size=50&product=${basreng}`, label: "Detail Produk / Basreng" });
});

test("tab Arsip terbawa di alamat daftar, detail, dan edit; tab Aktif tanpa penanda", () => {
  assert.equal(productsUrl({ status: "archived" }), "/dashboard/produk?status=archived");
  assert.equal(productsUrl({ status: "active" }), "/dashboard/produk");
  assert.equal(productsUrl({ q: "bas", category: "Keripik", page: 2, status: "archived", product: basreng }),
    `/dashboard/produk?q=bas&category=Keripik&status=archived&page=2&product=${basreng}`);
  assert.equal(editProductUrl(basreng, { status: "archived" }, true),
    `/dashboard/produk/edit?status=archived&product=${basreng}&from=detail`);
});
