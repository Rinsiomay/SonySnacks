import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { AnalyticsScreen } from "@/components/features/analytics/analytics-screen";
import { firstParam, type HistorySearchParams } from "@/components/features/transactions/transaction-url";
import { getAnalytics, getAnalyticsContext, isAnalyticsRangeSupported, MAX_ANALYTICS_GROUPS } from "@/lib/analytics";
import { readReportPeriod } from "@/lib/report-period";
import { getCurrentSession } from "@/lib/session";

export const metadata: Metadata = { title: "Analitik | Sony Snack" };

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<HistorySearchParams> }) {
  const session = await getCurrentSession();
  if (!session) redirect("/login");

  const context = getAnalyticsContext();
  const { from, to, group_by: group } = await searchParams;
  const requestedGroup = firstParam(group);
  const groupBy = requestedGroup === "day" || requestedGroup === "month" ? requestedGroup : "week";
  const dates = from === undefined && to === undefined
    ? context.defaultPeriod
    : { from: firstParam(from) ?? "", to: firstParam(to) ?? "" };
  const period = readReportPeriod(dates.from, dates.to);
  let error: string | undefined;
  if (!period) {
    error = "Pilih kedua tanggal. Tanggal akhir harus sama dengan atau setelah tanggal mulai.";
  } else if (!isAnalyticsRangeSupported(period, groupBy)) {
    error = `Grafik dan tabel memuat maksimal ${MAX_ANALYTICS_GROUPS} kelompok. Pilih rentang lebih pendek atau gunakan kelompok yang lebih besar.`;
  }
  const result = getAnalytics({ period: !error && period ? period : context.defaultPeriod, groupBy }, context);

  return <AnalyticsScreen name={session.name} dates={dates} groupBy={groupBy} result={result} validDates={period !== null} error={error} />;
}
