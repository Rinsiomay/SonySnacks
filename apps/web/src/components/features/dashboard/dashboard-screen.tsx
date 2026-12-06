import { AdminShell } from "@/components/features/navigation/admin-shell";
import { PageHeader } from "@/components/shared/page-header";
import type { DashboardOverview } from "@/lib/dashboard";

import { DashboardActivity, DashboardShortcuts, DashboardSummary } from "./dashboard-overview";

export function DashboardScreen({ name, overview }: { name: string; overview: DashboardOverview }) {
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
      <DashboardActivity transactions={overview.recent_transactions} />
    </AdminShell>
  );
}
