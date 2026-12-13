import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { AnalyticsHeading, AnalyticsScreen } from "@/components/features/analytics/analytics-screen";
import { AdminShell } from "@/components/features/navigation/admin-shell";
import { analyticsHref } from "@/components/features/navigation/navigation-link";
import { firstParam, type HistorySearchParams } from "@/components/features/transactions/transaction-url";
import { PageData } from "@/components/shared/page-data";
import { PageDataSnapshot } from "@/components/shared/page-data-cache";
import { getAnalytics, getAnalyticsContext, isAnalyticsRangeSupported, MAX_ANALYTICS_GROUPS, type AnalyticsGroup } from "@/lib/analytics";
import { pageDataKey } from "@/lib/page-data-key";
import { readReportPeriod, type ReportPeriod } from "@/lib/report-period";
import { getCurrentSession } from "@/lib/session";

export const metadata: Metadata = { title: "Analitik | Sony Snack" };

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<HistorySearchParams> }) {
  const session = await getCurrentSession();
  if (!session) redirect("/login");

  const context = getAnalyticsContext();
  const { from, to, group_by: group, demo } = await searchParams;
  if (demo !== undefined) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries({ from, to, group_by: group })) {
      const first = firstParam(value);
      if (first !== undefined) query.set(key, first);
    }
    redirect(query.size ? `${analyticsHref}?${query}` : analyticsHref);
  }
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
  const cacheKey = await pageDataKey(analyticsHref, { dates, groupBy });
  return (
    <AdminShell name={session.name} currentHref={analyticsHref} mainClassName="gap-asah-16 py-asah-20">
      <PageData cacheKey={cacheKey} heading={<AnalyticsHeading />} loading="Memuat data analitik">
        <AnalyticsData cacheKey={cacheKey} dates={dates} groupBy={groupBy} period={period}
          fetchPeriod={!error && period ? period : context.defaultPeriod} error={error} />
      </PageData>
    </AdminShell>
  );
}

async function AnalyticsData({ cacheKey, dates, groupBy, period, fetchPeriod, error }: {
  cacheKey: string;
  dates: ReportPeriod;
  groupBy: AnalyticsGroup;
  period: ReportPeriod | null;
  fetchPeriod: ReportPeriod;
  error?: string;
}) {
  const result = await getAnalytics({ period: fetchPeriod, groupBy });
  return (
    <PageDataSnapshot cacheKey={cacheKey}>
      <AnalyticsScreen dates={dates} groupBy={groupBy} result={result} validDates={period !== null} error={error} />
    </PageDataSnapshot>
  );
}
