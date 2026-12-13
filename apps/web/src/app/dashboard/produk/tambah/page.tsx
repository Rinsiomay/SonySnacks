import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { AddProductWizard } from "@/components/features/inventory/add-product-wizard";
import { InventoryWizardShell } from "@/components/features/inventory/inventory-wizard-shell";
import { productsUrl } from "@/components/features/inventory/product-url";
import { buttonClassName } from "@/components/shared/button";
import { PageData } from "@/components/shared/page-data";
import { PageDataSnapshot } from "@/components/shared/page-data-cache";
import { pageDataKey } from "@/lib/page-data-key";
import { getProducts } from "@/lib/products";
import { getCurrentSession } from "@/lib/session";

export const metadata: Metadata = { title: "Tambah Produk | Sony Snack" };

type SearchParams = Record<string, string | string[] | undefined>;

function first(value: SearchParams[string]) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function AddProductPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const session = await getCurrentSession();
  if (!session) redirect("/login");

  const params = await searchParams;
  const page = Number(first(params.page));
  const pageSize = Number(first(params.page_size));
  const backHref = productsUrl({
    q: first(params.q),
    category: first(params.category),
    page: Number.isSafeInteger(page) && page > 1 ? page : undefined,
    page_size: Number.isSafeInteger(pageSize) && pageSize > 0 && pageSize <= 100 ? pageSize : undefined,
  });

  const cacheKey = await pageDataKey("/dashboard/produk/tambah", backHref);
  const heading = (
    <>
      <Link href={backHref} className={buttonClassName({ variant: "ghost", size: "sm", className: "justify-self-start px-0! text-asah-action-strong!" })}>
        <ArrowLeft aria-hidden="true" size={16} /> Produk &amp; Stok
      </Link>
      <div className="grid gap-asah-5">
        <p className="text-asah-dashboard-kicker font-bold text-asah-action-strong uppercase">Workspace inventori</p>
        <h1 className="text-[28px] leading-tight font-bold tracking-tight min-[810px]:text-[34px]">Tambah Produk</h1>
        <p className="text-[13px] leading-[1.45] text-asah-text-secondary">Tambahkan produk baru ke inventori Sony Snack.</p>
      </div>
    </>
  );
  return (
    <InventoryWizardShell name={session.name}>
      <PageData cacheKey={cacheKey} heading={heading} loading="Memuat pilihan produk" readOnlyWhileRefreshing>
        <AddProductData cacheKey={cacheKey} backHref={backHref} heading={heading} />
      </PageData>
    </InventoryWizardShell>
  );
}

async function AddProductData({ cacheKey, backHref, heading }: {
  cacheKey: string;
  backHref: string;
  heading: ReactNode;
}) {
  const { options } = await getProducts({ page_size: 1 });
  return (
    <PageDataSnapshot cacheKey={cacheKey}>
      {heading}
      <AddProductWizard options={options} backHref={backHref} />
    </PageDataSnapshot>
  );
}
