import "server-only";

import { getAllPriceReferences, getPartners } from "./partners";
import type { Product } from "./product-types";
import { getActiveProducts } from "./products";
import type { SaleDetail, SaleItem } from "./transactions";

export type SaleDiscount = NonNullable<SaleDetail["discount"]>;
export type SalePriceMode = "auto" | "normal" | "manual";
export type SaleBuyerDraft = { type: "partner"; partner_id: string } | { type: "direct"; name?: string };
export type SaleDraftItem = {
  product_id: string; quantity: number; price_mode: SalePriceMode; sale_price?: string; discount?: SaleDiscount | null;
};

export interface SaleDraft {
  transaction_date: string;
  buyer: SaleBuyerDraft;
  items: SaleDraftItem[];
  discount?: SaleDiscount | null;
  note?: string;
}

export type SalePreviewItem = Omit<SaleItem, "id" | "original_stock_change">;
type SaleWarning = { code: "NEGATIVE_PROFIT" | "ZERO_NET_SALES"; message: string };
interface PreviewData {
  buyer: SaleDetail["buyer"];
  transaction_date: string;
  items: SalePreviewItem[];
  totals: SaleDetail["totals"];
  warnings: SaleWarning[];
}

export interface SalePreview extends PreviewData {
  preview_token: string;
  expires_at: string;
}

export type SaleFieldError = { path: string; message: string; available_quantity?: number; max_discount?: string };
export interface SaleProblem {
  type: string;
  title: string;
  status: number;
  detail: string;
  code: string;
  errors?: SaleFieldError[];
}

export type SaleProductOption = Pick<Product, "id" | "name" | "sku" | "unit" | "stock" | "purchase_price" | "normal_sale_price">
  & { reference_price: string | null };

export async function getSaleBuyers() {
  const first = await getPartners({ page_size: 100 });
  const lastPage = Math.ceil(first.total / first.page_size);
  const rest = await Promise.all(Array.from({ length: Math.max(0, lastPage - 1) }, (_, index) =>
    getPartners({ page: index + 2, page_size: first.page_size })));
  return [first, ...rest].flatMap(result => result.data).map(({ id, name, code, type }) => ({ id, name, code, type }));
}

export async function getSaleProducts(buyer: SaleBuyerDraft): Promise<SaleProductOption[]> {
  const [products, references] = await Promise.all([
    getActiveProducts(),
    buyer.type === "partner" ? getAllPriceReferences(buyer.partner_id) : [],
  ]);

  if ("status" in references) throw new Error(references.detail);
  const prices = new Map(references.map(({ product_id, sale_price }) => [product_id, sale_price]));
  return products.map(({ id, name, sku, stock, unit, purchase_price, normal_sale_price }) => ({
    id, name, sku, stock, unit, purchase_price, normal_sale_price, reference_price: prices.get(id) ?? null,
  }));
}
