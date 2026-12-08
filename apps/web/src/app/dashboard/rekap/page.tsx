import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { ReportScreen } from "@/components/features/reports/report-screen";
import { firstParam, type HistorySearchParams } from "@/components/features/transactions/transaction-url";
import { defaultReportPeriod, readReportPeriod } from "@/lib/report-period";
import { getSalesSummary } from "@/lib/reports";
import { getCurrentSession } from "@/lib/session";

export const metadata: Metadata = { title: "Rekap Penjualan | Sony Snack" };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<HistorySearchParams> }) {
  const session = await getCurrentSession();
  if (!session) redirect("/login");

  const { from, to } = await searchParams;
  const dates = from === undefined && to === undefined
    ? defaultReportPeriod()
    : { from: firstParam(from) ?? "", to: firstParam(to) ?? "" };
  const period = readReportPeriod(dates.from, dates.to);

  return <ReportScreen name={session.name} dates={dates} report={period ? getSalesSummary(period) : null} />;
}
