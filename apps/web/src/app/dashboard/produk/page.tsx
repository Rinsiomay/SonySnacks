import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { ProductDetail } from "@/components/features/inventory/product-detail";
import { ProductOptionsPanel } from "@/components/features/inventory/product-options-panel";
import { ProductsList } from "@/components/features/inventory/products-list";
import { adjustStockUrl, editProductUrl, productsUrl, stockReceiptUrl } from "@/components/features/inventory/product-url";
import { AdminShell } from "@/components/features/navigation/admin-shell";
import { inventoryHref } from "@/components/features/navigation/navigation-link";
import { getProduct, getProductOptions, getProducts, getProductTransactions, getStockAdjustment, getStockReceipt, type ProductQuery } from "@/lib/products";
import { getCurrentSession } from "@/lib/session";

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
  const result = getProducts(query);
  const lastPage = Math.max(1, Math.ceil(result.total / result.page_size));
  const listQuery = { ...query, page: Math.min(result.page, lastPage), page_size: result.page_size };
  const productId = first(params.product);

  if (productId) {
    const product = getProduct(productId);
    if (!product) redirect(productsUrl(listQuery));
    const historyQuery = { product_id: product.id };
    const history = getProductTransactions(historyQuery);
    const transactions = [...history.data];
    const historyPages = Math.ceil(history.total / history.page_size);
    for (let page = 2; page <= historyPages; page += 1) {
      transactions.push(...getProductTransactions({ ...historyQuery, page, page_size: history.page_size }).data);
    }

    return (
      <AdminShell name={session.name} currentHref={inventoryHref} mainClassName="gap-asah-16 py-asah-20">
        <ProductDetail
          product={product}
          transactions={transactions}
          stockChanges={Object.fromEntries(transactions.flatMap(row => {
            const detail = row.type === "penyesuaian_stok" ? getStockAdjustment(row.id)
              : row.type === "barang_masuk" ? getStockReceipt(row.id) : null;
            const change = detail?.items[0].stock_change;
            return change ? [[row.id, change] as const] : [];
          }))}
          backHref={productsUrl(listQuery)}
          editHref={editProductUrl(product.id, listQuery, true)}
          edited={first(params.edited) === "1"}
          adjustHref={adjustStockUrl(product.id, listQuery)}
          receiptHref={stockReceiptUrl({ ...listQuery, product: product.id })}
        />
      </AdminShell>
    );
  }

  if (first(params.kelola) === "pilihan") {
    const category = listQuery.category && result.options.categories.includes(listQuery.category) ? listQuery.category : undefined;
    return (
      <AdminShell name={session.name} currentHref={inventoryHref} mainClassName="gap-asah-16 py-asah-24">
        <ProductOptionsPanel
          categories={getProductOptions("category")}
          units={getProductOptions("unit")}
          backHref={productsUrl({ ...listQuery, category })}
        />
      </AdminShell>
    );
  }

  if (listQuery.page !== result.page) redirect(productsUrl(listQuery));

  return (
    <AdminShell name={session.name} currentHref={inventoryHref} mainClassName="gap-asah-16 py-asah-24 min-[810px]:gap-asah-16">
      <ProductsList result={result} query={listQuery} />
    </AdminShell>
  );
}
