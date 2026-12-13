import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { InventoryWizardShell } from "@/components/features/inventory/inventory-wizard-shell";
import { productsUrl } from "@/components/features/inventory/product-url";
import { StockAdjustmentWizard } from "@/components/features/inventory/stock-adjustment-wizard";
import { PageData } from "@/components/shared/page-data";
import { PageDataSnapshot } from "@/components/shared/page-data-cache";
import { PageBackLink, PageHeader } from "@/components/shared/page-header";
import { pageDataKey } from "@/lib/page-data-key";
import { getProduct, type ProductQuery } from "@/lib/products";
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
  const productId = first(params.product) ?? "";
  if (!productId) redirect(productsUrl(query));
  const cacheKey = await pageDataKey("/dashboard/produk/sesuaikan-stok", { query, productId });
  const heading = (
    <div className="grid gap-asah-5">
      <PageBackLink href={productsUrl({ ...query, product: productId })} label="Detail Produk" />
      <PageHeader variant="plain" title="Penyesuaian Stok" />
    </div>
  );
  return (
    <InventoryWizardShell name={session.name}>
      <PageData cacheKey={cacheKey} heading={heading} loading="Memuat data produk" readOnlyWhileRefreshing>
        <StockAdjustmentData cacheKey={cacheKey} query={query} productId={productId} />
      </PageData>
    </InventoryWizardShell>
  );
}

async function StockAdjustmentData({ cacheKey, query, productId }: { cacheKey: string; query: ProductQuery; productId: string }) {
  const product = await getProduct(productId);
  if (!product?.active) redirect(productsUrl(query));
  const { id, name, sku, stock, unit } = product;
  const backHref = productsUrl({ ...query, product: id });

  return (
    <PageDataSnapshot cacheKey={cacheKey}>
      <StockAdjustmentWizard key={id} product={{ id, name, sku, stock, unit }} backHref={backHref} />
    </PageDataSnapshot>
  );
}
