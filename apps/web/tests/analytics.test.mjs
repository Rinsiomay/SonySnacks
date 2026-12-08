import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { test } from "node:test";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") return { url: "data:text/javascript,export {}", shortCircuit: true };
    if (context.parentURL?.includes("/src/lib/") && specifier.startsWith("./")) {
      return nextResolve(specifier + ".ts", context);
    }
    return nextResolve(specifier, context);
  },
});

const loadAnalytics = () => import("../src/lib/analytics.ts");

test("histori memakai kelompok Senin dan memotong kedua batas rentang", async () => {
  const { getAnalytics, getAnalyticsContext } = await loadAnalytics();
  const period = { from: "2023-08-05", to: "2023-08-07" };
  const result = getAnalytics({ period, groupBy: "week" }, getAnalyticsContext(new Date(), ""));
  assert.equal(result.data_mode, "actual");
  assert.equal(result.revenue, "27419000");
  assert.deepEqual(result.series, [
    { from: "2023-08-05", to: "2023-08-06", revenue: "25693000", source: "historical" },
    { from: "2023-08-07", to: "2023-08-07", revenue: "1726000", source: "historical" },
  ]);
});

test("tren Dashboard memakai bulan berjalan WIB dan seri mingguan yang sama dengan Analitik", async () => {
  const { getAnalytics, getAnalyticsContext, getDashboardAnalytics } = await loadAnalytics();
  const now = new Date("2026-12-07T17:00:00Z");
  const actual = getDashboardAnalytics(getAnalyticsContext(now, ""));
  assert.deepEqual(actual.period, { from: "2026-12-01", to: "2026-12-08" });
  assert.equal(actual.group_by, "week");
  assert.equal(actual.data_mode, "actual");
  assert.deepEqual(actual.series.map(({ from, to, revenue }) => [from, to, revenue]), [
    ["2026-12-01", "2026-12-06", null],
    ["2026-12-07", "2026-12-08", null],
  ]);

  const demo = getAnalyticsContext(now, "gap");
  const dashboard = getDashboardAnalytics(demo);
  assert.deepEqual(dashboard.period, { from: "2026-06-01", to: "2026-06-28" });
  assert.deepEqual(dashboard.series.map(({ revenue }) => revenue), ["2400000", null, "0", "4000000"]);
  assert.deepEqual(dashboard, getAnalytics({ period: dashboard.period, groupBy: dashboard.group_by }, demo));
});

test("cutover memilih satu sumber dan menjumlah net_sales terbaru dari catatan Riwayat", async () => {
  const { getAnalytics, getAnalyticsContext } = await loadAnalytics();
  const period = { from: "2026-06-29", to: "2026-07-01" };
  const context = getAnalyticsContext(new Date("2026-07-02T01:00:00Z"), "");
  const coverage = { start: "2026-06-30", verified: [{ from: "2026-06-30", to: "2026-07-01" }] };
  const day = getAnalytics({ period, groupBy: "day" }, context, coverage);
  assert.deepEqual(day.series.map(({ source, revenue }) => [source, revenue]), [
    ["historical", "866000"], ["operational", "85500"], ["operational", "0"],
  ]);
  assert.equal(day.revenue, "951500");
  assert.deepEqual(getAnalytics({ period, groupBy: "week" }, context, coverage).series, [
    { ...period, revenue: "951500", source: "combined" },
  ]);
  assert.deepEqual(getAnalytics({ period, groupBy: "month" }, context, coverage).series, [
    { from: "2026-06-29", to: "2026-06-30", revenue: "951500", source: "combined" },
    { from: "2026-07-01", to: "2026-07-01", revenue: "0", source: "operational" },
  ]);
  const unverified = getAnalytics({ period, groupBy: "week" }, context, { ...coverage, verified: [] });
  assert.equal(unverified.revenue, null);
  assert.deepEqual(unverified.series, [{ ...period, revenue: null, source: "missing" }]);
});

test("nol historis yang tercatat berbeda dari hari kosong dan celah sebelum go-live", async () => {
  const { getAnalytics, getAnalyticsContext } = await loadAnalytics();
  const context = getAnalyticsContext(new Date("2026-12-08T01:00:00Z"), "");
  for (const [date, revenue, source] of [
    ["2023-12-23", "0", "historical"], ["2023-09-04", null, "missing"],
    ["2026-10-26", null, "missing"], ["2026-12-01", null, "missing"],
  ]) {
    const period = { from: date, to: date };
    const result = getAnalytics({ period, groupBy: "day" }, context);
    assert.equal(result.revenue, revenue);
    assert.deepEqual(result.series, [{ ...period, revenue, source }]);
  }
});

