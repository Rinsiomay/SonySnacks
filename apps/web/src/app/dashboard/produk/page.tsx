import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { ProductDetail } from "@/components/features/inventory/product-detail";
import { ProductsList } from "@/components/features/inventory/products-list";
import { productsUrl } from "@/components/features/inventory/product-url";
import { AdminShell } from "@/components/features/navigation/admin-shell";
import { inventoryHref } from "@/components/features/navigation/navigation-link";
import { getProduct, getProducts, getProductTransactions, type ProductQuery } from "@/lib/products";
import { getCurrentSession, getMockSessionId } from "@/lib/session";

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
  const sessionId = await getMockSessionId();
  const result = getProducts(query, sessionId);
  const lastPage = Math.max(1, Math.ceil(result.total / result.page_size));
  const listQuery = { ...query, page: Math.min(result.page, lastPage), page_size: result.page_size };
  const productId = first(params.product);

  if (productId) {
    const product = getProduct(productId, sessionId);
    if (!product) redirect(productsUrl(listQuery));
    const historyQuery = { product_id: product.id };
    const history = getProductTransactions(historyQuery, sessionId);
    const transactions = [...history.data];
    const historyPages = Math.ceil(history.total / history.page_size);
    for (let page = 2; page <= historyPages; page += 1) {
      transactions.push(...getProductTransactions({ ...historyQuery, page, page_size: history.page_size }, sessionId).data);
    }

    return (
      <AdminShell name={session.name} currentHref={inventoryHref} mainClassName="gap-asah-16 py-asah-20">
        <ProductDetail product={product} transactions={transactions} backHref={productsUrl(listQuery)} />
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
