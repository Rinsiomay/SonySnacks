import type { Metadata } from "next";
import { redirect, unstable_rethrow } from "next/navigation";

import { ProductDetail } from "@/components/features/inventory/product-detail";
import { ProductOptionsPanel } from "@/components/features/inventory/product-options-panel";
import { ProductsHeading, ProductsList } from "@/components/features/inventory/products-list";
import { adjustStockUrl, editProductUrl, productSaleUrl, productsUrl, stockReceiptUrl } from "@/components/features/inventory/product-url";
import { AdminShell } from "@/components/features/navigation/admin-shell";
import { inventoryHref } from "@/components/features/navigation/navigation-link";
import { FeedbackState } from "@/components/shared/feedback-state";
import { PageData } from "@/components/shared/page-data";
import { PageDataSnapshot } from "@/components/shared/page-data-cache";
import { PageBackLink, PageHeader } from "@/components/shared/page-header";
import { pageDataKey } from "@/lib/page-data-key";
import { getActiveProducts, getAllProductStockMovements, getProduct, getProductOptions, getProducts, type ProductQuery } from "@/lib/products";
import { summarizeStock } from "@/lib/stock-value";
import { getCurrentSession } from "@/lib/session";
import { getAllProductTransactions } from "@/lib/transactions";

export const metadata: Metadata = { title: "Produk & Stok | Sony Snack" };

type SearchParams = Record<string, string | string[] | undefined>;

function first(value: SearchParams[string]) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function InventoryPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const session = await getCurrentSession();
  if (!session) redirect("/login");

  const params = await searchParams;
  const query: ProductQuery = {
    q: first(params.q)?.trim(),
    // Parameter category tautan lama diabaikan: daftar tidak lagi menyaring kategori (FR-03).
    status: first(params.status) === "archived" ? "archived" : undefined,
    page: Number(first(params.page)),
    page_size: Number(first(params.page_size)),
  };
  const productId = first(params.product);
  const manage = !productId && first(params.kelola) === "pilihan";
  const edited = Boolean(productId) && first(params.edited) === "1";
  const cacheKey = await pageDataKey(productsUrl({ ...query, product: productId, manage, edited }));
  const backHref = productsUrl(query);
  const heading = productId || manage
    ? (
      <div className="grid gap-asah-5">
        <PageBackLink href={backHref} label="Produk & Stok" />
        <PageHeader variant="plain" title={productId ? "Detail Produk" : "Kelola pilihan produk"} />
      </div>
    )
    : <ProductsHeading />;
  const loading = productId ? "Memuat detail produk" : manage ? "Memuat pilihan produk" : "Memuat data produk";

  return (
    <AdminShell name={session.name} currentHref={inventoryHref} mainClassName={productId ? "gap-asah-16 py-asah-20" : "gap-asah-16 py-asah-24"}>
      <PageData cacheKey={cacheKey} heading={heading} loading={loading} readOnlyWhileRefreshing={manage || Boolean(productId)}>
        <InventoryData cacheKey={cacheKey} query={query} productId={productId} manage={manage} edited={edited} />
      </PageData>
    </AdminShell>
  );
}

async function InventoryData({ cacheKey, query, productId, manage, edited }: {
  cacheKey: string;
  query: ProductQuery;
  productId?: string;
  manage: boolean;
  edited: boolean;
}) {
  const [result, activeProducts] = await Promise.all([
    getProducts(query),
    productId || manage ? Promise.resolve(null) : getActiveProducts(),
  ]);
  const lastPage = Math.max(1, Math.ceil(result.total / result.page_size));
  const listQuery = { ...query, page: Math.min(result.page, lastPage), page_size: result.page_size };

  if (productId) {
    const product = await getProduct(productId);
    if (!product) redirect(productsUrl(listQuery));
    const history = await Promise.all([
      getAllProductTransactions(product.id),
      getAllProductStockMovements(product.id),
    ]).catch(error => {
      unstable_rethrow(error);
      return null;
    });
    if (!history) return <FeedbackState state="error" title="Riwayat produk belum bisa dimuat"
      action={{ label: "Coba lagi", href: productsUrl({ ...listQuery, product: product.id }) }} />;
    const [transactions, movements] = history;
    const latestMovements = new Map(movements.toReversed().map(move => [move.transaction_id, move]));

    return (
      <PageDataSnapshot cacheKey={cacheKey}>
        <ProductDetail
          product={product}
          transactions={transactions}
          stockChanges={Object.fromEntries(transactions.flatMap(row => {
            const move = row.type === "penjualan" ? null : latestMovements.get(row.id);
            return move ? [[row.id, { before: move.stock_before, after: move.stock_after, corrected: move.correction_id !== null }] as const] : [];
          }))}
          backHref={productsUrl(listQuery)}
          archivedListHref={productsUrl({ status: "archived", page_size: listQuery.page_size })}
          activeHref={productsUrl({ ...listQuery, status: undefined, page: undefined, product: product.id })}
          editHref={editProductUrl(product.id, listQuery, true)}
          edited={edited}
          adjustHref={adjustStockUrl(product.id, listQuery)}
          receiptHref={stockReceiptUrl({ ...listQuery, product: product.id })}
          saleHref={productSaleUrl(product.id, listQuery)}
        />
      </PageDataSnapshot>
    );
  }

  if (manage) {
    const [categories, units] = await Promise.all([getProductOptions("category"), getProductOptions("unit")]);
    return (
      <PageDataSnapshot cacheKey={cacheKey}>
        <ProductOptionsPanel
          categories={categories}
          units={units}
          backHref={productsUrl(listQuery)}
        />
      </PageDataSnapshot>
    );
  }

  if (listQuery.page !== result.page) redirect(productsUrl(listQuery));

  return (
    <PageDataSnapshot cacheKey={cacheKey}>
      <ProductsList result={result} query={listQuery} summary={summarizeStock(activeProducts ?? [])} />
    </PageDataSnapshot>
  );
}
