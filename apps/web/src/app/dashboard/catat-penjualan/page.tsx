import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect, unstable_rethrow } from "next/navigation";

import { listSaleUrl, productSaleUrl, saleSource } from "@/components/features/inventory/product-url";
import { salesHref } from "@/components/features/navigation/navigation-link";
import { SalesWizard } from "@/components/features/sales/sales-wizard";
import { FeedbackState } from "@/components/shared/feedback-state";
import { CenteredLoading } from "@/components/shared/page-data";
import { SonySnackMark } from "@/components/shared/sony-snack-mark";
import { pageDataKey } from "@/lib/page-data-key";
import { getInventoryBusinessDate, getProduct, type ProductQuery } from "@/lib/products";
import { getSaleBuyers } from "@/lib/sales";
import { getCurrentSession } from "@/lib/session";

export const metadata: Metadata = { title: "Catat Penjualan | Sony Snack" };

type SearchParams = Record<string, string | string[] | undefined>;

function first(value: SearchParams[string]) {
  return Array.isArray(value) ? value[0] : value;
}

async function SalesForm({ today, cacheKey, query, productId, fromList }: {
  today: string; cacheKey: string; query: ProductQuery; productId?: string; fromList: boolean;
}) {
  const data = await Promise.all([getSaleBuyers(), productId ? getProduct(productId) : null]).catch(error => {
    unstable_rethrow(error);
    return null;
  });
  if (!data) return <FeedbackState state="error" title="Data penjualan belum bisa dimuat"
    action={{ label: "Coba lagi", href: productId ? productSaleUrl(productId, query) : fromList ? listSaleUrl(query) : salesHref }} />;
  const [buyers, product] = data;
  const initialProduct = product?.active ? product : undefined;
  return <SalesWizard buyers={buyers} today={today} initialDate={today} cacheKey={cacheKey}
    initialProductId={initialProduct?.id} source={saleSource(query, { product: initialProduct, fromList })} />;
}

export default async function SalesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  const params = await searchParams;
  const query: ProductQuery = {
    q: first(params.q)?.trim(),
    category: first(params.category)?.trim(),
    status: first(params.status) === "archived" ? "archived" : undefined,
    page: Number(first(params.page)),
    page_size: Number(first(params.page_size)),
  };
  const productId = first(params.product);
  const today = getInventoryBusinessDate();
  const cacheKey = await pageDataKey(salesHref);

  return (
    <div className="min-h-dvh bg-asah-surface font-asah-sans text-asah-ink">
      <header className="bg-asah-ink text-asah-white">
        <div className="mx-auto flex min-h-asah-64 max-w-[1040px] items-center justify-between gap-asah-12 px-asah-20 min-[810px]:px-asah-32">
          <SonySnackMark size={36} />
          <p className="text-right text-xs font-medium">{session.name}</p>
        </div>
      </header>
      <main className="mx-auto grid max-w-[1040px] gap-asah-16 px-asah-20 pt-asah-16 pb-asah-32 min-[810px]:px-[72px] min-[810px]:pt-asah-24">
        <Suspense fallback={<CenteredLoading title="Memuat data penjualan" />}>
          <SalesForm today={today} cacheKey={cacheKey} query={query} productId={productId} fromList={first(params.from) === "list"} />
        </Suspense>
      </main>
    </div>
  );
}
