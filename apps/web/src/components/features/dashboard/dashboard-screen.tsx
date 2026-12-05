import { LogOut } from "lucide-react";

import { submitMockLogout } from "@/components/features/auth/actions";
import { AdminDesktopNavigation } from "@/components/features/navigation/admin-desktop-navigation";
import { AdminMobileNavigation } from "@/components/features/navigation/admin-mobile-navigation";
import type { AdminNavigationItem } from "@/components/features/navigation/navigation-link";
import { Button } from "@/components/shared/button";
import { PageHeader } from "@/components/shared/page-header";
import { SonySnackBrand } from "@/components/shared/sony-snack-brand";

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

export function DashboardScreen({ name }: { name: string }) {
  return (
    <div className="flex min-h-dvh flex-col bg-asah-surface font-asah-sans text-asah-ink min-[810px]:grid min-[810px]:grid-cols-[var(--container-asah-admin-sidebar)_minmax(0,1fr)]">
      <AdminDesktopNavigation
        homeHref={dashboardHref}
        currentHref={dashboardHref}
        links={desktopLinks}
        accountLabel={name}
        accountAction={<LogoutForm />}
        variant="sidebar"
      />
      <header className="flex min-h-18 items-center justify-between gap-asah-12 bg-asah-ink px-asah-20 py-asah-12 text-asah-white min-[810px]:hidden">
        <SonySnackBrand />
        <p className="min-w-0 text-right text-xs wrap-break-word">{name}</p>
      </header>
      <main className="grid min-w-0 content-start gap-asah-20 px-asah-20 py-asah-24 min-[810px]:p-asah-32">
        <PageHeader
          title="Dashboard"
          breadcrumb={<p className="font-semibold tracking-widest text-asah-action-strong uppercase">Workspace inventori</p>}
          description="Pantau stok dan transaksi Sony Snack."
          variant="plain"
        />
        <section aria-labelledby="dashboard-summary" className="space-y-asah-8 rounded-2xl border border-asah-line bg-asah-white p-asah-16 min-[810px]:p-asah-20">
          <h2 id="dashboard-summary" className="text-asah-card font-bold">Ringkasan</h2>
          <p className="text-asah-label text-asah-text-secondary">Belum ada data untuk ditampilkan.</p>
        </section>
      </main>
      <div className="sticky bottom-0 mt-auto max-h-dvh overflow-y-auto bg-asah-surface px-asah-16 pt-asah-12 pb-[max(var(--spacing-asah-16),env(safe-area-inset-bottom))] min-[810px]:hidden">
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
