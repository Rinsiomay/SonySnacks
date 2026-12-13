import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { SalesWizard } from "@/components/features/sales/sales-wizard";
import { SonySnackBrand } from "@/components/shared/sony-snack-brand";
import { pageDataKey } from "@/lib/page-data-key";
import { getInventoryBusinessDate } from "@/lib/products";
import { getSaleBuyers } from "@/lib/sales";
import { isSaleQa, saleQaDate } from "@/lib/sales-qa";
import { getCurrentSession } from "@/lib/session";

export const metadata: Metadata = { title: "Catat Penjualan | Sony Snack" };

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
        <SalesWizard buyers={getSaleBuyers()} today={today} initialDate={isSaleQa ? saleQaDate : today} cacheKey={cacheKey} />
      </main>
    </div>
  );
}
