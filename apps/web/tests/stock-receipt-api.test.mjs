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

const { saveStockReceipt } = await import("../src/lib/product-writes.ts");
const key = "d97a5a8a-f132-4ee5-8868-f00dc74ca12d";
const input = {
  items: [
    { product_id: "de305d54-75b4-431b-adb2-eb6b9e546014", quantity: 20 },
    { product_id: "2cf4f7e4-ff2e-4d6f-83bc-55a10144c1b1", quantity: 30 },
  ],
  transaction_date: "2026-12-18",
  note: "Kiriman truk",
};

function problem(status, body) {
  return Response.json({ type: "about:blank", title: "x", status, ...body }, {
    status, headers: { "Content-Type": "application/problem+json" },
  });
}

test("satu simpan mengirim seluruh item dalam satu permintaan dengan satu kunci idempotensi", async t => {
  const detail = { id: "5ae8c5ec-5607-4b1d-8fd3-27d3b0af206a", number: "BM-031", item_count: 2, items: [] };
  const api = t.mock.method(globalThis, "fetch", async () => Response.json(detail, { status: 201 }));
  assert.deepEqual(await saveStockReceipt(input, key), detail);
  assert.equal(api.mock.callCount(), 1);
  const [path, options] = api.mock.calls[0].arguments;
  assert.equal(path, "/api/v1/stock-in");
  assert.equal(options.method, "POST");
  assert.equal(options.headers.get("Idempotency-Key"), key);
  assert.deepEqual(JSON.parse(options.body), input);
});

test("galat per item membawa indeks baris, kolom, dan pesan dari API", async t => {
  t.mock.method(globalThis, "fetch", async () => problem(422, {
    code: "VALIDATION_ERROR", detail: "Produk Basreng sudah diarsipkan. Pilih produk lain.",
    errors: [
      { path: "/items/0/product_id", message: "Produk Basreng sudah diarsipkan. Pilih produk lain." },
      { path: "/items/1/quantity", message: "Jumlah Kerupuk membuat stok melewati batas 2.147.483.647." },
      { path: "/transaction_date", message: "Tanggal transaksi tidak boleh di masa depan." },
    ],
  }));
  assert.deepEqual(await saveStockReceipt(input, key), {
    code: "VALIDATION_ERROR",
    errors: [
      { item: 0, field: "product_id", message: "Produk Basreng sudah diarsipkan. Pilih produk lain." },
      { item: 1, field: "quantity", message: "Jumlah Kerupuk membuat stok melewati batas 2.147.483.647." },
      { field: "transaction_date", message: "Tanggal transaksi tidak boleh di masa depan." },
    ],
  });
});

test("galat format dari validator API diganti pesan yang bisa dibaca pengelola", async t => {
  t.mock.method(globalThis, "fetch", async () => problem(422, {
    code: "VALIDATION_ERROR", detail: "Body permintaan tidak valid.",
    errors: [
      { path: "/items/1/quantity", message: '"items[1].quantity" must be greater than or equal to 1' },
      { path: "/transaction_date", message: '"transaction_date" is required' },
      { path: "/items", message: '"items" must contain at least 1 items' },
    ],
  }));
  assert.deepEqual(await saveStockReceipt(input, key), {
    code: "VALIDATION_ERROR",
    errors: [
      { item: 1, field: "quantity", message: "Masukkan bilangan bulat lebih dari 0 sesuai batas jumlah." },
      { field: "transaction_date", message: "Pilih tanggal yang valid hingga hari ini." },
    ],
  });
});

test("kunci yang dipakai ulang dilaporkan, gangguan API dilempar supaya bisa dicoba lagi", async t => {
  const api = t.mock.method(globalThis, "fetch", async () => problem(409, { code: "IDEMPOTENCY_KEY_REUSED" }));
  assert.deepEqual(await saveStockReceipt(input, key), { code: "IDEMPOTENCY_KEY_REUSED" });
  api.mock.mockImplementation(async () => problem(503, { code: "SERVICE_UNAVAILABLE" }));
  await assert.rejects(() => saveStockReceipt(input, key), /503/);
});
