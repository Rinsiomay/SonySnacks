import type { TransactionRow } from "./transactions";

export interface Product {
  id: string;
  sku: string;
  name: string;
  category: string;
  description: string | null;
  photo_url: string | null;
  unit: string;
  stock: number;
  purchase_price: string;
  normal_sale_price: string | null;
  active: boolean;
  updated_at: string;
}

export interface Pagination {
  page?: number;
  page_size?: number;
}

export interface ProductQuery extends Pagination {
  q?: string;
  category?: string;
  status?: "active" | "archived";
}

export interface PageResult<T> {
  data: T[];
  page: number;
  page_size: number;
  total: number;
}

export interface ProductList extends PageResult<Product> {
  options: { categories: readonly string[]; units: readonly string[] };
}

export type ProductOptionKind = "category" | "unit";

export interface ProductOption {
  name: string;
  product_count: number;
}

export interface StockMovement {
  movement_id: string;
  sequence: string;
  transaction_id: string;
  transaction_number: string;
  correction_id: string | null;
  direction: "in" | "out";
  quantity: number;
  stock_before: number;
  stock_after: number;
  created_at: string;
}

export interface CreateProductInput {
  name: string;
  category: string;
  unit: Product["unit"];
  opening_stock: number;
  purchase_price: string;
  normal_sale_price?: string;
  description?: string;
  photo_upload_id?: string;
}

export type UpdateProductInput = Partial<Pick<Product, "name" | "category" | "description" | "purchase_price" | "normal_sale_price">> & {
  photo_upload_id?: string | null;
};

export interface CreatedProduct {
  product: Product;
  opening_transaction_id: string | null;
}

export interface OpeningStock {
  id: string;
  number: string;
  transaction_date: string;
  recorded_by: { id: string; name: string };
  item: TransactionRow["product_summary"][number] & { id: string; purchase_price: string };
  movement: StockMovement;
}

export const stockAdjustmentReasons = ["selisih_hitung_fisik", "pecah_kemasan", "rusak", "kedaluwarsa"] as const;
export type StockAdjustmentReason = (typeof stockAdjustmentReasons)[number];

export interface StockAdjustmentInput {
  counted_stock: number;
  reason: StockAdjustmentReason;
  expected_stock_before: number;
  note?: string;
}

type StockChange = { before: number; after: number };

export interface StockTransactionDetail {
  id: string;
  number: string;
  transaction_date: string;
  created_at: string;
  recorded_by: OpeningStock["recorded_by"];
  revision: number;
  buyer: null;
  channel: "dashboard";
  note: string | null;
  items: (TransactionRow["product_summary"][number] & {
    id: string;
    purchase_price: string;
    stock_change: StockChange;
    original_stock_change: StockChange;
  })[];
  discount: null;
  totals: null;
}

export interface StockAdjustmentDetail extends StockTransactionDetail {
  type: "penyesuaian_stok";
  source: null;
  adjustment_reason: StockAdjustmentReason;
}

export interface StockReceiptInput {
  items: { product_id: string; quantity: number }[];
  transaction_date: string;
  note?: string;
}

export type StockReceiptError =
  | { item: number; field: "product_id" | "quantity"; message: string }
  | { field: "transaction_date"; message: string };

export interface StockReceiptDetail extends StockTransactionDetail {
  type: "barang_masuk";
  source: "pabrik";
}

export type InventoryTransactionDetail = StockReceiptDetail | StockAdjustmentDetail
  | (Omit<StockReceiptDetail, "source"> & { source: "opening_stock" });
