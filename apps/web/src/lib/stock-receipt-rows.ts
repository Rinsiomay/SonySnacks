import type { Product, StockReceiptError, StockReceiptInput } from "./product-types";
import { isReceiptQuantity, maxStock } from "./stock-receipt-input";

export interface ReceiptRow {
  key: number;
  productId: string;
  quantity: string;
}

export type ReceiptRowErrors = { product_id?: string; quantity?: string };
type RowProduct = Pick<Product, "id" | "stock">;

/** Jumlah sah di baris, atau null bila kosong, desimal, nol, atau di luar batas. */
export function receiptQuantity(value: string) {
  const amount = /^[0-9]+$/.test(value) ? Number(value) : NaN;
  return isReceiptQuantity(amount) ? amount : null;
}

export function receiptRowProblem(row: ReceiptRow, products: readonly RowProduct[]): ReceiptRowErrors {
  const product = products.find(({ id }) => id === row.productId);
  const amount = receiptQuantity(row.quantity);
  const errors: ReceiptRowErrors = {};
  if (!product) errors.product_id = "Pilih produk yang diterima.";
  if (amount === null) errors.quantity = "Masukkan bilangan bulat lebih dari 0.";
  else if (product && product.stock + amount > maxStock) errors.quantity = "Jumlah penerimaan melebihi kapasitas stok.";
  return errors;
}

/** items[] untuk satu permintaan, atau null selama ada baris yang belum sah. */
export function receiptItems(rows: readonly ReceiptRow[], products: readonly RowProduct[]): StockReceiptInput["items"] | null {
  const unique = new Set(rows.map(({ productId }) => productId)).size === rows.length;
  if (!rows.length || !unique || rows.some(row => Object.keys(receiptRowProblem(row, products)).length)) return null;
  return rows.map(({ productId, quantity }) => ({ product_id: productId, quantity: Number(quantity) }));
}

/** Produk yang masih bisa dipilih di satu baris: bukan milik baris lain dan bukan yang baru ditolak server. */
export function rowOptions<T extends RowProduct>(
  row: ReceiptRow, rows: readonly ReceiptRow[], products: readonly T[], rejected: ReadonlySet<string>,
) {
  const taken = new Set(rows.map(({ productId }) => productId));
  return products.filter(({ id }) => id === row.productId || (!taken.has(id) && !rejected.has(id)));
}

/** Galat server per indeks item, dipindah ke kunci barisnya. */
export function rowErrors(rows: readonly ReceiptRow[], errors: readonly StockReceiptError[]) {
  const byRow: Record<number, ReceiptRowErrors> = {};
  for (const error of errors) {
    if (error.field === "transaction_date" || !rows[error.item]) continue;
    const { key } = rows[error.item];
    byRow[key] = { ...byRow[key], [error.field]: error.message };
  }
  return byRow;
}
