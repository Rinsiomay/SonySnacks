import type { TransactionRow } from "@/lib/transactions";

export const transactionLabels = {
  penjualan: "Penjualan",
  barang_masuk: "Barang Masuk",
  penyesuaian_stok: "Penyesuaian stok",
} satisfies Record<TransactionRow["type"], string>;

export const transactionColors = {
  penjualan: "bg-asah-cream text-asah-action-strong",
  barang_masuk: "bg-asah-info-bg text-asah-info",
  penyesuaian_stok: "bg-asah-warning-bg text-asah-warning",
} satisfies Record<TransactionRow["type"], string>;

export const shortDate = new Intl.DateTimeFormat("id-ID", {
  day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jakarta",
});
export const longDate = new Intl.DateTimeFormat("id-ID", {
  day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta",
});
export const amount = new Intl.NumberFormat("id-ID");
const signed = new Intl.NumberFormat("id-ID", { signDisplay: "exceptZero" });

export function signedQuantity(quantity: number) {
  return signed.format(quantity).replace("-", "−");
}

export function rupiah(value: string, deduction = false) {
  const integer = BigInt(value);
  const absolute = integer < 0 ? -integer : integer;
  const sign = integer < 0 || (deduction && integer > 0) ? "−" : "";
  return sign + "Rp" + amount.format(absolute);
}
