import type { Product } from "./product-types";

const numberFormat = new Intl.NumberFormat("id-ID");

export function formatRupiah(value: bigint) {
  return `Rp${numberFormat.format(value)}`;
}

/** Nilai stok satu produk: stok saat ini x harga beli per satuan (FR-03). */
export function stockValue(product: Pick<Product, "stock" | "purchase_price">) {
  return BigInt(product.stock) * BigInt(product.purchase_price);
}

export interface StockSummary {
  totalValue: bigint;
  stockByUnit: { unit: string; stock: number }[];
}

/**
 * Ringkasan seluruh produk aktif yang diberikan pemanggil (FR-03).
 * Stok dirinci per satuan dan tidak pernah dijumlah lintas satuan.
 */
export function summarizeStock(products: readonly Product[]): StockSummary {
  const byUnit = new Map<string, number>();
  let totalValue = BigInt(0);
  for (const product of products) {
    totalValue += stockValue(product);
    byUnit.set(product.unit, (byUnit.get(product.unit) ?? 0) + product.stock);
  }
  return {
    totalValue,
    stockByUnit: [...byUnit.entries()]
      .map(([unit, stock]) => ({ unit, stock }))
      .sort((a, b) => a.unit.localeCompare(b.unit, "id-ID")),
  };
}
