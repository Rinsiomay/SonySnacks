import { isReceiptDate } from "./stock-receipt-input";

export interface ReportPeriod {
  from: string;
  to: string;
}

const businessDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Jakarta" });

export function defaultReportPeriod(now = new Date()): ReportPeriod {
  const to = businessDate.format(now);
  return { from: `${to.slice(0, 7)}-01`, to };
}

export function readReportPeriod(from: string, to: string): ReportPeriod | null {
  return from <= to && isReceiptDate(from, "9999-12-31") && isReceiptDate(to, "9999-12-31")
    ? { from, to }
    : null;
}
