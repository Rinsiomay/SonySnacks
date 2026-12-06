import { inventoryHref } from "@/components/features/navigation/navigation-link";
import type { ProductQuery } from "@/lib/products";

function inventoryUrl(path: string, { q, category, page, page_size, product, manage, fromDashboard }: ProductQuery & {
  product?: string;
  manage?: boolean;
  fromDashboard?: boolean;
}) {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (category) params.set("category", category);
  if (page && page !== 1) params.set("page", String(page));
  if (page_size && page_size !== 20) params.set("page_size", String(page_size));
  if (product) params.set("product", product);
  if (manage) params.set("kelola", "pilihan");
  if (fromDashboard) params.set("from", "dashboard");
  const search = params.toString();
  return search ? `${path}?${search}` : path;
}

export function productsUrl(query: ProductQuery & { product?: string; manage?: boolean } = {}) {
  return inventoryUrl(inventoryHref, query);
}

export function addProductUrl(query: ProductQuery) {
  return inventoryUrl(`${inventoryHref}/tambah`, query);
}

export function adjustStockUrl(product: string, query: ProductQuery) {
  return inventoryUrl(`${inventoryHref}/sesuaikan-stok`, { ...query, product });
}

export function stockReceiptUrl(query: ProductQuery & { product?: string; fromDashboard?: boolean } = {}) {
  return inventoryUrl(`${inventoryHref}/barang-masuk`, query);
}
