import "server-only";

import { redirect } from "next/navigation";

import { isAuthRequired } from "./api-problem";
import { fetchPrivateApi, getSessionToken } from "./private-api";
import { optionPath, productPath, uuidPattern } from "./product-paths";
import type {
  PageResult, Pagination, Product, ProductList, ProductOption, ProductOptionKind, ProductQuery, StockMovement,
} from "./product-types";

export type {
  CreateProductInput, InventoryTransactionDetail, Product, ProductList, ProductOption, ProductOptionKind, ProductQuery,
  StockAdjustmentDetail, StockAdjustmentInput, StockAdjustmentReason, StockMovement, StockReceiptDetail, StockReceiptInput,
  UpdateProductInput,
} from "./product-types";

const businessDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Jakarta" });

export function getInventoryBusinessDate() {
  return businessDate.format(new Date());
}

function listPath(path: string, { q, category, status, page, page_size }: ProductQuery) {
  const params = new URLSearchParams();
  if (q?.trim()) params.set("q", q.trim());
  if (category?.trim()) params.set("category", category.trim());
  if (status) params.set("status", status);
  if (page && Number.isSafeInteger(page) && page > 0) params.set("page", String(page));
  if (page_size && Number.isSafeInteger(page_size) && page_size > 0) params.set("page_size", String(Math.min(page_size, 100)));
  return `${path}?${params}`;
}

async function fetchProductData(path: string) {
  const token = await getSessionToken();
  if (!token) redirect("/login");

  const response = await fetchPrivateApi(path, token);
  if (await isAuthRequired(response)) redirect("/login");
  return response;
}

async function readProductData<T>(path: string): Promise<T> {
  const response = await fetchProductData(path);
  if (!response.ok) throw new Error(`Inventory request failed (${response.status}).`);
  return response.json();
}

async function readAllPages<T>(path: string): Promise<T[]> {
  const first = await readProductData<PageResult<T>>(listPath(path, { page: 1, page_size: 100 }));
  const lastPage = Math.ceil(first.total / first.page_size);
  // Halaman berikutnya dibaca bersamaan, bukan satu per satu, supaya waktu tunggu tidak bertambah per halaman.
  const rest = await Promise.all(Array.from({ length: Math.max(0, lastPage - 1) }, (_, index) =>
    readProductData<PageResult<T>>(listPath(path, { page: index + 2, page_size: first.page_size }))));
  return [first, ...rest].flatMap(result => result.data);
}

export async function getProducts(query: ProductQuery = {}): Promise<ProductList> {
  if ((query.q?.trim().length ?? 0) > 150 || (query.category?.trim().length ?? 0) > 50) {
    // No valid product can match these filters. Still load the real filter options.
    const list = await readProductData<ProductList>(listPath("/products", { page_size: query.page_size }));
    return { ...list, data: [], total: 0 };
  }
  return readProductData(listPath("/products", query));
}

export async function getActiveProducts(): Promise<Product[]> {
  return readAllPages("/products");
}

export async function getProductOptions(kind: ProductOptionKind): Promise<ProductOption[]> {
  return readAllPages(optionPath(kind));
}

export async function getProduct(id: string): Promise<Product | null> {
  if (!uuidPattern.test(id)) return null;
  const response = await fetchProductData(productPath(id));
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Product request failed (${response.status}).`);
  return response.json();
}

export async function getProductStockMovements(id: string, pagination: Pagination = {}): Promise<PageResult<StockMovement>> {
  return readProductData(listPath(`${productPath(id)}/stock-movements`, pagination));
}

export async function getAllProductStockMovements(id: string): Promise<StockMovement[]> {
  return readAllPages(`${productPath(id)}/stock-movements`);
}
