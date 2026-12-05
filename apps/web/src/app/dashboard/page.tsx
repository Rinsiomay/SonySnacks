import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { DashboardScreen } from "@/components/features/dashboard/dashboard-screen";
import { getCurrentSession } from "@/lib/session";

export const metadata: Metadata = { title: "Dashboard | Sony Snack" };

export default async function DashboardPage() {
  const session = await getCurrentSession();

  if (!session) redirect("/login");

  return <DashboardScreen name={session.name} />;
}