test("dummy memisahkan celah, nol dan data lengkap serta menyediakan semua status perkiraan", async () => {
  const { getAnalytics, getAnalyticsContext } = await loadAnalytics();
  const period = { from: "2026-06-01", to: "2026-06-28" };
  const complete = getAnalytics({ period, groupBy: "week" }, getAnalyticsContext(new Date(), "available"));
  assert.equal(complete.revenue, "12300000");
  assert.equal(complete.data_mode, "dummy");
  assert.ok(complete.series.every(point => point.source === "dummy"));
  assert.deepEqual(complete.forecasts.map(forecast => [forecast.status, forecast.method]), [
    ["available", "baseline_rata_rata_bergerak"], ["available", "Stage2_Hybrid_SARIMAX_MA56_Kal4Fase"],
  ]);
  const gap = getAnalytics({ period, groupBy: "week" }, getAnalyticsContext(new Date(), "gap"));
  assert.equal(gap.revenue, null);
  assert.deepEqual(gap.series.map(point => point.revenue), ["2400000", null, "0", "4000000"]);
  const missing = getAnalytics({ period, groupBy: "week" }, getAnalyticsContext(new Date(), "missing"));
  assert.ok(missing.series.every(point => point.source === "missing"));
  assert.deepEqual(missing.forecasts.map(forecast => forecast.status), ["insufficient_data", "not_configured"]);
  assert.ok(missing.forecasts.every(forecast => forecast.reason && forecast.revenue === null && forecast.method === null));
});

test("perkiraan mengikuti tanggal WIB dan kalender berikutnya, terlepas dari rentang tren", async () => {
  const { getAnalytics, getAnalyticsContext } = await loadAnalytics();
  const context = getAnalyticsContext(new Date("2026-11-29T17:00:00Z"), "");
  const first = getAnalytics({ period: { from: "2023-08-05", to: "2023-08-07" }, groupBy: "month" }, context);
  const second = getAnalytics({ period: { from: "2026-10-26", to: "2026-10-26" }, groupBy: "day" }, context);
  assert.equal(first.as_of, "2026-11-30");
  assert.equal(first.revenue, "27419000");
  assert.deepEqual(first.forecasts, second.forecasts);
  assert.deepEqual(first.forecasts.map(({ horizon, from, to, status }) => [horizon, from, to, status]), [
    ["week", "2026-12-07", "2026-12-13", "insufficient_data"],
    ["month", "2026-12-01", "2026-12-31", "insufficient_data"],
  ]);
});

test("rentang lebar dapat dikelompokkan bulanan tanpa merender jutaan kelompok harian", async () => {
  const { isAnalyticsRangeSupported } = await loadAnalytics();
  assert.equal(isAnalyticsRangeSupported({ from: "2024-01-01", to: "2024-12-31" }, "day"), true);
  assert.equal(isAnalyticsRangeSupported({ from: "2024-01-01", to: "2025-01-01" }, "day"), false);
  assert.equal(isAnalyticsRangeSupported({ from: "2023-01-01", to: "2026-12-31" }, "month"), true);
  assert.equal(isAnalyticsRangeSupported({ from: "0001-01-01", to: "9999-12-31" }, "day"), false);
});

test("koreksi mengganti pendapatan transaksi yang sama dalam seri operasional", async () => {
  const { getAnalytics, getAnalyticsContext } = await loadAnalytics();
  const { getTransaction } = await import("../src/lib/transactions.ts");
  const { previewTransactionCorrection, commitTransactionCorrection } = await import("../src/lib/transaction-corrections.ts");
  const sale = getTransaction("8c36ba0d-d5d5-4b55-b80f-ff601bf47025");
  const period = { from: sale.transaction_date, to: sale.transaction_date };
  const context = getAnalyticsContext(new Date("2026-07-02T01:00:00Z"), "");
  const coverage = { start: period.from, verified: [period] };
  const read = () => getAnalytics({ period, groupBy: "day" }, context, coverage);
  assert.equal(read().revenue, "85500");

  const admin = { id: randomUUID(), name: "Admin demo" };
  const draft = { revision: sale.revision, items: [{ item_id: sale.items[0].id, quantity: 4 }] };
  const preview = previewTransactionCorrection(sale.id, draft, admin);
  const saved = commitTransactionCorrection(sale.id, { ...draft, preview_token: preview.preview_token }, randomUUID(), admin);
  assert.equal(saved.transaction.revision, sale.revision + 1);
  assert.deepEqual(read().series, [{ ...period, revenue: "72900", source: "operational" }]);
  assert.equal(read().revenue, "72900");
});
