import { LogOut } from "lucide-react";

import { submitMockLogout } from "@/components/features/auth/actions";
import { AdminDesktopNavigation } from "@/components/features/navigation/admin-desktop-navigation";
import { AdminMobileNavigation } from "@/components/features/navigation/admin-mobile-navigation";
import type { AdminNavigationItem } from "@/components/features/navigation/navigation-link";
import { Button } from "@/components/shared/button";
import { PageHeader } from "@/components/shared/page-header";
import { SonySnackBrand } from "@/components/shared/sony-snack-brand";
import type { DashboardOverview } from "@/lib/dashboard";

import { DashboardActivity, DashboardShortcuts, DashboardSummary } from "./dashboard-overview";

const dashboardHref = "/dashboard";
const dashboard = { icon: "dashboard", label: "Dashboard", href: dashboardHref } satisfies AdminNavigationItem;
const partners = { icon: "partners", label: "Mitra" } satisfies AdminNavigationItem;
const reports = { icon: "reports", label: "Rekap Penjualan" } satisfies AdminNavigationItem;
const analytics = { icon: "analytics", label: "Analitik" } satisfies AdminNavigationItem;

const desktopLinks: AdminNavigationItem[] = [
  dashboard,
  { icon: "inventory", label: "Produk & Stok" },
  partners,
  { icon: "sales", label: "Riwayat Transaksi" },
  reports,
  analytics,
];

const mobileLinks: AdminNavigationItem[] = [
  dashboard,
  { icon: "inventory", label: "Stok" },
  { icon: "sales", label: "Riwayat" },
];

function LogoutForm() {
  return (
    <form action={submitMockLogout}>
      <Button variant="ghost" type="submit" className="w-full justify-start!">
        <LogOut aria-hidden="true" size={16} />
        Keluar
      </Button>
    </form>
  );
}

export function DashboardScreen({ name, overview }: { name: string; overview: DashboardOverview }) {
  return (
    <div className="flex min-h-dvh flex-col bg-asah-surface font-asah-sans text-asah-ink min-[810px]:grid min-[810px]:grid-cols-[var(--container-asah-admin-sidebar)_minmax(0,1fr)]">
      <AdminDesktopNavigation
        homeHref={dashboardHref}
        currentHref={dashboardHref}
        links={desktopLinks}
        accountLabel={name}
        accountAction={<LogoutForm />}
        workspaceLabel="Workspace inventori"
        variant="sidebar"
      />
      <header className="flex min-h-18 items-center justify-between gap-asah-12 bg-asah-ink px-asah-20 py-asah-12 text-asah-white min-[810px]:hidden">
        <SonySnackBrand variant="masthead" />
        <p className="min-w-0 text-right text-xs font-medium wrap-break-word">{name}</p>
      </header>
      <main className="grid min-w-0 content-start gap-asah-20 px-asah-20 py-asah-24 min-[810px]:p-asah-32">
        <PageHeader
          title="Dashboard"
          breadcrumb={<p className="font-bold uppercase">Workspace inventori</p>}
          description="Pantau stok dan transaksi Sony Snack."
          variant="plain"
        />
        <DashboardShortcuts />
        <DashboardSummary overview={overview} />
        <DashboardActivity transactions={overview.recent_transactions} />
      </main>
      <div className="sticky bottom-0 mt-auto max-h-dvh shrink-0 overflow-y-auto bg-asah-surface px-asah-16 pt-asah-12 pb-[max(var(--spacing-asah-14),env(safe-area-inset-bottom))] min-[810px]:hidden">
        <AdminMobileNavigation
          currentHref={dashboardHref}
          links={mobileLinks}
          menuLinks={[partners, reports, analytics]}
          menuAction={<LogoutForm />}
        />
      </div>
    </div>
  );
}
