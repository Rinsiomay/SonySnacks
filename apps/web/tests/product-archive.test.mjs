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

const { setProductArchived } = await import("../src/lib/product-writes.ts");
const id = "de305d54-75b4-431b-adb2-eb6b9e546014";

function problem(status, code) {
  return Response.json({ type: "about:blank", title: "x", status, code }, {
    status, headers: { "Content-Type": "application/problem+json" },
  });
}

test("arsipkan dan aktifkan kembali memanggil endpoint masing-masing tanpa body", async t => {
  const api = t.mock.method(globalThis, "fetch", async path => Response.json({ id, active: path.endsWith("/restore") }));
  assert.deepEqual(await setProductArchived(id, true), { product: { id, active: false } });
  assert.deepEqual(await setProductArchived(id, false), { product: { id, active: true } });
  const calls = api.mock.calls.map(call => call.arguments);
  assert.deepEqual(calls.map(([path]) => path), [`/api/v1/products/${id}/archive`, `/api/v1/products/${id}/restore`]);
  for (const [, options] of calls) {
    assert.equal(options.method, "POST");
    assert.equal(options.credentials, "same-origin");
    assert.equal(options.body, undefined);
  }
});

test("produk yang tidak ada dilaporkan, gangguan API dilempar supaya bisa dicoba lagi", async t => {
  const api = t.mock.method(globalThis, "fetch", async () => problem(404, "NOT_FOUND"));
  assert.deepEqual(await setProductArchived(id, true), { code: "NOT_FOUND" });
  api.mock.mockImplementation(async () => problem(503, "SERVICE_UNAVAILABLE"));
  await assert.rejects(() => setProductArchived(id, true), /503/);
});
