import { inventoryHref, salesHref } from "@/components/features/navigation/navigation-link";
import type { ProductQuery } from "@/lib/products";

function inventoryUrl(path: string, { q, status, page, page_size, product, manage, fromDashboard, fromDetail, fromList, edited }: ProductQuery & {
  product?: string;
  manage?: boolean;
  fromDashboard?: boolean;
  fromDetail?: boolean;
  fromList?: boolean;
  edited?: boolean;
}) {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  // Parameter kategori tautan lama sengaja tidak diteruskan: daftar Produk & Stok tidak lagi menyaring kategori (FR-03).
  if (status === "archived") params.set("status", status);
  if (page && page !== 1) params.set("page", String(page));
  if (page_size && page_size !== 20) params.set("page_size", String(page_size));
  if (product) params.set("product", product);
  if (manage) params.set("kelola", "pilihan");
  if (fromDashboard) params.set("from", "dashboard");
  if (fromDetail) params.set("from", "detail");
  if (fromList) params.set("from", "list");
  if (edited) params.set("edited", "1");
  const search = params.toString();
  return search ? `${path}?${search}` : path;
}

export function productsUrl(query: ProductQuery & { product?: string; manage?: boolean; edited?: boolean } = {}) {
  return inventoryUrl(inventoryHref, query);
}

export function addProductUrl(query: ProductQuery) {
  return inventoryUrl(`${inventoryHref}/tambah`, query);
}

export function editProductUrl(product: string, query: ProductQuery, fromDetail = false) {
  return inventoryUrl(`${inventoryHref}/edit`, { ...query, product, fromDetail });
}

export function adjustStockUrl(product: string, query: ProductQuery) {
  return inventoryUrl(`${inventoryHref}/sesuaikan-stok`, { ...query, product });
}

export function productSaleUrl(product: string, query: ProductQuery) {
  return inventoryUrl(salesHref, { ...query, product });
}

export function listSaleUrl(query: ProductQuery) {
  return inventoryUrl(salesHref, { ...query, fromList: true });
}

/** Halaman asal wizard Catat Penjualan, tujuan tombol kembalinya. */
export function saleSource(query: ProductQuery, { product, fromList }: { product?: { id: string; name: string }; fromList?: boolean }) {
  if (product) return { href: productsUrl({ ...query, product: product.id }), label: `Detail Produk / ${product.name}` };
  return fromList ? { href: productsUrl(query), label: "Produk & Stok" } : { href: "/dashboard", label: "Dashboard" };
}

export function stockReceiptUrl(query: ProductQuery & { product?: string; fromDashboard?: boolean } = {}) {
  return inventoryUrl(`${inventoryHref}/barang-masuk`, query);
}
