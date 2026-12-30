import { Archive, PackagePlus, Plus, Receipt, Search, Settings2, X } from "lucide-react";
import Link from "next/link";

import { buttonClassName } from "@/components/shared/button";
import { FeedbackState } from "@/components/shared/feedback-state";
import { PageHeader } from "@/components/shared/page-header";
import type { ProductList, ProductQuery } from "@/lib/products";
import { formatRupiah, type StockSummary } from "@/lib/stock-value";

import { StockProductCard, StockProductRow } from "./inventory-product";
import { ProductFilters } from "./product-filters";
import { addProductUrl, listSaleUrl, productsUrl, stockReceiptUrl } from "./product-url";
import { ProductsPagination } from "./products-pagination";

const columns = ["Foto & nama", "Stok", "Harga beli / satuan", "Nilai stok", ""];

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
    ? `Tidak ada produk arsip dengan nama “${q}”. Coba kata kunci lain atau buka tab Aktif.`
    : "Tidak ada produk arsip. Produk yang diarsipkan akan tampil di sini.";
  return q
    ? `Tidak ada produk dengan nama “${q}”. Coba kata kunci lain.`
    : "Belum ada produk aktif. Tambah produk pertama untuk mulai mengelola stok.";
}

function StockSummaryCards({ summary }: { summary: StockSummary }) {
  const numberFormat = new Intl.NumberFormat("id-ID");
  return (
    <div className="grid gap-asah-12 min-[810px]:grid-cols-2">
      <div className="rounded-xl bg-asah-cream p-asah-14">
        <p className="text-xs text-asah-text-secondary">Total nilai stok (seluruh produk aktif)</p>
        <p className="mt-asah-4 text-2xl font-bold tracking-tight">{formatRupiah(summary.totalValue)}</p>
        <p className="mt-asah-4 text-xs leading-[1.45] text-asah-text-secondary">
          Nilai stok adalah modal yang tertanam di stok tersisa, bukan pemasukan.
        </p>
      </div>
      <div className="rounded-xl bg-asah-cream p-asah-14">
        <p className="text-xs text-asah-text-secondary">Stok tersedia (seluruh produk aktif)</p>
        {summary.stockByUnit.length > 0 ? (
          <ul className="mt-asah-8 flex flex-wrap gap-asah-6" aria-label="Stok tersedia per satuan">
            {summary.stockByUnit.map(({ unit, stock }) => (
              <li key={unit} className="rounded-full border border-asah-line bg-asah-white px-asah-10 py-asah-4 text-[13px] font-semibold">
                {numberFormat.format(stock)} {unit}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-asah-4 text-2xl font-bold tracking-tight">0</p>
        )}
        <p className="mt-asah-8 text-xs leading-[1.45] text-asah-text-secondary">
          Dirinci per satuan, tidak dijumlah lintas satuan.
        </p>
      </div>
    </div>
  );
}

export function ProductsList({ result, query, summary }: { result: ProductList; query: ProductQuery; summary: StockSummary }) {
  const { data, total, page_size } = result;
  const { q = "", status = "active" } = query;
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
        <Link href={listSaleUrl(query)} className={buttonClassName({ variant: "secondary", className: "border-asah-line!" })}>
          <Receipt aria-hidden="true" size={18} /> Catat penjualan
        </Link>
        <Link href={productsUrl({ ...query, manage: true })} className={buttonClassName({ variant: "secondary", className: "col-span-2 border-asah-line!" })}>
          <Settings2 aria-hidden="true" size={16} /> Kelola pilihan produk
        </Link>
      </div>
      <section aria-labelledby="products-heading" className="grid min-w-0 gap-asah-12 rounded-2xl border border-asah-line bg-asah-white p-asah-14 min-[810px]:p-asah-16">
        <div className="flex items-baseline justify-between gap-asah-8">
          <h2 id="products-heading" className="text-xl font-bold tracking-tight">Daftar produk</h2>
          <p role="status" className="text-xs text-asah-text-secondary">{count} {q ? "hasil" : "produk"}</p>
        </div>
        <StockSummaryCards summary={summary} />
        <ProductFilters q={q} status={status} pageSize={page_size} />
        {data.length > 0 ? (
          <>
            <table aria-labelledby="products-heading" className="hidden w-full border-separate border-spacing-0 text-left min-[810px]:table min-[1050px]:table-fixed">
              <colgroup>
                <col />
                <col className="min-[1050px]:w-[120px]" />
                <col className="min-[1050px]:w-[170px]" />
                <col className="min-[1050px]:w-[150px]" />
                <col className="min-[1050px]:w-[44px]" />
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
        ) : archived && !q ? (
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
            action={q ? {
              label: "Hapus pencarian",
              href: productsUrl({ status, page_size }),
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
