import "server-only";

import { redirect } from "next/navigation";

import { isAuthRequired } from "./api-problem";
import { fetchPrivateApi, getSessionToken } from "./private-api";
import { uuidPattern } from "./product-paths";
import type { InventoryTransactionDetail, PageResult } from "./product-types";

interface ProductSnapshot {
  product_id: string;
  name: string;
  sku: string;
  quantity: number;
  unit: string;
}

type Buyer = { type: "partner"; partner_id: string | null; name: string }
  | { type: "direct"; partner_id: null; name: string };

export interface TransactionRow {
  id: string;
  number: string;
  type: "penjualan" | "barang_masuk" | "penyesuaian_stok";
  transaction_date: string;
  created_at: string;
  item_count: number;
  product_summary: ProductSnapshot[];
  buyer: Buyer | null;
  source: "pabrik" | "opening_stock" | null;
  net_sales: string | null;
  matched_quantity: number | null;
}

type Discount = { type: "rp" | "persen"; value: string };
type StockChange = { before: number; after: number };

export interface SaleItem extends ProductSnapshot {
  id: string;
  purchase_price: string;
  stock_change: StockChange;
  original_stock_change: StockChange;
  sale_price: string;
  price_source: "mitra" | "normal" | "manual";
  discount: Discount | null;
  gross_sales: string;
  item_discount: string;
  allocated_transaction_discount: string;
  net_sales: string;
  cost_of_goods: string;
  profit: string;
}

export interface SaleDetail {
  id: string;
  number: string;
  type: "penjualan";
  transaction_date: string;
  created_at: string;
  recorded_by: { id: string; name: string };
  revision: number;
  buyer: Buyer;
  source: null;
  channel: "dashboard" | "whatsapp";
  note: string | null;
  items: SaleItem[];
  discount: Discount | null;
  totals: {
    gross_sales: string;
    item_discount: string;
    after_item_discounts: string;
    transaction_discount: string;
    net_sales: string;
    cost_of_goods: string;
    profit: string;
  };
}

export type TransactionDetail = SaleDetail | InventoryTransactionDetail;

export interface TransactionQuery {
  from?: string;
  to?: string;
  type?: TransactionRow["type"];
  product_id?: string;
  partner_name?: string;
  page?: number;
  page_size?: number;
}

export type TransactionListResult = PageResult<TransactionRow>;

async function fetchTransaction(path: string) {
  const token = await getSessionToken();
  if (!token) redirect("/login");

  const response = await fetchPrivateApi(path, token);
  if (await isAuthRequired(response)) redirect("/login");
  return response;
}

export async function getTransactions({ from, to, type, product_id, partner_name, page, page_size }: TransactionQuery = {}): Promise<TransactionListResult> {
  const params = new URLSearchParams();
  if (from && to) {
    params.set("from", from);
    params.set("to", to);
  }
  if (type) params.set("type", type);
  if (product_id) params.set("product_id", product_id);
  if (partner_name?.trim()) params.set("partner_name", partner_name.trim());
  if (page && Number.isSafeInteger(page) && page > 0) params.set("page", String(page));
  if (page_size && Number.isSafeInteger(page_size) && page_size > 0) params.set("page_size", String(Math.min(page_size, 100)));

  const response = await fetchTransaction(params.size ? `/transactions?${params}` : "/transactions");
  if (!response.ok) throw new Error(`Transaction list request failed (${response.status}).`);
  return response.json();
}

export async function getAllProductTransactions(productId: string): Promise<TransactionRow[]> {
  const first = await getTransactions({ product_id: productId, page_size: 100 });
  const lastPage = Math.ceil(first.total / first.page_size);
  const rest = await Promise.all(Array.from({ length: Math.max(0, lastPage - 1) }, (_, index) =>
    getTransactions({ product_id: productId, page: index + 2, page_size: first.page_size })));
  return [first, ...rest].flatMap(result => result.data);
}

export async function getTransaction(id: string): Promise<TransactionDetail | null> {
  if (!uuidPattern.test(id)) return null;
  const response = await fetchTransaction(`/transactions/${id}`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Transaction detail request failed (${response.status}).`);
  return response.json();
}
