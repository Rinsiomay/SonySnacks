import { parseProductPrice } from "@/lib/product-price";
import { calculateSaleLine, isDiscountWithinBase } from "@/lib/sale-calculation";
import type { SaleDiscount, SalePriceMode, SaleProductOption } from "@/lib/sales";
import { isReceiptQuantity } from "@/lib/stock-receipt-input";

import type { DiscountValue } from "./discount-editor";

export type ItemInput = {
  id: string;
  quantity: string;
  mode: SalePriceMode;
  price: string;
  discount: DiscountValue;
};

export const emptyDiscount: DiscountValue = { type: "rp", value: "" };

export function newItem(id: string): ItemInput {
  return { id, quantity: "1", mode: "auto", price: "", discount: emptyDiscount };
}

export const priceSources = { mitra: "Harga acuan mitra", normal: "Harga normal", manual: "Harga manual" } as const;
const rupiahFormat = new Intl.NumberFormat("id-ID");
const dateFormat = new Intl.DateTimeFormat("id-ID", { dateStyle: "long", timeZone: "Asia/Jakarta" });

export function saleMoney(value: string | bigint | undefined | null) {
  return value == null ? undefined : rupiahFormat.format(BigInt(value)).replace(/^(-?)/, "$1Rp");
}

export function saleDate(value: string) {
  return dateFormat.format(new Date(value));
}

export function readDiscount({ type, value }: DiscountValue): SaleDiscount | null | undefined {
  const input = value.trim();
  if (!input) return null;
  if (type === "rp") {
    const amount = parseProductPrice(input);
    return amount === null ? undefined : { type, value: amount };
  }
  const amount = input.replace(",", ".");
  return /^\d{1,19}(?:\.\d{1,2})?$/.test(amount) ? { type, value: amount } : undefined;
}

export function readItem(row: ItemInput, product: SaleProductOption) {
  const quantity = /^\d+$/.test(row.quantity) ? Number(row.quantity) : NaN;
  const validQuantity = isReceiptQuantity(quantity);
  const reference = row.mode === "auto" ? product.reference_price : null;
  const price = row.mode === "manual" ? parseProductPrice(row.price.trim()) : reference ?? product.normal_sale_price;
  const source: keyof typeof priceSources = row.mode === "manual" ? "manual" : reference === null ? "normal" : "mitra";
  const discount = readDiscount(row.discount);
  const line = price !== null && validQuantity ? calculateSaleLine(quantity, price, product.purchase_price, discount ?? null) : null;
  const quantityError = !validQuantity ? "Isi jumlah dengan bilangan bulat positif."
    : quantity > product.stock ? `Stok ${product.name} hanya ${product.stock} ${product.unit}. Kurangi jumlah menjadi maksimal ${product.stock} ${product.unit}.` : undefined;
  const priceError = price === null
    ? row.mode === "manual" ? "Isi harga jual dalam rupiah bulat." : "Harga jual belum tersedia. Pilih dan isi harga manual."
    : undefined;
  const discountError = discount === undefined ? "Isi potongan Rp atau persen yang valid."
    : line && !isDiscountWithinBase(discount, line.itemDiscount, line.gross) ? `Diskon tidak boleh melebihi subtotal ${saleMoney(line.gross)}.` : undefined;
  return { quantity, price, source, discount, line, quantityError, priceError, discountError };
}
