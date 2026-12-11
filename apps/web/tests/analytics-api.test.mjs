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
    if (context.parentURL?.includes("/src/lib/") && specifier.startsWith("./")) {
      return nextResolve(specifier + ".ts", context);
    }
    return nextResolve(specifier, context);
  },
});

process.env.SONY_SNACK_API_ORIGIN = "http://express.test";
const { getAnalytics, getAnalyticsContext, getDashboardAnalytics, isAnalyticsRangeSupported } = await import("../src/lib/analytics.ts");
const period = { from: "2026-12-01", to: "2026-12-08" };

test("dashboard dan Analitik membaca respons §9 dari API dengan nol dan jeda terpisah", async (t) => {
  const response = {
    period,
    as_of: period.to,
    group_by: "week",
    revenue: null,
    data_mode: "actual",
    series: [
      { from: period.from, to: "2026-12-06", revenue: "0", source: "operational" },
      { from: "2026-12-07", to: period.to, revenue: null, source: "missing" },
    ],
    forecasts: [
      {
        horizon: "week", from: "2026-12-14", to: "2026-12-20", revenue: null,
        status: "insufficient_data", method: null, updated_at: null, reason: "Data dari server belum cukup.",
      },
      {
        horizon: "month", from: "2027-01-01", to: "2027-01-31", revenue: null,
        status: "not_configured", method: null, updated_at: null, reason: "Perkiraan bulanan belum dikonfigurasi.",
      },
    ],
  };
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json(response));
  const context = getAnalyticsContext(new Date("2026-12-07T17:00:00Z"));
  assert.deepEqual(await getDashboardAnalytics(context), response);
  assert.deepEqual(await getAnalytics({ period, groupBy: "week" }), response);
  assert.equal(fetch.mock.callCount(), 2);
  for (const { arguments: args } of fetch.mock.calls) {
    const [url, options] = args;
    assert.equal(url, "http://express.test/api/v1/analytics/trends-forecast?from=2026-12-01&to=2026-12-08&group_by=week");
    assert.equal(options.headers.Cookie, "sonysnacks_session=session-test");
    assert.equal(options.cache, "no-store");
  }
});

test("rentang lebar dapat dikelompokkan bulanan tanpa merender jutaan kelompok harian", () => {
  assert.equal(isAnalyticsRangeSupported({ from: "2024-01-01", to: "2024-12-31" }, "day"), true);
  assert.equal(isAnalyticsRangeSupported({ from: "2024-01-01", to: "2025-01-01" }, "day"), false);
  assert.equal(isAnalyticsRangeSupported({ from: "2023-01-01", to: "2026-12-31" }, "month"), true);
  assert.equal(isAnalyticsRangeSupported({ from: "0001-01-01", to: "9999-12-31" }, "day"), false);
});

test("respons gagal tidak diganti data mock dan sesi habis menuju login", async (t) => {
  const options = { period, groupBy: "day" };
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 503 }));
  await assert.rejects(() => getAnalytics(options), /503/);

  fetch.mock.mockImplementation(async () => Response.json({ code: "AUTH_REQUIRED" }, {
    status: 401, headers: { "Content-Type": "application/problem+json" },
  }));
  await assert.rejects(() => getAnalytics(options), /REDIRECT \/login/);
});
