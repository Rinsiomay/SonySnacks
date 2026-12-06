import { inventoryHref } from "@/components/features/navigation/navigation-link";
import type { ProductQuery } from "@/lib/products";

export function productsUrl({ q, category, page, page_size, product }: ProductQuery & { product?: string } = {}) {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (category) params.set("category", category);
  if (page && page !== 1) params.set("page", String(page));
  if (page_size && page_size !== 20) params.set("page_size", String(page_size));
  if (product) params.set("product", product);
  const search = params.toString();
  return search ? `${inventoryHref}?${search}` : inventoryHref;
}
