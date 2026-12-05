import { PackagePlus, Plus, Receipt, Search, X } from "lucide-react";
import Link from "next/link";

import { Button, buttonClassName } from "@/components/shared/button";
import { FeedbackState } from "@/components/shared/feedback-state";
import { PageHeader } from "@/components/shared/page-header";
import type { ProductList, ProductQuery } from "@/lib/products";

import { StockProductCard, StockProductRow } from "./inventory-product";
import { ProductFilters } from "./product-filters";
import { productsUrl } from "./product-url";

const columns = ["Foto & nama", "Kategori", "Stok", "Harga beli / satuan", "Aksi"];
const pageLinkClass = buttonClassName({ variant: "secondary", size: "sm", className: "border-asah-line!" });
const disabledPageClass = "border-asah-line! bg-asah-surface! text-asah-text-secondary! disabled:opacity-100!";

function ProductsPagination({ result, query }: { result: ProductList; query: ProductQuery }) {
  const { page, page_size, total } = result;
  if (total <= page_size) return null;

  const lastPage = Math.ceil(total / page_size);
  const pageUrl = (destination: number) => productsUrl({ ...query, page: destination, page_size });

  return (
    <nav aria-label="Paginasi produk" className="flex flex-wrap items-center justify-between gap-asah-8 min-[810px]:justify-end">
      {page > 1 ? (
        <Link href={pageUrl(page - 1)} className={pageLinkClass}>Sebelumnya</Link>
      ) : (
        <Button disabled variant="secondary" size="sm" className={disabledPageClass}>Sebelumnya</Button>
      )}
      <p className="text-[13px] font-semibold text-asah-text-secondary">
        <span className="sr-only">Halaman {page} dari {lastPage}</span>
        <span aria-hidden="true">{page} / {lastPage}</span>
      </p>
      {page < lastPage ? (
        <Link href={pageUrl(page + 1)} className={pageLinkClass}>Berikutnya</Link>
      ) : (
        <Button disabled variant="secondary" size="sm" className={disabledPageClass}>Berikutnya</Button>
      )}
    </nav>
  );
}

export function ProductsList({ result, query }: { result: ProductList; query: ProductQuery }) {
  const { data, options, total, page_size } = result;
  const { q = "", category = "" } = query;
  const detailUrl = (id: string) => productsUrl({ ...query, product: id });
  const count = new Intl.NumberFormat("id-ID").format(total);

  return (
    <>
      <PageHeader
        title="Produk & Stok"
        breadcrumb={<p className="font-bold uppercase">Workspace inventori</p>}
        description="Kelola produk, stok, dan harga beli per satuan."
        variant="plain"
      />
      <div className="grid grid-cols-2 gap-asah-8 min-[810px]:flex min-[810px]:flex-wrap">
        <Button disabled className="col-span-2 disabled:opacity-100!">
          <Plus aria-hidden="true" size={16} /> Tambah produk
        </Button>
        <Button disabled variant="secondary" className="border-asah-line! disabled:opacity-100!">
          <PackagePlus aria-hidden="true" size={18} /> Barang masuk
        </Button>
        <Button disabled variant="secondary" className="border-asah-line! disabled:opacity-100!">
          <Receipt aria-hidden="true" size={18} /> Catat penjualan
        </Button>
      </div>
      <section aria-labelledby="products-heading" className="grid min-w-0 gap-asah-12 rounded-2xl border border-asah-line bg-asah-white p-asah-14 min-[810px]:p-asah-16">
        <div className="flex items-baseline justify-between gap-asah-8">
          <h2 id="products-heading" className="text-xl font-bold tracking-tight">Daftar produk</h2>
          <p role="status" className="text-xs text-asah-text-secondary">{count} {q || category ? "hasil" : "produk"}</p>
        </div>
        <ProductFilters q={q} category={category} categories={options.categories} pageSize={page_size} />
        {data.length > 0 ? (
          <>
            <table aria-labelledby="products-heading" className="hidden w-full border-separate border-spacing-0 text-left min-[810px]:table min-[1050px]:table-fixed">
              <colgroup>
                <col />
                <col className="min-[1050px]:w-[108px]" />
                <col className="min-[1050px]:w-[98px]" />
                <col className="min-[1050px]:w-[146px]" />
                <col className="min-[1050px]:w-[234px]" />
              </colgroup>
              <thead className="bg-asah-cream text-xs">
                <tr>
                  {columns.map(column => (
                    <th key={column} scope="col" className="h-asah-44 px-asah-10 font-semibold first:rounded-l-lg last:rounded-r-lg">{column}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.map(product => <StockProductRow key={product.id} product={product} detailHref={detailUrl(product.id)} />)}
              </tbody>
            </table>
            <ul className="grid min-w-0 gap-asah-8 min-[810px]:hidden">
              {data.map(product => (
                <li key={product.id}><StockProductCard product={product} detailHref={detailUrl(product.id)} /></li>
              ))}
            </ul>
          </>
        ) : (
          <FeedbackState
            state="empty"
            variant="embedded"
            icon={Search}
            title="Produk tidak ditemukan"
            description={q
              ? `Tidak ada produk dengan nama “${q}”. Coba kata kunci lain atau ubah kategori.`
              : "Tidak ada produk dalam kategori ini. Coba pilih kategori lain."}
            action={q || category ? {
              label: q ? "Hapus pencarian" : "Hapus filter",
              href: productsUrl({ category: q ? category : undefined, page_size }),
              icon: X,
              appearance: "outlined",
            } : undefined}
          />
        )}
        <ProductsPagination result={result} query={query} />
      </section>
    </>
  );
}
