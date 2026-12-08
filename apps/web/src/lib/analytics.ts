import "server-only";

import { historicalDailyRevenue } from "./fixtures/historical-daily-revenue";
import { defaultReportPeriod, type ReportPeriod } from "./report-period";
import { getSalesForPeriod } from "./transactions";

export type AnalyticsGroup = "day" | "week" | "month";
type Horizon = Exclude<AnalyticsGroup, "day">;
type Source = "operational" | "historical" | "combined" | "dummy" | "missing";
type ForecastStatus = "available" | "insufficient_data" | "not_configured";
type Demo = "available" | "gap" | "missing";

export interface RevenuePoint extends ReportPeriod {
  revenue: string | null;
  source: Source;
}

export interface RevenueForecast extends ReportPeriod {
  horizon: Horizon;
  revenue: string | null;
  status: ForecastStatus;
  method: string | null;
  updated_at: string | null;
  reason: string | null;
}

export interface AnalyticsResult {
  period: ReportPeriod;
  as_of: string;
  group_by: AnalyticsGroup;
  revenue: string | null;
  data_mode: "actual" | "dummy";
  series: RevenuePoint[];
  forecasts: RevenueForecast[];
}

interface OperationalCoverage {
  start: string;
  verified: readonly ReportPeriod[];
}

type SavedForecast = Omit<RevenueForecast, keyof ReportPeriod> & { period_from: string; period_to: string };

export const MOCK_OPERATIONAL_START_DATE = "2026-12-01";
const mockOperationalCoverage: OperationalCoverage = { start: MOCK_OPERATIONAL_START_DATE, verified: [] };
export const HYBRID_FORECAST_METHOD = "Stage2_Hybrid_SARIMAX_MA56_Kal4Fase";
export const BASELINE_FORECAST_METHOD = "baseline_rata_rata_bergerak";
export const MAX_ANALYTICS_GROUPS = 366;

const dayMs = 86_400_000;
const zero = BigInt(0);
const weekDays = BigInt(7);
const demoAsOf = "2026-06-28";
const demoWeeklyRevenue: Readonly<Record<"available" | "gap", readonly (bigint | null)[]>> = {
  available: [BigInt(2_400_000), BigInt(3_100_000), BigInt(2_800_000), BigInt(4_000_000)],
  gap: [BigInt(2_400_000), null, zero, BigInt(4_000_000)],
};

const availableDemoForecasts: readonly SavedForecast[] = [
  { horizon: "week", period_from: "2026-06-29", period_to: "2026-07-05", revenue: "3600000", status: "available", method: BASELINE_FORECAST_METHOD, updated_at: "2026-06-28T23:30:00+07:00", reason: null },
  { horizon: "month", period_from: "2026-07-01", period_to: "2026-07-31", revenue: "15200000", status: "available", method: HYBRID_FORECAST_METHOD, updated_at: "2026-06-28T23:30:00+07:00", reason: null },
];

const missingDemoForecasts: readonly SavedForecast[] = [
  { horizon: "week", period_from: "2026-06-29", period_to: "2026-07-05", revenue: null, status: "insufficient_data", method: null, updated_at: null, reason: "Catatan penjualan belum mencakup 14 dari 28 hari terakhir." },
  { horizon: "month", period_from: "2026-07-01", period_to: "2026-07-31", revenue: null, status: "not_configured", method: null, updated_at: null, reason: "Sumber untuk periode ini belum disiapkan." },
];

export function getAnalyticsContext(now = new Date(), scenario = process.env.SONY_SNACK_ANALYTICS_DEMO) {
  const demo: Demo | null = scenario === "available" || scenario === "gap" || scenario === "missing" ? scenario : null;
  const currentPeriod = defaultReportPeriod(now);
  const defaultPeriod = demo ? { from: "2026-06-01", to: demoAsOf } : currentPeriod;
  return { demo, asOf: defaultPeriod.to, defaultPeriod };
}

function dateString(timestamp: number) {
  return new Date(timestamp).toISOString().slice(0, 10);
}

function nextGroupStart(timestamp: number, group: AnalyticsGroup) {
  const date = new Date(timestamp);
  if (group === "month") return date.setUTCMonth(date.getUTCMonth() + 1, 1);
  const days = group === "week" ? 7 - (date.getUTCDay() + 6) % 7 : 1;
  return timestamp + days * dayMs;
}

