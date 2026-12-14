import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect, unstable_rethrow } from "next/navigation";

import { SalesWizard } from "@/components/features/sales/sales-wizard";
import { FeedbackState } from "@/components/shared/feedback-state";
import { CenteredLoading } from "@/components/shared/page-data";
import { SonySnackBrand } from "@/components/shared/sony-snack-brand";
import { pageDataKey } from "@/lib/page-data-key";
import { getInventoryBusinessDate } from "@/lib/products";
import { getSaleBuyers } from "@/lib/sales";
import { getCurrentSession } from "@/lib/session";

export const metadata: Metadata = { title: "Catat Penjualan | Sony Snack" };

async function SalesForm({ today, cacheKey }: { today: string; cacheKey: string }) {
  const buyers = await getSaleBuyers().catch(error => {
    unstable_rethrow(error);
    return null;
  });
  if (!buyers) return <FeedbackState state="error" title="Daftar mitra belum bisa dimuat"
    action={{ label: "Coba lagi", href: "/dashboard/catat-penjualan" }} />;
  return <SalesWizard buyers={buyers} today={today} initialDate={today} cacheKey={cacheKey} />;
}

export default async function SalesPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  const today = getInventoryBusinessDate();
  const cacheKey = await pageDataKey("/dashboard/catat-penjualan");

  return (
    <div className="min-h-dvh bg-asah-surface font-asah-sans text-asah-ink">
      <header className="bg-asah-ink text-asah-white">
        <div className="mx-auto flex min-h-asah-64 max-w-[1040px] items-center justify-between gap-asah-12 px-asah-20 min-[810px]:px-asah-32">
          <SonySnackBrand variant="masthead" />
          <p className="text-right text-xs font-medium">{session.name}</p>
        </div>
      </header>
      <main className="mx-auto grid max-w-[1040px] gap-asah-16 px-asah-20 pt-asah-16 pb-asah-32 min-[810px]:px-[72px] min-[810px]:pt-asah-24">
        <Suspense fallback={<CenteredLoading title="Memuat daftar mitra" />}>
          <SalesForm today={today} cacheKey={cacheKey} />
        </Suspense>
      </main>
    </div>
  );
}
