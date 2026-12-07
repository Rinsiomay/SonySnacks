import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") return { url: "data:text/javascript,export {}", shortCircuit: true };
    if (context.parentURL?.includes("/src/lib/") && ["./products", "./product-price", "./stock-receipt-input"].includes(specifier)) {
      return nextResolve(`${specifier}.ts`, context);
    }
    return nextResolve(specifier, context);
  },
});

const partners = await import("../src/lib/partners.ts");
const { getActiveProducts } = await import("../src/lib/products.ts");

test("daftar memfilter mitra aktif sebelum paginasi dan memisahkan fixture kosong", () => {
  const first = partners.getPartners({ page_size: 2 });
  const second = partners.getPartners({ page: 2, page_size: 2 });
  assert.equal(first.data.length, 2);
  assert.equal(second.total, first.total);
  assert.ok(second.data.length > 0);
  assert.equal(first.data.some(({ id }) => id === second.data[0].id), false);
  assert.equal(partners.getPartners({ type: "toko", q: "  toKO a " }).data[0].name, "Toko A");
  assert.equal(partners.getPartners({ type: "sales", q: "toko A" }).total, 0);
  assert.equal(partners.getPartners({ page_size: 1000 }).page_size, 100);
  assert.deepEqual(partners.getPartners({}, "empty"), { data: [], page: 1, page_size: 20, total: 0 });
});

test("profil pertama mendapat kode tetap dan validasi nama berlaku saat tambah maupun edit", () => {
  const created = partners.createPartner({ name: "  Toko Uji  ", type: "toko", contact: "  " }, "empty");
  assert.equal(created.name, "Toko Uji");
  assert.equal(created.contact, null);
  assert.match(created.code, /^MIT-\d+$/);
  assert.equal(partners.createPartner({ name: "toko uji", type: "sales" }, "empty").code, "DUPLICATE_NAME");
  const second = partners.createPartner({ name: "Sales Uji", type: "sales" }, "empty");
  assert.equal(partners.updatePartner(second.id, { name: "  TOKO UJI  " }, "empty").code, "DUPLICATE_NAME");
  assert.equal(partners.updatePartner(created.id, { name: "TOKO UJI", contact: "  uji@example.test " }, "empty").contact, "uji@example.test");
  assert.equal(partners.updatePartner(created.id, { terms_note: "Catatan" }, "empty").contact, "uji@example.test");
  const cleared = partners.updatePartner(created.id, { contact: null }, "empty");
  assert.equal(cleared.contact, null);
  assert.equal(cleared.code, created.code);
  assert.deepEqual(partners.getPartner(created.id, "empty"), cleared);
  assert.equal(partners.getPartner(created.id).status, 404);
});

test("batch menolak seluruh perubahan dan menunjuk field bila satu baris bermasalah", () => {
  const partner = partners.getPartners({ q: "Toko A" }).data[0];
  const before = partners.getPriceReferences(partner.id);
  const old = before.data[0];
  const candidate = getActiveProducts().find((product) => !before.data.some(({ product_id }) => product_id === product.id));
  assert.ok(candidate);
  for (const invalid of ["", "-1", "1,5", "15.000", "9223372036854775808"]) {
    const result = partners.savePriceReferences(partner.id, { items: [
      { product_id: old.product_id, sale_price: "15000" },
      { product_id: candidate.id, sale_price: invalid },
    ] });
    assert.equal(result.status, 422);
    assert.equal(result.errors[0].path, "/items/1/sale_price");
    assert.deepEqual(partners.getPriceReferences(partner.id), before);
  }
  const duplicate = partners.savePriceReferences(partner.id, { items: [
    { product_id: old.product_id, sale_price: "15000" },
    { product_id: old.product_id, sale_price: "16000" },
  ] });
  assert.deepEqual(duplicate.errors.map(({ path }) => path), ["/items/0/product_id", "/items/1/product_id"]);
  assert.deepEqual(partners.getPriceReferences(partner.id), before);
});

test("batch yang sah menambah dan mengubah harga serta mempertahankan acuan di luar batch", () => {
  const partner = partners.getPartners({ q: "Toko A" }).data[0];
  const other = partners.getPartners({ type: "sales" }).data[0];
  const otherBefore = partners.getPriceReferences(other.id);
  const [old, unchanged] = partners.getPriceReferences(partner.id).data;
  const candidate = getActiveProducts().find((product) => product.id !== old.product_id && product.id !== unchanged.product_id);
  const result = partners.savePriceReferences(partner.id, { items: [
    { product_id: old.product_id, sale_price: "15000" },
    { product_id: candidate.id, sale_price: "0" },
  ] });
  assert.deepEqual(result.items.map(({ sale_price }) => sale_price), ["15000", "0"]);
  assert.equal(result.items[1].unit, candidate.unit);
  assert.deepEqual(partners.getPriceReferences(partner.id, { product_id: unchanged.product_id }).data, [unchanged]);
  assert.deepEqual(partners.getPriceReferences(other.id), otherBefore);
  assert.equal(partners.getPriceReferences(partner.id, { page_size: 1, page: 2 }).total, 3);
});
