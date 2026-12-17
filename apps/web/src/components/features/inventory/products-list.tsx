import { Archive, PackagePlus, Plus, Receipt, Search, Settings2, X } from "lucide-react";
import Link from "next/link";

import { salesHref } from "@/components/features/navigation/navigation-link";
import { buttonClassName } from "@/components/shared/button";
import { FeedbackState } from "@/components/shared/feedback-state";
import { PageHeader } from "@/components/shared/page-header";
import type { ProductList, ProductQuery } from "@/lib/products";

import { StockProductCard, StockProductRow } from "./inventory-product";
import { ProductFilters } from "./product-filters";
import { addProductUrl, editProductUrl, productsUrl, stockReceiptUrl } from "./product-url";
import { ProductsPagination } from "./products-pagination";

const columns = ["Foto & nama", "Kategori", "Stok", "Harga beli / satuan", "Aksi"];

export function ProductsHeading() {
  return (
    <PageHeader
      title="Produk & Stok"
      breadcrumb={<p className="font-bold uppercase">Workspace inventori</p>}
      description="Kelola produk, stok, dan harga beli per satuan."
      variant="plain"
    />
  );
}

function emptyDescription(q: string, archived: boolean) {
  if (archived) return q
    ? `Tidak ada produk arsip dengan nama “${q}”. Coba kata kunci lain, ubah kategori, atau buka tab Aktif.`
    : "Tidak ada produk arsip dalam kategori ini. Coba pilih kategori lain atau buka tab Aktif.";
  return q
    ? `Tidak ada produk dengan nama “${q}”. Coba kata kunci lain atau ubah kategori.`
    : "Tidak ada produk dalam kategori ini. Coba pilih kategori lain.";
}

export function ProductsList({ result, query }: { result: ProductList; query: ProductQuery }) {
  const { data, options, total, page_size } = result;
  const { q = "", category = "", status = "active" } = query;
  const archived = status === "archived";
  const activeQuery = { ...query, status: undefined };
  const detailUrl = (id: string) => productsUrl({ ...query, product: id });
  const count = new Intl.NumberFormat("id-ID").format(total);

  return (
    <>
      <ProductsHeading />
      <div className="grid grid-cols-2 gap-asah-8 min-[810px]:flex min-[810px]:flex-wrap">
        <Link href={addProductUrl(activeQuery)} className={buttonClassName({ className: "col-span-2" })}>
          <Plus aria-hidden="true" size={16} /> Tambah produk
        </Link>
        <Link href={stockReceiptUrl(activeQuery)} className={buttonClassName({ variant: "secondary", className: "border-asah-line!" })}>
          <PackagePlus aria-hidden="true" size={18} /> Barang masuk
        </Link>
        <Link href={salesHref} className={buttonClassName({ variant: "secondary", className: "border-asah-line!" })}>
          <Receipt aria-hidden="true" size={18} /> Catat penjualan
        </Link>
        <Link href={productsUrl({ ...query, manage: true })} className={buttonClassName({ variant: "secondary", className: "col-span-2 border-asah-line!" })}>
          <Settings2 aria-hidden="true" size={16} /> Kelola pilihan produk
        </Link>
      </div>
      <section aria-labelledby="products-heading" className="grid min-w-0 gap-asah-12 rounded-2xl border border-asah-line bg-asah-white p-asah-14 min-[810px]:p-asah-16">
        <div className="flex items-baseline justify-between gap-asah-8">
          <h2 id="products-heading" className="text-xl font-bold tracking-tight">Daftar produk</h2>
          <p role="status" className="text-xs text-asah-text-secondary">{count} {q || category ? "hasil" : "produk"}</p>
        </div>
        <ProductFilters q={q} category={category} status={status} categories={options.categories} pageSize={page_size} />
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
                {data.map(product => <StockProductRow key={product.id} product={product} detailHref={detailUrl(product.id)} editHref={editProductUrl(product.id, query)} />)}
              </tbody>
            </table>
            <ul className="grid min-w-0 gap-asah-8 min-[810px]:hidden">
              {data.map(product => (
                <li key={product.id}><StockProductCard product={product} detailHref={detailUrl(product.id)} editHref={editProductUrl(product.id, query)} /></li>
              ))}
            </ul>
          </>
        ) : archived && !q && !category ? (
          <FeedbackState
            state="empty"
            variant="embedded"
            icon={Archive}
            title="Belum ada produk arsip"
            description="Produk yang tidak lagi dijual bisa diarsipkan dari Detail Produk."
          />
        ) : (
          <FeedbackState
            state="empty"
            variant="embedded"
            icon={Search}
            title={archived ? "Produk arsip tidak ditemukan" : "Produk tidak ditemukan"}
            description={emptyDescription(q, archived)}
            action={q || category ? {
              label: q ? "Hapus pencarian" : "Hapus filter",
              href: productsUrl({ category: q ? category : undefined, status, page_size }),
              icon: X,
              appearance: "outlined",
            } : undefined}
          />
        )}
        {total > page_size && (
          <ProductsPagination
            key={productsUrl(query)}
            page={result.page}
            lastPage={Math.ceil(total / page_size)}
            query={query}
          />
        )}
      </section>
    </>
  );
}
