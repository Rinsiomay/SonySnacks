import type { Metadata } from "next";
import { redirect, unstable_rethrow } from "next/navigation";

import { DashboardHeading, DashboardScreen } from "@/components/features/dashboard/dashboard-screen";
import { AdminShell } from "@/components/features/navigation/admin-shell";
import { FeedbackState } from "@/components/shared/feedback-state";
import { PageData } from "@/components/shared/page-data";
import { PageDataSnapshot } from "@/components/shared/page-data-cache";
import { getDashboardAnalytics } from "@/lib/analytics";
import { getDashboardOverview } from "@/lib/dashboard";
import { pageDataKey } from "@/lib/page-data-key";
import { getCurrentSession } from "@/lib/session";

export const metadata: Metadata = { title: "Dashboard | Sony Snack" };

export default async function DashboardPage() {
  const session = await getCurrentSession();

  if (!session) redirect("/login");

  const cacheKey = await pageDataKey("/dashboard");
  return (
    <AdminShell name={session.name} currentHref="/dashboard">
      <PageData cacheKey={cacheKey} heading={<DashboardHeading />} loading="Memuat data dashboard">
        <DashboardData cacheKey={cacheKey} />
      </PageData>
    </AdminShell>
  );
}

async function DashboardData({ cacheKey }: { cacheKey: string }) {
  const overview = await getDashboardOverview();
  const analytics = await getDashboardAnalytics({ defaultPeriod: overview.period }).catch(error => {
    unstable_rethrow(error);
    return null;
  });
  if (!analytics) {
    return (
      <>
        <DashboardHeading />
        <FeedbackState state="error" title="Data analitik belum bisa dimuat" action={{ label: "Coba lagi", href: "/dashboard" }} />
      </>
    );
  }
  return <PageDataSnapshot cacheKey={cacheKey}><DashboardScreen overview={overview} analytics={analytics} /></PageDataSnapshot>;
}
