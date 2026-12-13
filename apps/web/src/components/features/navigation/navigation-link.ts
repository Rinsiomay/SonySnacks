import {
  Boxes,
  ChartColumn,
  ClipboardList,
  LayoutDashboard,
  Receipt,
  Users,
} from "lucide-react";

export const inventoryHref = "/dashboard/produk";
export const partnersHref = "/dashboard/mitra";
export const historyHref = "/dashboard/riwayat";
export const reportsHref = "/dashboard/rekap";
export const analyticsHref = "/dashboard/analitik";
export const salesHref = "/dashboard/catat-penjualan";

export interface NavigationLink {
  href: string;
  label: string;
}

export const adminNavigationIcons = {
  dashboard: LayoutDashboard,
  inventory: Boxes,
  sales: Receipt,
  partners: Users,
  reports: ClipboardList,
  analytics: ChartColumn,
};

export interface AdminNavigationItem {
  href?: string;
  label: string;
  icon: keyof typeof adminNavigationIcons;
}
