import "server-only";

import type { TransactionRow } from "./dashboard";

const units = ["pak", "toples", "bal"] as const;
const categories = ["Kacang", "Keripik", "Makaroni"] as const;

export interface Product {
  id: string;
  sku: string;
  name: string;
  category: string;
  description: string | null;
  photo_url: string | null;
  unit: (typeof units)[number];
  stock: number;
  purchase_price: string;
  normal_sale_price: string | null;
  active: boolean;
  updated_at: string;
}

interface Pagination {
  page?: number;
  page_size?: number;
}

export interface ProductQuery extends Pagination {
  q?: string;
  category?: string;
}

interface PageResult<T> {
  data: T[];
  page: number;
  page_size: number;
  total: number;
}

export interface ProductList extends PageResult<Product> {
  options: { categories: readonly string[]; units: readonly Product["unit"][] };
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

const keripik: Product = {
  id: "a96b2c8e-ac08-4ed2-bd0d-36be2e456014",
  sku: "SON-014",
  name: "Keripik Pisang",
  category: "Keripik",
  description: "Irisan pisang renyah dalam kemasan 250 g.",
  photo_url: null,
  unit: "pak",
  stock: 48,
  purchase_price: "12500",
  normal_sale_price: "16500",
  active: true,
  updated_at: "2026-06-29T10:15:00+07:00",
};

const makaroni: Product = {
  id: "a96b2c8e-ac08-4ed2-bd0d-36be2e456021",
  sku: "SON-021",
  name: "Makaroni Pedas",
  category: "Makaroni",
  description: "Makaroni goreng dengan bumbu cabai.",
  photo_url: null,
  unit: "pak",
  stock: 8,
  purchase_price: "9000",
  normal_sale_price: "12000",
  active: true,
  updated_at: "2026-06-25T12:00:00+07:00",
};

const products: Product[] = [
  keripik,
  makaroni,
  {
    id: "a96b2c8e-ac08-4ed2-bd0d-36be2e456032",
    sku: "SON-032",
    name: "Kacang Bawang",
    category: "Kacang",
    description: "Kacang goreng berbumbu bawang dalam toples.",
    photo_url: null,
    unit: "toples",
    stock: 0,
    purchase_price: "15000",
    normal_sale_price: null,
    active: true,
    updated_at: "2026-06-23T09:00:00+07:00",
  },
];

function productItem({ id, name, sku, unit }: Product, quantity: number): TransactionRow["product_summary"][number] {
  return { product_id: id, name, sku, quantity, unit };
}

const directBuyer = { type: "direct", partner_id: null, name: "Pembeli langsung" } as const;

const transactions: TransactionRow[] = [
  {
    id: "8c36ba0d-d5d5-4b55-b80f-ff601bf47024",
    number: "TRX-024",
    type: "penjualan",
    transaction_date: "2026-06-28",
    created_at: "2026-06-28T14:40:00+07:00",
    item_count: 1,
    product_summary: [productItem(keripik, 4)],
    buyer: directBuyer,
    source: null,
    net_sales: "66000",
    matched_quantity: null,
  },
  {
    id: "8c36ba0d-d5d5-4b55-b80f-ff601bf47018",
    number: "BM-018",
    type: "barang_masuk",
    transaction_date: "2026-06-26",
    created_at: "2026-06-26T09:30:00+07:00",
    item_count: 1,
    product_summary: [productItem(keripik, 20)],
    buyer: null,
    source: "pabrik",
    net_sales: null,
    matched_quantity: null,
  },
  {
    id: "8c36ba0d-d5d5-4b55-b80f-ff601bf47012",
    number: "BM-012",
    type: "barang_masuk",
    transaction_date: "2026-06-25",
    created_at: "2026-06-25T12:00:00+07:00",
    item_count: 1,
    product_summary: [productItem(makaroni, 8)],
    buyer: null,
    source: "opening_stock",
    net_sales: null,
    matched_quantity: null,
  },
  {
    id: "8c36ba0d-d5d5-4b55-b80f-ff601bf47019",
    number: "TRX-019",
    type: "penjualan",
    transaction_date: "2026-06-23",
    created_at: "2026-06-23T10:20:00+07:00",
    item_count: 1,
    product_summary: [productItem(keripik, 8)],
    buyer: directBuyer,
    source: null,
    net_sales: "132000",
    matched_quantity: null,
  },
];

const movementsByProduct: Record<string, StockMovement[]> = {
  [keripik.id]: [
    {
      movement_id: "0e62456a-e9ff-4617-8c43-ba851aed0008", sequence: "108",
      transaction_id: "8c36ba0d-d5d5-4b55-b80f-ff601bf47024", transaction_number: "TRX-024",
      correction_id: "a5c48ba3-41b2-468f-8689-92c4e406f024", direction: "in", quantity: 1,
      stock_before: 47, stock_after: 48, created_at: "2026-06-29T10:15:00+07:00",
    },
    {
      movement_id: "0e62456a-e9ff-4617-8c43-ba851aed0007", sequence: "107",
      transaction_id: "8c36ba0d-d5d5-4b55-b80f-ff601bf47024", transaction_number: "TRX-024",
      correction_id: null, direction: "out", quantity: 5,
      stock_before: 52, stock_after: 47, created_at: "2026-06-28T14:40:00+07:00",
    },
    {
      movement_id: "0e62456a-e9ff-4617-8c43-ba851aed0006", sequence: "106",
      transaction_id: "8c36ba0d-d5d5-4b55-b80f-ff601bf47018", transaction_number: "BM-018",
      correction_id: null, direction: "in", quantity: 20,
      stock_before: 32, stock_after: 52, created_at: "2026-06-26T09:30:00+07:00",
    },
    {
      movement_id: "0e62456a-e9ff-4617-8c43-ba851aed0004", sequence: "99",
      transaction_id: "8c36ba0d-d5d5-4b55-b80f-ff601bf47019", transaction_number: "TRX-019",
      correction_id: null, direction: "out", quantity: 8,
      stock_before: 40, stock_after: 32, created_at: "2026-06-23T10:20:00+07:00",
    },
  ],
  [makaroni.id]: [
    {
      movement_id: "0e62456a-e9ff-4617-8c43-ba851aed0005", sequence: "100",
      transaction_id: "8c36ba0d-d5d5-4b55-b80f-ff601bf47012", transaction_number: "BM-012",
      correction_id: null, direction: "in", quantity: 8,
      stock_before: 0, stock_after: 8, created_at: "2026-06-25T12:00:00+07:00",
    },
  ],
};

function positiveInteger(value: number, fallback: number) {
  return Number.isSafeInteger(value) && value > 0 ? value : fallback;
}

function paginate<T>(rows: T[], { page = 1, page_size = 20 }: Pagination): PageResult<T> {
  const currentPage = positiveInteger(page, 1);
  const pageSize = Math.min(positiveInteger(page_size, 20), 100);
  const start = (currentPage - 1) * pageSize;

  return { data: rows.slice(start, start + pageSize), page: currentPage, page_size: pageSize, total: rows.length };
}

const byName = new Intl.Collator("id-ID", { sensitivity: "base" });

export function getProducts({ q, category, ...pagination }: ProductQuery = {}): ProductList {
  const search = q?.trim().toLocaleLowerCase("id-ID");
  const selectedCategory = category?.trim();
  const rows = products.filter(product => product.active
    && (!search || product.name.toLocaleLowerCase("id-ID").includes(search))
    && (!selectedCategory || product.category === selectedCategory));
  rows.sort((a, b) => byName.compare(a.name, b.name) || a.id.localeCompare(b.id));

  return { ...paginate(rows, pagination), options: { categories, units } };
}

export function getProduct(id: string): Product | null {
  return products.find(product => product.id === id) ?? null;
}

export function getProductTransactions({ product_id, ...pagination }: Pagination & { product_id: string }): PageResult<TransactionRow> {
  const rows = transactions.flatMap(transaction => {
    const item = transaction.product_summary.find(product => product.product_id === product_id);
    if (!item) return [];
    const quantity = transaction.type === "penjualan" ? -item.quantity : item.quantity;
    return [{ ...transaction, matched_quantity: quantity }];
  });
  rows.sort((a, b) => b.transaction_date.localeCompare(a.transaction_date)
    || Date.parse(b.created_at) - Date.parse(a.created_at) || a.id.localeCompare(b.id));

  return paginate(rows, pagination);
}

export function getProductStockMovements(id: string, pagination: Pagination = {}): PageResult<StockMovement> {
  const rows = Object.hasOwn(movementsByProduct, id) ? movementsByProduct[id] : [];
  const sorted = rows.toSorted((a, b) => {
    const aSequence = BigInt(a.sequence);
    const bSequence = BigInt(b.sequence);
    return aSequence > bSequence ? -1 : aSequence < bSequence ? 1 : a.movement_id.localeCompare(b.movement_id);
  });

  return paginate(sorted, pagination);
}
