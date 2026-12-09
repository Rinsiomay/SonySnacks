import { LogOut } from "lucide-react";
import type { ReactNode } from "react";

import { submitMockLogout } from "@/components/features/auth/actions";
import { Button } from "@/components/shared/button";
import { SonySnackBrand } from "@/components/shared/sony-snack-brand";

import { AdminDesktopNavigation } from "./admin-desktop-navigation";
import { AdminMobileNavigation } from "./admin-mobile-navigation";
import { analyticsHref, historyHref, inventoryHref, partnersHref, reportsHref, type AdminNavigationItem } from "./navigation-link";

const dashboard = { icon: "dashboard", label: "Dashboard", href: "/dashboard" } satisfies AdminNavigationItem;
const partners = { icon: "partners", label: "Mitra", href: partnersHref } satisfies AdminNavigationItem;
const reports = { icon: "reports", label: "Rekap Penjualan", href: reportsHref } satisfies AdminNavigationItem;
const analytics = { icon: "analytics", label: "Analitik", href: analyticsHref } satisfies AdminNavigationItem;

const desktopLinks: AdminNavigationItem[] = [
  dashboard,
  { icon: "inventory", label: "Produk & Stok", href: inventoryHref },
  partners,
  { icon: "sales", label: "Riwayat Transaksi", href: historyHref },
  reports,
  analytics,
];

const mobileLinks: AdminNavigationItem[] = [
  dashboard,
  { icon: "inventory", label: "Stok", href: inventoryHref },
  { icon: "sales", label: "Riwayat", href: historyHref },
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

export function AdminShell({
  name,
  currentHref,
  mainClassName = "gap-asah-20 py-asah-24",
  hideMobileNavigation = false,
  children,
}: {
  name: string;
  currentHref: string;
  mainClassName?: string;
  hideMobileNavigation?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col bg-asah-surface font-asah-sans text-asah-ink min-[810px]:grid min-[810px]:grid-cols-[var(--container-asah-admin-sidebar)_minmax(0,1fr)]">
      <AdminDesktopNavigation
        homeHref={dashboard.href}
        currentHref={currentHref}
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
      <main className={`grid min-w-0 content-start px-asah-20 min-[810px]:p-asah-32 ${mainClassName}`}>
        {children}
      </main>
      {!hideMobileNavigation && (
        <div className="sticky bottom-0 mt-auto max-h-dvh shrink-0 overflow-y-auto bg-asah-surface px-asah-16 pt-asah-12 pb-[max(var(--spacing-asah-14),env(safe-area-inset-bottom))] min-[810px]:hidden">
          <AdminMobileNavigation
            currentHref={currentHref}
            links={mobileLinks}
            menuLinks={[partners, reports, analytics]}
            menuAction={<LogoutForm />}
          />
        </div>
      )}
    </div>
  );
}
