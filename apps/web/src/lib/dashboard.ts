import "server-only";

import { redirect } from "next/navigation";

import { isAuthRequired } from "./api-problem";
import { fetchPrivateApi, getSessionToken } from "./private-api";

export type { TransactionRow } from "./transactions";

export interface DashboardTransactionRow {
  id: string;
  number: string;
  type: "penjualan" | "barang_masuk" | "penyesuaian_stok";
  transaction_date: string;
  created_at: string;
  item_count: number;
  product_summary: {
    product_id: string;
    name: string;
    sku: string | null;
    quantity: number;
    unit: string;
  }[];
  buyer: { type: "partner" | "direct"; name: string } | null;
  source: "pabrik" | "opening_stock" | null;
  net_sales: string | null;
  matched_quantity: number | null;
}

export interface DashboardOverview {
  period: { from: string; to: string };
  active_product_count: number;
  net_sales: string;
  cost_of_goods: string;
  profit: string;
  recent_transactions: DashboardTransactionRow[];
}

export async function getDashboardOverview(): Promise<DashboardOverview> {
  const token = await getSessionToken();
  if (!token) redirect("/login");

  const response = await fetchPrivateApi("/dashboard/overview", token);
  if (await isAuthRequired(response)) redirect("/login");
  if (!response.ok) throw new Error(`Dashboard overview failed (${response.status}).`);
  return response.json();
}
