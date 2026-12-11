import "server-only";

import { getCorrectionRecords, getFixtureStockMovements, getInventoryTransactions, getSaleWrites } from "./mock-inventory";
import type { InventoryTransactionDetail } from "./product-types";
import { isSaleQa } from "./sales-qa";

interface ProductSnapshot {
  product_id: string;
  name: string;
  sku: string;
  quantity: number;
  unit: string;
}

type Buyer = { type: "partner"; partner_id: string; name: string }
  | { type: "direct"; partner_id: null; name: string };

export interface TransactionRow {
  id: string;
  number: string;
  type: "penjualan" | "barang_masuk" | "penyesuaian_stok";
  transaction_date: string;
  created_at: string;
  item_count: number;
  product_summary: ProductSnapshot[];
  buyer: Buyer | null;
  source: "pabrik" | "opening_stock" | null;
  net_sales: string | null;
  matched_quantity: number | null;
}

type Discount = { type: "rp" | "persen"; value: string };
type StockChange = { before: number; after: number };

export interface SaleItem extends ProductSnapshot {
  id: string;
  purchase_price: string;
  stock_change: StockChange;
  original_stock_change: StockChange;
  sale_price: string;
  price_source: "mitra" | "normal" | "manual";
  discount: Discount | null;
  gross_sales: string;
  item_discount: string;
  allocated_transaction_discount: string;
  net_sales: string;
  cost_of_goods: string;
  profit: string;
}

export interface SaleDetail {
  id: string;
  number: string;
  type: "penjualan";
  transaction_date: string;
  created_at: string;
  recorded_by: { id: string; name: string };
  revision: number;
  buyer: Buyer;
  source: null;
  channel: "dashboard" | "whatsapp";
  note: string | null;
  items: SaleItem[];
  discount: Discount | null;
  totals: {
    gross_sales: string;
    item_discount: string;
    after_item_discounts: string;
    transaction_discount: string;
    net_sales: string;
    cost_of_goods: string;
    profit: string;
  };
}

export type TransactionDetail = SaleDetail | InventoryTransactionDetail;

export interface TransactionQuery {
  from?: string;
  to?: string;
  type?: TransactionRow["type"];
  product_id?: string;
  partner_name?: string;
  page?: number;
  page_size?: number;
}

const admin = { id: "99caa225-cb9c-4cc8-acb7-f73603520a01", name: "Admin gudang" };
const directBuyer = { type: "direct", partner_id: null, name: "Pembeli langsung" } as const;
const saleDefaults = { type: "penjualan", recorded_by: admin, source: null, channel: "dashboard", note: null } as const;

function fixtureStock(productId: string, transactionId: string) {
  const [latest, ...earlier] = getFixtureStockMovements(productId).filter(row => row.transaction_id === transactionId);
  const original = earlier.at(-1) ?? latest;
  return {
    stock_change: { before: latest.stock_before, after: latest.stock_after },
    original_stock_change: { before: original.stock_before, after: original.stock_after },
  };
}

const trx025Id = "8c36ba0d-d5d5-4b55-b80f-ff601bf47025";
const trx026Id = "8c36ba0d-d5d5-4b55-b80f-ff601bf47026";
const basrengId = "de305d54-75b4-431b-adb2-eb6b9e546014";
const kerupukId = "2cf4f7e4-ff2e-4d6f-83bc-55a10144c1b1";
const keripikId = "a96b2c8e-ac08-4ed2-bd0d-36be2e456014";

