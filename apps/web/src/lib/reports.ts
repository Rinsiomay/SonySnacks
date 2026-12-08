import "server-only";

import { readReportPeriod, type ReportPeriod } from "./report-period";
import { getSalesForPeriod, type SaleDetail } from "./transactions";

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

type ProductTotal = Omit<ReportProduct, "net_sales"> & { net_sales: bigint };

export function summarizeSales(sales: readonly SaleDetail[], period: ReportPeriod, generatedAt: string): SalesSummary {
  const products = new Map<string, ProductTotal>();
  let netSales = BigInt(0);
  let costOfGoods = BigInt(0);
  let profit = BigInt(0);

  for (const { items, totals } of sales) {
    netSales += BigInt(totals.net_sales);
    costOfGoods += BigInt(totals.cost_of_goods);
    profit += BigInt(totals.profit);

    for (const { product_id, name, quantity, unit, net_sales } of items) {
      const key = JSON.stringify([product_id, unit]);
      const previous = products.get(key);
      if (previous) {
        previous.quantity += quantity;
        previous.net_sales += BigInt(net_sales);
      } else {
        products.set(key, { product_id, name, quantity, unit, net_sales: BigInt(net_sales) });
      }
    }
  }

  return {
    period,
    generated_at: generatedAt,
    transaction_count: sales.length,
    net_sales: netSales.toString(),
    cost_of_goods: costOfGoods.toString(),
    profit: profit.toString(),
    products: Array.from(products.values(), product => ({ ...product, net_sales: product.net_sales.toString() })),
  };
}

export function getSalesSummary(period: ReportPeriod): SalesSummary {
  if (!readReportPeriod(period.from, period.to)) throw new RangeError("Rentang rekap tidak valid");
  return summarizeSales(getSalesForPeriod(period), period, new Date().toISOString());
}
