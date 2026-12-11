import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AddProductWizard } from "@/components/features/inventory/add-product-wizard";
import { productsUrl } from "@/components/features/inventory/product-url";
import { buttonClassName } from "@/components/shared/button";
import { SonySnackBrand } from "@/components/shared/sony-snack-brand";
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
  const { options } = await getProducts({ page_size: 1 });
  const backHref = productsUrl({
    q: first(params.q),
    category: first(params.category),
    page: Number.isSafeInteger(page) && page > 1 ? page : undefined,
    page_size: Number.isSafeInteger(pageSize) && pageSize > 0 && pageSize <= 100 ? pageSize : undefined,
  });

  return (
    <div className="min-h-dvh bg-asah-surface font-asah-sans text-asah-ink">
      <header className="flex min-h-asah-64 items-center justify-between gap-asah-12 bg-asah-ink px-asah-20 py-asah-10 text-asah-white min-[810px]:px-asah-32">
        <SonySnackBrand variant="masthead" />
        <p className="text-right text-xs font-medium wrap-break-word">{session.name}</p>
      </header>
      <main className="mx-auto grid w-full max-w-[944px] gap-asah-16 px-asah-20 pt-asah-12 pb-asah-24 min-[810px]:px-asah-24 min-[810px]:pt-asah-20 min-[810px]:pb-asah-32">
        <Link href={backHref} className={buttonClassName({ variant: "ghost", size: "sm", className: "justify-self-start px-0! text-asah-action-strong!" })}>
          <ArrowLeft aria-hidden="true" size={16} /> Produk &amp; Stok
        </Link>
        <div className="grid gap-asah-5">
          <p className="text-asah-dashboard-kicker font-bold text-asah-action-strong uppercase">Workspace inventori</p>
          <h1 className="text-[28px] leading-tight font-bold tracking-tight min-[810px]:text-[34px]">Tambah Produk</h1>
          <p className="text-[13px] leading-[1.45] text-asah-text-secondary">Tambahkan produk baru ke inventori Sony Snack.</p>
        </div>
        <AddProductWizard options={options} backHref={backHref} />
      </main>
    </div>
  );
}