const discountedSale: SaleDetail = {
  ...saleDefaults,
  id: trx025Id, number: "TRX-025", revision: 1,
  transaction_date: "2026-06-30", created_at: "2026-06-30T14:15:00+07:00",
  buyer: { type: "partner", partner_id: "a557d5f0-53ba-4214-991f-30e18849c002", name: "Toko A" },
  discount: { type: "persen", value: "10" },
  items: [
    {
      id: "049f65af-9315-4f32-a964-af6e887d0251", product_id: basrengId, name: "Basreng", sku: "SON-047", unit: "bal",
      quantity: 5, sale_price: "14000", price_source: "normal", purchase_price: "11000",
      ...fixtureStock(basrengId, isSaleQa ? trx026Id : trx025Id),
      discount: { type: "rp", value: "5000" }, gross_sales: "70000", item_discount: "5000",
      allocated_transaction_discount: "6500", net_sales: "58500", cost_of_goods: "55000", profit: "3500",
    },
    {
      id: "049f65af-9315-4f32-a964-af6e887d0252", product_id: kerupukId, name: "Kerupuk", sku: "SON-052", unit: "bal",
      quantity: 3, sale_price: "10000", price_source: "normal", purchase_price: "7000",
      ...fixtureStock(kerupukId, isSaleQa ? trx026Id : trx025Id),
      discount: null, gross_sales: "30000", item_discount: "0",
      allocated_transaction_discount: "3000", net_sales: "27000", cost_of_goods: "21000", profit: "6000",
    },
  ],
  totals: {
    gross_sales: "100000", item_discount: "5000", after_item_discounts: "95000", transaction_discount: "9500",
    net_sales: "85500", cost_of_goods: "76000", profit: "9500",
  },
};

function plainSale(
  id: string, number: string, itemId: string, created_at: string, revision: number, quantity: number,
  net_sales: string, cost_of_goods: string, profit: string,
): SaleDetail {
  const money = { gross_sales: net_sales, item_discount: "0", net_sales, cost_of_goods, profit };
  return {
    ...saleDefaults, id, number, buyer: directBuyer, revision, created_at, transaction_date: created_at.slice(0, 10),
    items: [{
      id: itemId, product_id: keripikId, name: "Keripik Pisang", sku: "SON-014", unit: "pak", quantity,
      sale_price: "16500", price_source: "normal", purchase_price: "12500", discount: null,
      ...fixtureStock(keripikId, id), ...money, allocated_transaction_discount: "0",
    }],
    discount: null,
    totals: { ...money, after_item_discounts: net_sales, transaction_discount: "0" },
  };
}

const sales = [
  discountedSale,
  {
    ...discountedSale, id: trx026Id, number: "TRX-026", transaction_date: "2026-06-25",
    created_at: "2026-06-25T13:00:00+07:00", buyer: directBuyer, discount: { type: "rp", value: "39000" },
    items: [
      {
        ...discountedSale.items[0], id: "049f65af-9315-4f32-a964-af6e887d0261", ...fixtureStock(basrengId, trx026Id),
        discount: { type: "rp", value: "60000" }, item_discount: "60000",
        allocated_transaction_discount: "9750", net_sales: "250", profit: "-54750",
      },
      {
        ...discountedSale.items[1], id: "049f65af-9315-4f32-a964-af6e887d0262", ...fixtureStock(kerupukId, trx026Id),
        allocated_transaction_discount: "29250", net_sales: "750", profit: "-20250",
      },
    ],
    totals: {
      gross_sales: "100000", item_discount: "60000", after_item_discounts: "40000", transaction_discount: "39000",
      net_sales: "1000", cost_of_goods: "76000", profit: "-75000",
    },
  },
  plainSale("8c36ba0d-d5d5-4b55-b80f-ff601bf47024", "TRX-024", "049f65af-9315-4f32-a964-af6e887d0024",
    "2026-06-28T14:40:00+07:00", 2, 4, "66000", "50000", "16000"),
  plainSale("8c36ba0d-d5d5-4b55-b80f-ff601bf47019", "TRX-019", "049f65af-9315-4f32-a964-af6e887d0019",
    "2026-06-23T10:20:00+07:00", 1, 8, "132000", "100000", "32000"),
] satisfies SaleDetail[];

