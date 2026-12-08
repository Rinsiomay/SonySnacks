import { AdminShell } from "@/components/features/navigation/admin-shell";
import { analyticsHref } from "@/components/features/navigation/navigation-link";
import { PageHeader } from "@/components/shared/page-header";
import { RevenueForecastPanel } from "@/components/shared/revenue-forecast";
import { RevenueSimulationLabel } from "@/components/shared/revenue-simulation-label";
import type { AnalyticsGroup, AnalyticsResult } from "@/lib/analytics";
import type { ReportPeriod } from "@/lib/report-period";

import { AnalyticsFilters } from "./analytics-filters";
import { RevenueChart, RevenueTable } from "./revenue-trend";

export function AnalyticsScreen({ name, dates, groupBy, result, validDates, error }: {
  name: string;
  dates: ReportPeriod;
  groupBy: AnalyticsGroup;
  result: AnalyticsResult;
  validDates: boolean;
  error?: string;
}) {
  return (
    <AdminShell name={name} currentHref={analyticsHref} mainClassName="gap-asah-16 py-asah-20">
      <div className="space-y-asah-10">
        <PageHeader
          title="Analitik"
          breadcrumb={<p className="font-bold uppercase">Workspace inventori</p>}
          description="Pantau tren pendapatan penjualan dan perkiraan periode berikutnya."
          variant="plain"
        />
        {result.data_mode === "dummy" && <RevenueSimulationLabel />}
      </div>
      <div className="grid min-w-0 items-start gap-asah-16 min-[1100px]:grid-cols-[minmax(0,1fr)_290px]">
        <section aria-labelledby="revenue-trend" className="min-w-0 space-y-asah-12 rounded-2xl bg-asah-white p-asah-16 inset-ring inset-ring-asah-line min-[810px]:p-asah-20">
          <h2 id="revenue-trend" className="text-xl/6 font-bold">Tren pendapatan</h2>
          <AnalyticsFilters dates={dates} groupBy={groupBy} valid={validDates} />
          {error ? (
            <p role="alert" className="rounded-lg bg-asah-error-bg p-asah-12 text-sm/5 text-asah-error">{error}</p>
          ) : (
            <>
              <RevenueChart series={result.series} groupBy={result.group_by} revenue={result.revenue} />
              <RevenueTable series={result.series} />
            </>
          )}
        </section>
        <RevenueForecastPanel forecasts={result.forecasts} />
      </div>
    </AdminShell>
  );
}
