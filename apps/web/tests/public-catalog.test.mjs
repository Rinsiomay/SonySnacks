import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") return { url: "data:text/javascript,export {}", shortCircuit: true };
    if (context.parentURL?.includes("/src/lib/") && /^\.\/[a-z-]+$/.test(specifier)) {
      return nextResolve(`${specifier}.ts`, context);
    }
    return nextResolve(specifier, context);
  },
});

const { getPublicBusinessProfile, getPublicProduct, getPublicProducts } = await import("../src/lib/public-catalog.ts");
const { productInquiryMessage, whatsappHref } = await import("../src/lib/whatsapp-link.ts");

const api = { SONY_SNACK_API_ORIGIN: "http://127.0.0.1:3001/" };
const product = {
  id: "5d4f7a52-0f4a-4b6e-9a51-2f7c1d3b9a01",
  name: "Basreng",
  description: null,
  photo_url: "/api/v1/uploads/products/basreng.webp",
};

test("katalog mengikuti paginasi API dan hanya mengirim field publik", async (t) => {
  const second = { ...product, id: "5d4f7a52-0f4a-4b6e-9a51-2f7c1d3b9a02", name: "Kerupuk" };
  const fetch = t.mock.method(globalThis, "fetch", async (url) => {
    const request = new URL(url);
    assert.equal(request.pathname, "/api/v1/public/products");
    const page = Number(request.searchParams.get("page"));
    const row = page === 1 ? product : second;
    return Response.json({ data: [{ ...row, stock: 0, purchase_price: 1200 }], page, page_size: 1, total: 2 });
  });

  assert.deepEqual(await getPublicProducts(api), [product, second]);
  assert.equal(fetch.mock.callCount(), 2);
});

test("detail membedakan 404 produk dari gangguan API", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 404 }));
  assert.deepEqual(await getPublicProduct(product.id, api), { status: "missing" });
  fetch.mock.mockImplementation(async () => new Response(null, { status: 503 }));
  assert.deepEqual(await getPublicProduct(product.id, api), { status: "unavailable" });
  assert.deepEqual(await getPublicProduct("id-tidak-valid", api), { status: "missing" });
  assert.equal(fetch.mock.callCount(), 2);
});

test("profil yang belum tersedia tidak menyediakan tautan kontak palsu", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(new URL(url).pathname, "/api/v1/public/business-profile");
    return new Response(null, { status: 404 });
  });
  assert.equal(await getPublicBusinessProfile(api), null);
  const profile = { name: "Sony Snack", address: "Alamat usaha", maps_url: "https://maps.google.com/?q=Sony+Snack", contact_name: "Kontak usaha", whatsapp_number: "6281234567890" };
  fetch.mock.mockImplementation(async () => Response.json(profile));
  assert.deepEqual(await getPublicBusinessProfile(api), profile);
});

test("katalog lokal memakai data contoh hanya saat mode review aktif", async () => {
  assert.equal(await getPublicProducts({}), null);
  const demo = { SONY_SNACK_CATALOG_DEMO: "1" };
  const [first] = await getPublicProducts(demo);
  assert.deepEqual(Object.keys(first).sort(), ["description", "id", "name", "photo_url"]);
  assert.deepEqual(await getPublicProduct(first.id, demo), { status: "found", product: first });
});

test("katalog memakai API jika origin Express dikonfigurasi saat mode review aktif", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => (
    Response.json({ data: [product], page: 1, page_size: 100, total: 1 })
  ));
  const env = { ...api, SONY_SNACK_CATALOG_DEMO: "1" };
  assert.deepEqual(await getPublicProducts(env), [product]);
  assert.equal(fetch.mock.calls[0].arguments[0], "http://127.0.0.1:3001/api/v1/public/products?page=1&page_size=100");
});

test("tautan WhatsApp membawa nama produk pada pesan awal", () => {
  const href = whatsappHref("+62 812-3456-7890", productInquiryMessage("Keripik Singkong Balado"));
  const url = new URL(href);
  assert.equal(url.origin + url.pathname, "https://wa.me/6281234567890");
  assert.equal(url.searchParams.get("text"), "Halo Sony Snack, saya mau tanya produk Keripik Singkong Balado.");
});
