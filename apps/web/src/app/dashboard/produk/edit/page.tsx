import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { EditProductForm } from "@/components/features/inventory/edit-product-form";
import { productsUrl } from "@/components/features/inventory/product-url";
import { buttonClassName } from "@/components/shared/button";
import { SonySnackBrand } from "@/components/shared/sony-snack-brand";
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
    page: Number.isSafeInteger(page) && page > 1 ? page : undefined,
    page_size: Number.isSafeInteger(pageSize) && pageSize > 0 && pageSize <= 100 ? pageSize : undefined,
  };
  const product = await getProduct(first(params.product) ?? "");
  if (!product) redirect(productsUrl(query));
  const categories = (await getProductOptions("category")).map(option => option.name);
  const detail = { ...query, product: product.id };
  const detailHref = productsUrl(detail);
  const backHref = first(params.from) === "detail" ? detailHref : productsUrl(query);

  return (
    <div className="min-h-dvh bg-asah-surface font-asah-sans text-asah-ink">
      <header className="flex min-h-[72px] items-center justify-between gap-asah-12 bg-asah-ink px-asah-20 py-asah-10 text-asah-white min-[810px]:min-h-asah-64 min-[810px]:px-asah-32">
        <SonySnackBrand variant="masthead" />
        <p className="text-right text-xs font-medium wrap-break-word">{session.name}</p>
      </header>
      <main className="mx-auto grid w-full max-w-[944px] gap-asah-16 px-asah-20 pt-asah-20 pb-asah-24 min-[810px]:px-asah-24 min-[810px]:pt-asah-24 min-[810px]:pb-asah-32">
        <Link href={backHref} className={buttonClassName({ variant: "ghost", className: "justify-self-start px-0! text-asah-action-strong!" })}>
          <ArrowLeft aria-hidden="true" size={16} /> Kembali
        </Link>
        <div className="grid gap-asah-5">
          <p className="text-asah-dashboard-kicker font-semibold tracking-[1.2px] text-asah-action-strong uppercase">Produk &amp; Stok</p>
          <h1 className="text-asah-dashboard-heading font-bold tracking-tight min-[810px]:text-asah-dashboard-heading-desktop">Edit Produk</h1>
          <p className="text-[13px] text-asah-text-secondary">{product.name} · SKU {product.sku}</p>
        </div>
        <EditProductForm key={product.id} product={product} categories={categories}
          backHref={backHref} detailHref={detailHref} savedHref={productsUrl({ ...detail, edited: true })} />
      </main>
    </div>
  );
}
