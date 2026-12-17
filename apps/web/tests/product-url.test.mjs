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

const { productSaleUrl } = await import("../src/components/features/inventory/product-url.ts");
const basreng = "de305d54-75b4-431b-adb2-eb6b9e546014";

test("Catat penjualan dari Detail Produk membawa produk dan saringan daftar asalnya", () => {
  assert.equal(productSaleUrl(basreng, { page: 1, page_size: 20 }), `/dashboard/catat-penjualan?product=${basreng}`);
  assert.equal(productSaleUrl(basreng, { q: "bas", category: "Keripik", page: 2, page_size: 50 }),
    `/dashboard/catat-penjualan?q=bas&category=Keripik&page=2&page_size=50&product=${basreng}`);
});
