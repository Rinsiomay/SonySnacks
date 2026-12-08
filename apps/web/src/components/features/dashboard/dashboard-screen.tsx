import { AdminShell } from "@/components/features/navigation/admin-shell";
import { PageHeader } from "@/components/shared/page-header";
import { RevenueForecastPanel } from "@/components/shared/revenue-forecast";
import type { AnalyticsResult } from "@/lib/analytics";
import type { DashboardOverview } from "@/lib/dashboard";

import { DashboardActivity, DashboardShortcuts, DashboardSummary } from "./dashboard-overview";

export function DashboardScreen({ name, overview, forecast }: {
  name: string;
  overview: DashboardOverview;
  forecast: Pick<AnalyticsResult, "forecasts" | "data_mode">;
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
      <RevenueForecastPanel forecasts={forecast.forecasts} dummy={forecast.data_mode === "dummy"} wide />
      <DashboardActivity transactions={overview.recent_transactions} />
    </AdminShell>
  );
}
