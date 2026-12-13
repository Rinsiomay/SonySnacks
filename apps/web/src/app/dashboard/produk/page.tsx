import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { ProductDetail } from "@/components/features/inventory/product-detail";
import { ProductOptionsPanel } from "@/components/features/inventory/product-options-panel";
import { ProductsHeading, ProductsList } from "@/components/features/inventory/products-list";
import { adjustStockUrl, editProductUrl, productsUrl, stockReceiptUrl } from "@/components/features/inventory/product-url";
import { AdminShell } from "@/components/features/navigation/admin-shell";
import { inventoryHref } from "@/components/features/navigation/navigation-link";
import { PageData } from "@/components/shared/page-data";
import { PageDataSnapshot } from "@/components/shared/page-data-cache";
import { PageBackLink, PageHeader } from "@/components/shared/page-header";
import { pageDataKey } from "@/lib/page-data-key";
import { getProduct, getProductOptions, getProducts, type ProductQuery } from "@/lib/products";
import { getCurrentSession } from "@/lib/session";
import { getTransaction, getTransactions } from "@/lib/transactions";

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
    category: first(params.category)?.trim(),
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
      <PageData cacheKey={cacheKey} heading={heading} loading={loading} readOnlyWhileRefreshing={manage}>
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
  const result = await getProducts(query);
  const lastPage = Math.max(1, Math.ceil(result.total / result.page_size));
  const listQuery = { ...query, page: Math.min(result.page, lastPage), page_size: result.page_size };

  if (productId) {
    const product = await getProduct(productId);
    if (!product) redirect(productsUrl(listQuery));
    // GET /transactions belum tersedia. Riwayat Detail Produk masih memakai fixture.
    const historyQuery = { product_id: product.id };
    const history = getTransactions(historyQuery);
    const transactions = [...history.data];
    const historyPages = Math.ceil(history.total / history.page_size);
    for (let page = 2; page <= historyPages; page += 1) {
      transactions.push(...getTransactions({ ...historyQuery, page, page_size: history.page_size }).data);
    }

    return (
      <PageDataSnapshot cacheKey={cacheKey}>
        <ProductDetail
          product={product}
          transactions={transactions}
          stockChanges={Object.fromEntries(transactions.flatMap(row => {
            const detail = row.type === "penjualan" ? null : getTransaction(row.id);
            const change = detail?.items.find(item => item.product_id === product.id)?.stock_change;
            return change && detail ? [[row.id, { ...change, corrected: detail.revision > 1 }] as const] : [];
          }))}
          backHref={productsUrl(listQuery)}
          editHref={editProductUrl(product.id, listQuery, true)}
          edited={edited}
          adjustHref={adjustStockUrl(product.id, listQuery)}
          receiptHref={stockReceiptUrl({ ...listQuery, product: product.id })}
        />
      </PageDataSnapshot>
    );
  }

  if (manage) {
    const category = listQuery.category && result.options.categories.includes(listQuery.category) ? listQuery.category : undefined;
    const [categories, units] = await Promise.all([getProductOptions("category"), getProductOptions("unit")]);
    return (
      <PageDataSnapshot cacheKey={cacheKey}>
        <ProductOptionsPanel
          categories={categories}
          units={units}
          backHref={productsUrl({ ...listQuery, category })}
        />
      </PageDataSnapshot>
    );
  }

  if (listQuery.page !== result.page) redirect(productsUrl(listQuery));

  return (
    <PageDataSnapshot cacheKey={cacheKey}>
      <ProductsList result={result} query={listQuery} />
    </PageDataSnapshot>
  );
}
