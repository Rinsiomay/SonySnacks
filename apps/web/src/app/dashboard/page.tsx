import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { DashboardScreen } from "@/components/features/dashboard/dashboard-screen";
import { getDashboardAnalytics } from "@/lib/analytics";
import { getDashboardOverview } from "@/lib/dashboard";
import { getCurrentSession } from "@/lib/session";

export const metadata: Metadata = { title: "Dashboard | Sony Snack" };

export default async function DashboardPage() {
  const session = await getCurrentSession();

  if (!session) redirect("/login");

  const overview = await getDashboardOverview();

  return <DashboardScreen name={session.name} overview={overview} analytics={getDashboardAnalytics()} />;
}
