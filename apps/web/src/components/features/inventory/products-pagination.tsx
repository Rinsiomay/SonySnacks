import { Pagination } from "@/components/shared/pagination";
import type { ProductQuery } from "@/lib/products";

import { productsUrl } from "./product-url";

export function ProductsPagination({ page, lastPage, query }: { page: number; lastPage: number; query: ProductQuery }) {
  return <Pagination page={page} lastPage={lastPage} href={productsUrl(query)} label="Paginasi produk" />;
}
