import { amount, longDate, rupiah } from "@/components/features/transactions/transaction-display";
import type { ReportPeriod } from "@/lib/report-period";
import type { SalesSummary } from "@/lib/reports";

export const reportCard = "min-w-0 rounded-2xl border border-asah-line bg-asah-white p-asah-14 min-[810px]:p-asah-16";

export function reportPeriodLabel({ from, to }: ReportPeriod) {
  const label = longDate.formatRange(new Date(`${from}T00:00:00+07:00`), new Date(`${to}T00:00:00+07:00`));
  // Node and browsers can use different spaces around the range separator.
  return label.replace(/[\u00a0\u2009\u202f]/g, " ");
}

export function reportMetrics(report: SalesSummary) {
  return [
    { id: "transactions", label: "Jumlah transaksi", value: `${amount.format(report.transaction_count)} transaksi` },
    { id: "sales", label: "Total penjualan", value: rupiah(report.net_sales) },
    { id: "cost", label: "Modal barang terjual", value: rupiah(report.cost_of_goods) },
    { id: "profit", label: "Laba", value: rupiah(report.profit) },
  ];
}