export function isAnalyticsRangeSupported(period: ReportPeriod, group: AnalyticsGroup) {
  let start = Date.parse(period.from);
  const end = Date.parse(period.to);
  for (let count = 0; count < MAX_ANALYTICS_GROUPS && start <= end; count++) {
    start = nextGroupStart(start, group);
  }
  return start > end;
}

function demoRevenue(date: number, demo: Demo): bigint | null {
  const offset = (date - Date.parse("2026-06-01")) / dayMs;
  if (demo === "missing" || offset < 0 || offset >= 28) return null;
  const weeklyRevenue = demoWeeklyRevenue[demo][Math.floor(offset / 7)];
  if (weeklyRevenue === null) return null;
  return weeklyRevenue / weekDays + (BigInt(offset % 7) < weeklyRevenue % weekDays ? BigInt(1) : zero);
}

function getOperationalRevenue(period: ReportPeriod, coverage: OperationalCoverage) {
  const totals = new Map<string, bigint>();
  const from = period.from < coverage.start ? coverage.start : period.from;
  if (from > period.to) return totals;
  for (const sale of getSalesForPeriod({ from, to: period.to })) {
    const date = sale.transaction_date;
    totals.set(date, (totals.get(date) ?? zero) + BigInt(sale.totals.net_sales));
  }
  return totals;
}

function getForecasts(asOf: string, demo: Demo | null): RevenueForecast[] {
  const saved = demo === "missing" ? missingDemoForecasts : demo ? availableDemoForecasts : [];
  const horizons: readonly Horizon[] = ["week", "month"];
  return horizons.map((horizon) => {
    const start = nextGroupStart(Date.parse(asOf), horizon);
    const from = dateString(start);
    const to = dateString(nextGroupStart(start, horizon) - dayMs);
    const result = saved.find((row) => row.horizon === horizon && row.period_from === from && row.period_to === to);
    return {
      horizon, from, to,
      revenue: result?.revenue ?? null,
      status: result?.status ?? "insufficient_data",
      method: result?.method ?? null,
      updated_at: result?.updated_at ?? null,
      reason: result ? result.reason : "Catatan penjualan belum mencakup 14 dari 28 hari terakhir.",
    };
  });
}

export function getAnalytics(
  { period, groupBy }: { period: ReportPeriod; groupBy: AnalyticsGroup },
  { asOf, demo }: ReturnType<typeof getAnalyticsContext> = getAnalyticsContext(),
  coverage: OperationalCoverage = mockOperationalCoverage,
): AnalyticsResult {
  const operational = demo ? null : getOperationalRevenue(period, coverage);
  const rangeEnd = Date.parse(period.to);
  const series: RevenuePoint[] = [];
  let total = zero;
  let complete = true;

  for (let start = Date.parse(period.from); start <= rangeEnd;) {
    const end = Math.min(nextGroupStart(start, groupBy) - dayMs, rangeEnd);
    let revenue = zero;
    let source: Source = demo ? "dummy" : dateString(start) >= coverage.start ? "operational" : "historical";
    for (let timestamp = start; timestamp <= end; timestamp += dayMs) {
      const date = dateString(timestamp);
      const isOperational = date >= coverage.start;
      let dailyRevenue: bigint | null = null;
      if (demo) {
        dailyRevenue = demoRevenue(timestamp, demo);
      } else if (isOperational) {
        const verified = date <= asOf && coverage.verified.some(({ from, to }) => from <= date && date <= to);
        if (verified) dailyRevenue = operational?.get(date) ?? zero;
        if (source === "historical") source = "combined";
      } else {
        const historical = historicalDailyRevenue[date];
        if (historical !== undefined && date <= asOf) dailyRevenue = BigInt(historical);
      }
      if (dailyRevenue === null) {
        source = "missing";
        complete = false;
        break;
      }
      revenue += dailyRevenue;
    }
    series.push({ from: dateString(start), to: dateString(end), revenue: source === "missing" ? null : String(revenue), source });
    total += revenue;
    start = end + dayMs;
  }

  return { period, as_of: asOf, group_by: groupBy, revenue: complete ? String(total) : null, data_mode: demo ? "dummy" : "actual", series, forecasts: getForecasts(asOf, demo) };
}

export function getDashboardForecasts() {
  const context = getAnalyticsContext();
  return { forecasts: getForecasts(context.asOf, context.demo), data_mode: context.demo ? "dummy" as const : "actual" as const };
}