function allTransactions(): TransactionDetail[] {
  const latest = new Map(getCorrectionRecords().map(record => [record.result.transaction.id, record.result.transaction]));
  const fixtures = isSaleQa ? sales.filter(sale => sale.number !== "TRX-025") : sales;
  return [...fixtures, ...getSaleWrites().map(({ detail }) => detail), ...getInventoryTransactions()]
    .map(transaction => latest.get(transaction.id) ?? transaction);
}

export function getNextSaleNumber() {
  const used = new Set(allTransactions().filter(transaction => transaction.type === "penjualan").map(transaction => transaction.number));
  let sequence = isSaleQa ? 25 : 27;
  while (used.has(`TRX-${String(sequence).padStart(3, "0")}`)) sequence += 1;
  return `TRX-${String(sequence).padStart(3, "0")}`;
}

function isInPeriod(date: string, { from, to }: Pick<TransactionQuery, "from" | "to">) {
  return !from || !to || (date >= from && date <= to);
}

function newestFirst(a: TransactionDetail | TransactionRow, b: TransactionDetail | TransactionRow) {
  return b.transaction_date.localeCompare(a.transaction_date)
    || Date.parse(b.created_at) - Date.parse(a.created_at) || a.id.localeCompare(b.id);
}

export function getSalesForPeriod(period: { from: string; to: string }) {
  return allTransactions()
    .filter((transaction): transaction is SaleDetail => transaction.type === "penjualan" && isInPeriod(transaction.transaction_date, period))
    .sort(newestFirst);
}

function matchedQuantity(transaction: TransactionDetail, item: TransactionDetail["items"][number]) {
  if (transaction.type === "penjualan") return -item.quantity;
  if (transaction.type === "penyesuaian_stok") return item.stock_change.after - item.stock_change.before;
  return item.quantity;
}

function positiveInteger(value: number | undefined, fallback: number) {
  return value && Number.isSafeInteger(value) && value > 0 ? value : fallback;
}

function toTransactionRow(transaction: TransactionDetail, match?: TransactionDetail["items"][number]): TransactionRow {
  const { id, number, type, transaction_date, created_at, buyer, source, items, totals } = transaction;
  return {
    id, number, type, transaction_date, created_at, buyer, source, item_count: items.length,
    product_summary: items.map(({ product_id, name, sku, quantity, unit }) => ({ product_id, name, sku, quantity, unit })),
    net_sales: totals?.net_sales ?? null, matched_quantity: match ? matchedQuantity(transaction, match) : null,
  };
}

export function getRecentDashboardTransactions() {
  return allTransactions().toReversed()
    .filter(transaction => transaction.type === "penjualan" || transaction.type === "barang_masuk")
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .slice(0, 5).map(transaction => toTransactionRow(transaction));
}

export function getTransactions(query: TransactionQuery = {}) {
  const page = positiveInteger(query.page, 1);
  const page_size = Math.min(100, positiveInteger(query.page_size, 20));
  const partnerName = query.partner_name?.trim().toLocaleLowerCase("id-ID");
  const rows: TransactionRow[] = allTransactions().flatMap(transaction => {
    const { type, transaction_date, buyer, items } = transaction;
    if (!isInPeriod(transaction_date, query)) return [];
    if (query.type && type !== query.type) return [];
    if (partnerName && (buyer?.type !== "partner" || !buyer.name.toLocaleLowerCase("id-ID").includes(partnerName))) return [];
    const match = query.product_id ? items.find(item => item.product_id === query.product_id) : null;
    if (query.product_id && !match) return [];

    return [toTransactionRow(transaction, match ?? undefined)];
  });
  rows.sort(newestFirst);
  const offset = (page - 1) * page_size;
  return { data: rows.slice(offset, offset + page_size), page, page_size, total: rows.length };
}

export function getTransaction(id: string): TransactionDetail | null {
  return allTransactions().find(transaction => transaction.id === id) ?? null;
}
