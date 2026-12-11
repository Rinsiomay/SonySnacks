import "server-only";

import { redirect } from "next/navigation";

import { isAuthRequired } from "./api-problem";
import { fetchPrivateApi, getSessionToken } from "./private-api";
import { defaultReportPeriod, type ReportPeriod } from "./report-period";

export type AnalyticsGroup = "day" | "week" | "month";
type Horizon = Exclude<AnalyticsGroup, "day">;
type Source = "operational" | "historical" | "combined" | "dummy" | "missing";
type ForecastStatus = "available" | "insufficient_data" | "not_configured";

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

export const HYBRID_FORECAST_METHOD = "Stage2_Hybrid_SARIMAX_MA56_Kal4Fase";
export const BASELINE_FORECAST_METHOD = "baseline_rata_rata_bergerak";
export const MAX_ANALYTICS_GROUPS = 366;

const dayMs = 86_400_000;

export function getAnalyticsContext(now = new Date()) {
  return { defaultPeriod: defaultReportPeriod(now) };
}

export function isAnalyticsRangeSupported(period: ReportPeriod, group: AnalyticsGroup) {
  let start = Date.parse(period.from);
  const end = Date.parse(period.to);
  for (let count = 0; count < MAX_ANALYTICS_GROUPS && start <= end; count++) {
    const date = new Date(start);
    if (group === "month") {
      start = date.setUTCMonth(date.getUTCMonth() + 1, 1);
    } else {
      const days = group === "week" ? 7 - (date.getUTCDay() + 6) % 7 : 1;
      start += days * dayMs;
    }
  }
  return start > end;
}

export async function getAnalytics({ period, groupBy }: { period: ReportPeriod; groupBy: AnalyticsGroup }): Promise<AnalyticsResult> {
  const token = await getSessionToken();
  if (!token) redirect("/login");

  const params = new URLSearchParams({ from: period.from, to: period.to, group_by: groupBy });
  const response = await fetchPrivateApi(`/analytics/trends-forecast?${params}`, token);
  if (await isAuthRequired(response)) redirect("/login");
  if (!response.ok) throw new Error(`Analytics request failed (${response.status}).`);
  return response.json();
}

export function getDashboardAnalytics(context = getAnalyticsContext()) {
  return getAnalytics({ period: context.defaultPeriod, groupBy: "week" });
}
