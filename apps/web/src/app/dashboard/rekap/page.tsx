import type { Metadata } from "next";
import { redirect, unstable_rethrow } from "next/navigation";
import { Suspense } from "react";

import { AdminShell } from "@/components/features/navigation/admin-shell";
import { reportsHref } from "@/components/features/navigation/navigation-link";
import { ReportScreen } from "@/components/features/reports/report-screen";
import { firstParam, type HistorySearchParams } from "@/components/features/transactions/transaction-url";
import { FeedbackState } from "@/components/shared/feedback-state";
import { CenteredLoading } from "@/components/shared/page-data";
import { PageDataSnapshot, PreviousPageData } from "@/components/shared/page-data-cache";
import { PageHeader } from "@/components/shared/page-header";
import { pageDataKey } from "@/lib/page-data-key";
import { defaultReportPeriod, readReportPeriod, type ReportPeriod } from "@/lib/report-period";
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

  if (!period) return <ReportScreen name={session.name} dates={dates} report={null} />;

  // Saat kembali ke Rekap dari halaman lain, tampilkan rekap terakhir untuk periode yang sama sambil data baru
  // dimuat, seperti Dashboard, Produk, dan Mitra. Rekap lama hanya-baca (Cetak nonaktif) sampai data baru tiba,
  // supaya angka sebelum koreksi tidak tercetak. Suspense sengaja tanpa key supaya ganti tanggal di layar ini
  // tetap memakai transisi ReportScreen (rekap lama tetap tampil, bukan diganti layar memuat).
  const cacheKey = await pageDataKey(reportsHref, period);
  return (
    <Suspense fallback={
      <PreviousPageData cacheKey={cacheKey} readOnly>
        <ReportFeedback name={session.name}><CenteredLoading title="Memuat rekap penjualan" /></ReportFeedback>
      </PreviousPageData>
    }>
      <ReportData cacheKey={cacheKey} name={session.name} period={period} />
    </Suspense>
  );
}

function ReportFeedback({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <AdminShell name={name} currentHref={reportsHref} mainClassName="gap-asah-14 py-asah-24 min-[810px]:gap-asah-20">
      <PageHeader variant="plain" title="Rekap Penjualan" />
      {children}
    </AdminShell>
  );
}

async function ReportData({ cacheKey, name, period }: { cacheKey: string; name: string; period: ReportPeriod }) {
  const report = await getSalesSummary(period).catch(error => {
    unstable_rethrow(error);
    return null;
  });
  if (!report) {
    return (
      <ReportFeedback name={name}>
        <FeedbackState state="error" title="Rekap penjualan belum bisa dimuat"
          action={{ label: "Coba lagi", href: `${reportsHref}?${new URLSearchParams({ ...period })}` }} />
      </ReportFeedback>
    );
  }
  return (
    <PageDataSnapshot cacheKey={cacheKey}>
      <ReportScreen name={name} dates={period} report={report} />
    </PageDataSnapshot>
  );
}
