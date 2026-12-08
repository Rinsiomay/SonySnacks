import { AdminShell } from "@/components/features/navigation/admin-shell";
import { PageHeader } from "@/components/shared/page-header";
import { RevenueForecastPanel } from "@/components/shared/revenue-forecast";
import type { AnalyticsResult } from "@/lib/analytics";
import type { DashboardOverview } from "@/lib/dashboard";

import { DashboardActivity, DashboardShortcuts, DashboardSummary } from "./dashboard-overview";
import { DashboardSalesTrend } from "./dashboard-sales-trend";

export function DashboardScreen({ name, overview, analytics }: {
  name: string;
  overview: DashboardOverview;
  analytics: AnalyticsResult;
}) {
  return (
    <AdminShell name={name} currentHref="/dashboard">
      <PageHeader
        title="Dashboard"
        breadcrumb={<p className="font-bold uppercase">Workspace inventori</p>}
        description="Pantau stok dan transaksi Sony Snack."
        variant="plain"
      />
      <DashboardShortcuts />
      <DashboardSummary overview={overview} />
      <DashboardSalesTrend analytics={analytics} />
      <RevenueForecastPanel forecasts={analytics.forecasts} simulated={analytics.data_mode === "dummy"} wide />
      <DashboardActivity transactions={overview.recent_transactions} />
    </AdminShell>
  );
}
