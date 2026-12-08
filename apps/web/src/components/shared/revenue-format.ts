import type { AnalyticsGroup } from "@/lib/analytics";
import type { ReportPeriod } from "@/lib/report-period";

const money = new Intl.NumberFormat("id-ID");
const compactMoney = new Intl.NumberFormat("id-ID", { notation: "compact", maximumFractionDigits: 2 });
const day = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", year: "numeric" });
const longDay = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "long", year: "numeric" });
const shortDay = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short" });
const shortMonth = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", month: "short", year: "2-digit" });
const time = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

export function formatRevenue(value: string | null) {
  return value === null ? "Belum tersedia" : `Rp${money.format(BigInt(value))}`;
}

export function formatCompactRevenue(value: bigint) {
  return `Rp${compactMoney.format(value)}`;
}

export function formatRevenuePeriod({ from, to }: ReportPeriod, monthLength: "short" | "long" = "short") {
  return (monthLength === "long" ? longDay : day).formatRange(new Date(from), new Date(to));
}

export function formatRevenueAxisPeriod({ from, to }: ReportPeriod, group: AnalyticsGroup) {
  const start = new Date(from);
  return group === "month" ? shortMonth.format(start) : shortDay.formatRange(start, new Date(to));
}

export function formatRevenueUpdate(timestamp: string) {
  const date = new Date(timestamp);
  return `${day.format(date)}, ${time.format(date).replace(":", ".")} WIB`;
}
