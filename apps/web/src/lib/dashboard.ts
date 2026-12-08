import "server-only";

import { getActiveProducts } from "./products";
import { getRecentDashboardTransactions } from "./transactions";
import { getSalesSummary } from "./reports";
import type { TransactionRow } from "./transactions";

export type { TransactionRow } from "./transactions";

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
  const period = { from: `${to.slice(0, 7)}-01`, to };
  const { net_sales, cost_of_goods, profit } = getSalesSummary(period);

  return {
    period,
    active_product_count: getActiveProducts().length,
    net_sales, cost_of_goods, profit,
    recent_transactions: getRecentDashboardTransactions(),
  };
}
