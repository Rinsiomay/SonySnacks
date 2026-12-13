import { PageHeader } from "@/components/shared/page-header";
import { RevenueForecastPanel } from "@/components/shared/revenue-forecast";
import type { AnalyticsResult } from "@/lib/analytics";
import type { DashboardOverview } from "@/lib/dashboard";

import { DashboardActivity, DashboardShortcuts, DashboardSummary } from "./dashboard-overview";
import { DashboardSalesTrend } from "./dashboard-sales-trend";

export function DashboardHeading() {
  return (
    <PageHeader
      title="Dashboard"
      breadcrumb={<p className="font-bold uppercase">Workspace inventori</p>}
      description="Pantau stok dan transaksi Sony Snack."
      variant="plain"
    />
  );
}

export function DashboardScreen({ overview, analytics }: {
  overview: DashboardOverview;
  analytics: AnalyticsResult;
}) {
  return (
    <>
      <DashboardHeading />
      <DashboardShortcuts />
      <DashboardSummary overview={overview} />
      <DashboardSalesTrend analytics={analytics} />
      <RevenueForecastPanel forecasts={analytics.forecasts} simulated={analytics.data_mode === "dummy"} wide />
      <DashboardActivity transactions={overview.recent_transactions} />
    </>
  );
}
