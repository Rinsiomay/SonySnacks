import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { EditProductForm } from "@/components/features/inventory/edit-product-form";
import { InventoryWizardShell } from "@/components/features/inventory/inventory-wizard-shell";
import { productsUrl } from "@/components/features/inventory/product-url";
import { buttonClassName } from "@/components/shared/button";
import { PageData } from "@/components/shared/page-data";
import { PageDataSnapshot } from "@/components/shared/page-data-cache";
import { pageDataKey } from "@/lib/page-data-key";
import { getProduct, getProductOptions, type ProductQuery } from "@/lib/products";
import { getCurrentSession } from "@/lib/session";

export const metadata: Metadata = { title: "Edit Produk | Sony Snack" };

type SearchParams = Record<string, string | string[] | undefined>;

function first(value: SearchParams[string]) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function EditProductPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const session = await getCurrentSession();
  if (!session) redirect("/login");

  const params = await searchParams;
  const page = Number(first(params.page));
  const pageSize = Number(first(params.page_size));
  const query: ProductQuery = {
    q: first(params.q)?.trim(),
    category: first(params.category)?.trim(),
    status: first(params.status) === "archived" ? "archived" : undefined,
    page: Number.isSafeInteger(page) && page > 1 ? page : undefined,
    page_size: Number.isSafeInteger(pageSize) && pageSize > 0 && pageSize <= 100 ? pageSize : undefined,
  };
  const productId = first(params.product) ?? "";
  if (!productId) redirect(productsUrl(query));
  const fromDetail = first(params.from) === "detail";
  const cacheKey = await pageDataKey("/dashboard/produk/edit", { query, productId, fromDetail });
  const backHref = productsUrl({ ...query, product: fromDetail ? productId : undefined });
  return (
    <InventoryWizardShell name={session.name} editing>
      <PageData cacheKey={cacheKey} heading={<EditProductHeading backHref={backHref} />} loading="Memuat data produk" readOnlyWhileRefreshing>
        <EditProductData cacheKey={cacheKey} query={query} productId={productId} fromDetail={fromDetail} />
      </PageData>
    </InventoryWizardShell>
  );
}

async function EditProductData({ cacheKey, query, productId, fromDetail }: {
  cacheKey: string; query: ProductQuery; productId: string; fromDetail: boolean;
}) {
  const product = await getProduct(productId);
  if (!product) redirect(productsUrl(query));
  const categories = (await getProductOptions("category")).map(option => option.name);
  const detail = { ...query, product: product.id };
  const detailHref = productsUrl(detail);
  const backHref = fromDetail ? detailHref : productsUrl(query);

  return (
    <PageDataSnapshot cacheKey={cacheKey}>
      <EditProductHeading backHref={backHref} description={`${product.name} · SKU ${product.sku}`} />
      <EditProductForm key={product.id} product={product} categories={categories}
        backHref={backHref} detailHref={detailHref} savedHref={productsUrl({ ...detail, edited: true })} />
    </PageDataSnapshot>
  );
}

function EditProductHeading({ backHref, description }: { backHref: string; description?: string }) {
  return (
    <>
      <Link href={backHref} className={buttonClassName({ variant: "ghost", className: "justify-self-start px-0! text-asah-action-strong!" })}>
        <ArrowLeft aria-hidden="true" size={16} /> Kembali
      </Link>
      <div className="grid gap-asah-5">
        <p className="text-asah-dashboard-kicker font-semibold tracking-[1.2px] text-asah-action-strong uppercase">Produk &amp; Stok</p>
        <h1 className="text-asah-dashboard-heading font-bold tracking-tight min-[810px]:text-asah-dashboard-heading-desktop">Edit Produk</h1>
        {description && <p className="text-[13px] text-asah-text-secondary">{description}</p>}
      </div>
    </>
  );
}
