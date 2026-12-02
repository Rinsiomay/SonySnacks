import {
  Boxes,
  ChartColumn,
  ClipboardList,
  LayoutDashboard,
  Receipt,
  Users,
} from "lucide-react";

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

export interface AdminNavigationLink extends NavigationLink {
  icon: keyof typeof adminNavigationIcons;
}
