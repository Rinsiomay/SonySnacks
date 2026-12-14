import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") return { url: "data:text/javascript,export {}", shortCircuit: true };
    if (specifier === "next/headers") {
      return { url: "data:text/javascript,export async function cookies() { return { get: () => ({ value: 'session-test' }) }; }", shortCircuit: true };
    }
    if (specifier === "next/navigation") {
      return { url: "data:text/javascript,export function redirect(path) { throw new Error('REDIRECT ' + path); }", shortCircuit: true };
    }
    if (context.parentURL?.includes("/src/lib/") && specifier.startsWith("./")) return nextResolve(specifier + ".ts", context);
    return nextResolve(specifier, context);
  },
});

process.env.SONY_SNACK_API_ORIGIN = "http://express.test";
const { getAllProductTransactions, getTransaction, getTransactions } = await import("../src/lib/transactions.ts");
const { getSalesSummary } = await import("../src/lib/reports.ts");
const { commitTransactionCorrection, correctionDiscountFields, previewTransactionCorrection } = await import("../src/lib/transaction-corrections.ts");
const id = "633bf782-2169-42d4-985d-d01722d3912c";
const productId = "d5e6584b-40d0-4805-bca9-426119e96cef";
const itemId = "1dca3cdb-4d91-4d38-b3d5-ee46b35fd653";
const token = "c908eb17-1146-45b4-9b2c-61c0419edf03";
const key = "0bdab787-cf2a-4af8-8b14-80a859f2650f";
const period = { from: "2026-12-15", to: "2026-12-16" };
const draft = { revision: 1, items: [{ item_id: itemId, quantity: 4 }] };

function problem(code, errors, status = 422) {
  return Response.json({ code, status, errors }, { status, headers: { "Content-Type": "application/problem+json" } });
}

test("Riwayat mengirim filter kontrak dan Detail Produk membaca semua halaman sesuai UUID", async t => {
  const row = { id, matched_quantity: -4 };
  const fetch = t.mock.method(globalThis, "fetch", async url => {
    const page = Number(new URL(url).searchParams.get("page")) || 1;
    return Response.json({ data: page === 1 ? [row] : [{ id: "next", matched_quantity: 20 }], page, page_size: 1, total: 2 });
  });
  await getTransactions({ ...period, product_id: productId, type: "penjualan", partner_name: "Mitra Uji", page: 2 });
  assert.deepEqual(await getAllProductTransactions(productId), [row, { id: "next", matched_quantity: 20 }]);
  const urls = fetch.mock.calls.map(({ arguments: [url] }) => url);
  assert.deepEqual(urls, [
    `http://express.test/api/v1/transactions?from=${period.from}&to=${period.to}&type=penjualan&product_id=${productId}&partner_name=Mitra+Uji&page=2`,
    `http://express.test/api/v1/transactions?product_id=${productId}&page_size=100`,
    `http://express.test/api/v1/transactions?product_id=${productId}&page=2&page_size=1`,
  ]);
});

test("detail dan rekap membaca hasil server, termasuk nol, dan mengarahkan sesi habis ke login", async t => {
  const empty = { period, transaction_count: 0, net_sales: "0", cost_of_goods: "0", profit: "0", products: [] };
  const fetch = t.mock.method(globalThis, "fetch", async path => {
    if (path.endsWith(id)) return Response.json({ id, revision: 2, items: [{ id: itemId }, { id: "other" }] });
    if (path.includes("/reports/")) return Response.json(empty);
    return problem("AUTH_REQUIRED", undefined, 401);
  });
  assert.equal((await getTransaction(id)).items.length, 2);
  assert.deepEqual(await getSalesSummary(period), empty);
  await assert.rejects(getTransactions(), /REDIRECT \/login/);
  assert.equal(fetch.mock.calls[1].arguments[0], `http://express.test/api/v1/reports/sales-summary?from=${period.from}&to=${period.to}`);
  assert.equal(fetch.mock.calls[1].arguments[1].headers.Cookie, "sonysnacks_session=session-test");
});

test("penolakan diskon menunjuk item pada payload koreksi dan diskon transaksi", async t => {
  const transaction = {
    discount: { type: "rp", value: "39000" },
    items: [{ id: "unchanged", discount: null }, { id: itemId, discount: { type: "rp", value: "60000" } }],
  };
  const errors = [
    { path: "/items/0/discount", message: "Maksimal Rp56.000.", max_discount: "56000" },
    { path: "/discount", message: "Sesuaikan potongan transaksi." },
  ];
  const fetch = t.mock.method(globalThis, "fetch", async () => problem("DISCOUNT_EXCEEDS_BASE", errors));
  const result = await previewTransactionCorrection(id, draft);
  assert.equal(result.code, "DISCOUNT_EXCEEDS_BASE");
  assert.deepEqual(correctionDiscountFields(transaction, draft, result), {
    [itemId]: { original: "60000", max: "56000", message: errors[0].message },
    transaction: { original: "39000", max: undefined, message: errors[1].message },
  });
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, `/api/v1/transactions/${id}/corrections/dry-run`);
  assert.equal(options.headers["Idempotency-Key"], undefined);
  assert.deepEqual(JSON.parse(options.body), draft);
});

test("pratinjau dengan potongan item di atas subtotal tidak bisa dipakai untuk simpan", async t => {
  t.mock.method(globalThis, "fetch", async () => Response.json({
    preview_token: token, items_after: [{ gross_sales: "56000", item_discount: "60000" }],
  }));
  await assert.rejects(previewTransactionCorrection(id, draft), /item discount above its subtotal/);
});

test("simpan ulang koreksi mempertahankan UUID, token, dan penyesuaian potongan", async t => {
  const payload = {
    ...draft, items: [{ ...draft.items[0], discount: { type: "rp", value: "0" } }],
    discount: { type: "rp", value: "36000" }, preview_token: token,
  };
  const success = { correction_id: "correction", transaction: { id, revision: 2 }, changes: [{ stock_delta: 1 }] };
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    if (fetch.mock.callCount() === 0) throw new TypeError("network disconnected");
    return Response.json(success, { status: 201 });
  });
  await assert.rejects(commitTransactionCorrection(id, payload, key), /network disconnected/);
  assert.deepEqual(await commitTransactionCorrection(id, payload, key), success);
  for (const { arguments: [url, options] } of fetch.mock.calls) {
    assert.equal(url, `/api/v1/transactions/${id}/corrections/commit`);
    assert.equal(options.headers["Idempotency-Key"], key);
    assert.equal(options.credentials, "same-origin");
    assert.deepEqual(JSON.parse(options.body), payload);
  }
});
