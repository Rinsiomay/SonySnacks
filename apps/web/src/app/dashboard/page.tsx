import type { Metadata } from "next";
import { redirect, unstable_rethrow } from "next/navigation";

import { DashboardScreen } from "@/components/features/dashboard/dashboard-screen";
import { AdminShell } from "@/components/features/navigation/admin-shell";
import { FeedbackState } from "@/components/shared/feedback-state";
import { getDashboardAnalytics } from "@/lib/analytics";
import { getDashboardOverview } from "@/lib/dashboard";
import { getCurrentSession } from "@/lib/session";

export const metadata: Metadata = { title: "Dashboard | Sony Snack" };

export default async function DashboardPage() {
  const session = await getCurrentSession();

  if (!session) redirect("/login");

  const overview = await getDashboardOverview();
  const analytics = await getDashboardAnalytics({ defaultPeriod: overview.period }).catch(error => {
    unstable_rethrow(error);
    return null;
  });
  if (!analytics) {
    return (
      <AdminShell name={session.name} currentHref="/dashboard">
        <FeedbackState state="error" title="Data analitik belum bisa dimuat" action={{ label: "Coba lagi", href: "/dashboard" }} />
      </AdminShell>
    );
  }
  return <DashboardScreen name={session.name} overview={overview} analytics={analytics} />;
}
