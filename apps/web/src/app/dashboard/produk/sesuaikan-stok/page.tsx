import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { productsUrl } from "@/components/features/inventory/product-url";
import { StockAdjustmentWizard } from "@/components/features/inventory/stock-adjustment-wizard";
import { SonySnackBrand } from "@/components/shared/sony-snack-brand";
import { getProduct } from "@/lib/products";
import { getCurrentSession } from "@/lib/session";

export const metadata: Metadata = { title: "Penyesuaian Stok | Sony Snack" };

type SearchParams = Record<string, string | string[] | undefined>;

function first(value: SearchParams[string]) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function StockAdjustmentPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  const params = await searchParams;
  const query = {
    q: first(params.q),
    category: first(params.category),
    page: Number(first(params.page)),
    page_size: Number(first(params.page_size)),
  };
  const product = await getProduct(first(params.product) ?? "");
  if (!product?.active) redirect(productsUrl(query));
  const { id, name, sku, stock, unit } = product;
  const backHref = productsUrl({ ...query, product: id });

  return (
    <div className="min-h-dvh bg-asah-surface font-asah-sans text-asah-ink">
      <header className="flex min-h-asah-64 items-center justify-between gap-asah-12 bg-asah-ink px-asah-20 py-asah-10 text-asah-white min-[810px]:px-asah-32">
        <SonySnackBrand variant="masthead" />
        <p className="text-right text-xs font-medium wrap-break-word">{session.name}</p>
      </header>
      <main className="mx-auto grid w-full max-w-[944px] gap-asah-16 px-asah-20 pt-asah-12 pb-asah-24 min-[810px]:px-asah-24 min-[810px]:pt-asah-20 min-[810px]:pb-asah-32">
        <StockAdjustmentWizard
          key={id}
          product={{ id, name, sku, stock, unit }}
          backHref={backHref}
        />
      </main>
    </div>
  );
}
