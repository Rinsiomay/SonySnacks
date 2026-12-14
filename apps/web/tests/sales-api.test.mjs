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

const { previewSale, saveSale } = await import("../src/lib/sale-writes.ts");
const draft = {
  transaction_date: "2026-12-11",
  buyer: { type: "partner", partner_id: "3fa85f64-5717-4562-b3fc-2c963f66afa6" },
  items: [
    { product_id: "de305d54-75b4-431b-adb2-eb6b9e546014", quantity: 5, price_mode: "auto",
      discount: { type: "rp", value: "5000" } },
    { product_id: "2cf4f7e4-ff2e-4d6f-83bc-55a10144c1b1", quantity: 3, price_mode: "normal" },
  ],
  discount: { type: "persen", value: "10" },
};
const token = "1b0268f4-2cff-4986-b3dc-bcd837ec3730";
const key = "d97a5a8a-f132-4ee5-8868-f00dc74ca12d";
const preview = {
  preview_token: token, expires_at: "2026-12-11T12:10:00.000Z", transaction_date: draft.transaction_date,
  totals: { gross_sales: "100000", item_discount: "5000", after_item_discounts: "95000",
    transaction_discount: "9500", net_sales: "85500", cost_of_goods: "76000", profit: "9500" },
};
const detail = { id: "5ae8c5ec-5607-4b1d-8fd3-27d3b0af206a", number: "TRX-025", totals: preview.totals };

test("pratinjau dan simpan meneruskan draf dan jumlah dari API tanpa menghitung ulang", async (t) => {
  const api = t.mock.method(globalThis, "fetch", async path => path.endsWith("calculate-preview")
    ? Response.json(preview) : Response.json(detail, { status: 201 }));
  assert.deepEqual(await previewSale(draft), preview);
  assert.deepEqual(await saveSale({ ...draft, preview_token: token }, key), detail);
  const [[previewUrl, previewOptions], [saveUrl, saveOptions]] = api.mock.calls.map(call => call.arguments);
  assert.equal(previewUrl, "/api/v1/sales/calculate-preview");
  assert.equal(previewOptions.credentials, "same-origin");
  assert.equal(previewOptions.method, "POST");
  assert.equal(previewOptions.headers["Idempotency-Key"], undefined);
  assert.deepEqual(JSON.parse(previewOptions.body), draft);
  assert.equal(saveUrl, "/api/v1/sales");
  assert.equal(saveOptions.method, "POST");
  assert.equal(saveOptions.headers["Idempotency-Key"], key);
  assert.deepEqual(JSON.parse(saveOptions.body), { ...draft, preview_token: token });
});

test("gagal jaringan atau 503 bisa dikirim ulang dengan payload dan kunci yang sama", async (t) => {
  const request = { ...draft, preview_token: token };
  const api = t.mock.method(globalThis, "fetch", async () => {
    throw new TypeError("koneksi putus");
  });
  await assert.rejects(() => saveSale(request, key), /koneksi putus/);
  api.mock.mockImplementation(async () => Response.json({ code: "SERVICE_UNAVAILABLE" }, {
    status: 503, headers: { "Content-Type": "application/problem+json" },
  }));
  await assert.rejects(() => saveSale(request, key), /503/);
  api.mock.mockImplementation(async () => Response.json(detail, { status: 201 }));
  assert.deepEqual(await saveSale(request, key), detail);
  const options = api.mock.calls.map(call => call.arguments[1]);
  assert.deepEqual(options[1], options[0]);
  assert.deepEqual(options[2], options[0]);
});

test("kode, indeks baris dan nilai pendukung problem penjualan diteruskan dari Express", async (t) => {
  const problem = {
    type: "about:blank", title: "Conflict", status: 409, detail: "Stok Kerupuk tersisa 2 bal.",
    code: "STOCK_INSUFFICIENT",
    errors: [{ path: "/items/1/quantity", message: "Pilih maksimal 2 bal.", available_quantity: 2 }],
  };
  t.mock.method(globalThis, "fetch", async () => Response.json(problem, {
    status: 409, headers: { "Content-Type": "application/problem+json" },
  }));
  assert.deepEqual(await previewSale(draft), problem);
});

test("AUTH_REQUIRED dari endpoint penjualan mengarahkan browser ke login", async (t) => {
  const assign = t.mock.fn();
  globalThis.window = { location: { assign } };
  t.after(() => { delete globalThis.window; });
  t.mock.method(globalThis, "fetch", async () => Response.json({
    type: "about:blank", title: "Unauthorized", status: 401, detail: "Sesi tidak ditemukan.", code: "AUTH_REQUIRED",
  }, { status: 401, headers: { "Content-Type": "application/problem+json" } }));
  await previewSale(draft);
  assert.deepEqual(assign.mock.calls[0].arguments, ["/login"]);
});
