import "server-only";

import { redirect } from "next/navigation";

import { isAuthRequired } from "./api-problem";
import { fetchPrivateApi, getSessionToken } from "./private-api";
import type { ReportPeriod } from "./report-period";

export interface ReportProduct {
  product_id: string;
  name: string;
  quantity: number;
  unit: string;
  net_sales: string;
}

export interface SalesSummary {
  period: ReportPeriod;
  generated_at: string;
  transaction_count: number;
  net_sales: string;
  cost_of_goods: string;
  profit: string;
  products: ReportProduct[];
}

export async function getSalesSummary({ from, to }: ReportPeriod): Promise<SalesSummary> {
  const token = await getSessionToken();
  if (!token) redirect("/login");
  const params = new URLSearchParams({ from, to });
  const response = await fetchPrivateApi(`/reports/sales-summary?${params}`, token);
  if (await isAuthRequired(response)) redirect("/login");
  if (!response.ok) throw new Error(`Sales summary request failed (${response.status}).`);
  return response.json();
}
