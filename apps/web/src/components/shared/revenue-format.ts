const money = new Intl.NumberFormat("id-ID");
const day = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", year: "numeric" });
const time = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

export function formatRevenue(value: string | null) {
  return value === null ? "Belum tersedia" : `Rp${money.format(BigInt(value))}`;
}

export function formatRevenuePeriod({ from, to }: { from: string; to: string }) {
  return day.formatRange(new Date(from), new Date(to));
}

export function formatRevenueUpdate(timestamp: string) {
  const date = new Date(timestamp);
  return `${day.format(date)}, ${time.format(date).replace(":", ".")} WIB`;
}
