import "server-only";

import { getActiveProducts, getRecentStockReceipts } from "./products";

export interface TransactionRow {
  id: string;
  number: string;
  type: "penjualan" | "barang_masuk" | "penyesuaian_stok";
  transaction_date: string;
  created_at: string;
  item_count: number;
  product_summary: {
    product_id: string;
    name: string;
    sku: string;
    quantity: number;
    unit: string;
  }[];
  buyer: { type: "partner" | "direct"; partner_id: string | null; name: string } | null;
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
  recent_transactions: TransactionRow[];
}

const businessDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Jakarta",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export async function getDashboardOverview(): Promise<DashboardOverview> {
  const to = businessDate.format(new Date());

  return {
    period: { from: `${to.slice(0, 7)}-01`, to },
    active_product_count: getActiveProducts().length,
    net_sales: "0",
    cost_of_goods: "0",
    profit: "0",
    recent_transactions: getRecentStockReceipts(),
  };
}
