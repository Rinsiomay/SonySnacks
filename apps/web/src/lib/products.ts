import "server-only";

import { createHash, randomUUID } from "node:crypto";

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

interface CreatedProduct {
  product: Product;
  opening_transaction_id: string | null;
}

interface OpeningStock {
  id: string;
  number: string;
  transaction_date: string;
  recorded_by: { id: string; name: string };
  item: TransactionRow["product_summary"][number] & { id: string; purchase_price: string };
  movement: StockMovement;
}

interface ProductWrite {
  result: CreatedProduct;
  opening: OpeningStock | null;
  key: string;
  fingerprint: string;
  savedAt: number;
}

interface DemoInventory {
  writes: ProductWrite[];
  uploads: Map<string, { url: string; expiresAt: number }>;
  lastUsed: number;
}

const demoLifetime = 24 * 60 * 60 * 1000;
const processStore = globalThis as typeof globalThis & { sonySnackDemoInventory?: Map<string, DemoInventory> };
// Next compiles actions and pages separately. Keep the local demo store shared within the process.
const demoInventories = (processStore.sonySnackDemoInventory ??= new Map<string, DemoInventory>());

function demoInventory(sessionId: string) {
  const now = Date.now();
  for (const [id, demo] of demoInventories) {
    if (now - demo.lastUsed >= demoLifetime) demoInventories.delete(id);
  }
  const demo: DemoInventory = demoInventories.get(sessionId) ?? { writes: [], uploads: new Map(), lastUsed: now };
  demo.lastUsed = now;
  demoInventories.set(sessionId, demo);
  return demo;
}

function savedWrites(sessionId?: string) {
  const demo = sessionId && demoInventories.get(sessionId);
  if (!demo || Date.now() - demo.lastUsed >= demoLifetime) return [];
  demo.lastUsed = Date.now();
  return demo.writes;
}

export function mockProductPhotoUpload(sessionId: string, mime: string, bytes: Buffer) {
  const { uploads } = demoInventory(sessionId);
  const now = Date.now();
  for (const [id, upload] of uploads) {
    if (now >= upload.expiresAt) uploads.delete(id);
  }
  const upload_id = randomUUID();
  const expiresAt = now + demoLifetime;
  uploads.set(upload_id, { url: `data:${mime};base64,${bytes.toString("base64")}`, expiresAt });
  return { upload_id, expires_at: new Date(expiresAt).toISOString() };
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
const businessDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Jakarta" });

function searchName(name: string) {
  return name.trim().toLocaleLowerCase("id-ID");
}

export function getProducts({ q, category, ...pagination }: ProductQuery = {}, sessionId?: string): ProductList {
  const search = q && searchName(q);
  const selectedCategory = category?.trim();
  const rows = [...products, ...savedWrites(sessionId).map(({ result }) => result.product)].filter(product => product.active
    && (!search || searchName(product.name).includes(search))
    && (!selectedCategory || product.category === selectedCategory));
  rows.sort((a, b) => byName.compare(a.name, b.name) || a.id.localeCompare(b.id));

  return { ...paginate(rows, pagination), options: { categories, units } };
}

export function getProduct(id: string, sessionId?: string): Product | null {
  return products.find(product => product.id === id)
    ?? savedWrites(sessionId).find(({ result }) => result.product.id === id)?.result.product
    ?? null;
}

function openingForProduct(id: string, sessionId?: string) {
  return savedWrites(sessionId).find(({ result }) => result.product.id === id)?.opening;
}

export function getProductTransactions(
  { product_id, ...pagination }: Pagination & { product_id: string },
  sessionId?: string,
): PageResult<TransactionRow> {
  const rows = transactions.flatMap(transaction => {
    const item = transaction.product_summary.find(product => product.product_id === product_id);
    if (!item) return [];
    const quantity = transaction.type === "penjualan" ? -item.quantity : item.quantity;
    return [{ ...transaction, matched_quantity: quantity }];
  });
  const opening = openingForProduct(product_id, sessionId);
  if (opening) {
    const { product_id, name, sku, unit, quantity } = opening.item;
    rows.push({
      id: opening.id,
      number: opening.number,
      type: "barang_masuk",
      transaction_date: opening.transaction_date,
      created_at: opening.movement.created_at,
      item_count: 1,
      product_summary: [{ product_id, name, sku, unit, quantity }],
      buyer: null,
      source: "opening_stock",
      net_sales: null,
      matched_quantity: quantity,
    });
  }
  rows.sort((a, b) => b.transaction_date.localeCompare(a.transaction_date)
    || Date.parse(b.created_at) - Date.parse(a.created_at) || a.id.localeCompare(b.id));

  return paginate(rows, pagination);
}

export function getProductStockMovements(id: string, pagination: Pagination = {}, sessionId?: string): PageResult<StockMovement> {
  const opening = openingForProduct(id, sessionId);
  const fixture = Object.hasOwn(movementsByProduct, id) ? movementsByProduct[id] : [];
  const rows = opening ? [opening.movement] : fixture;
  const sorted = rows.toSorted((a, b) => {
    const aSequence = BigInt(a.sequence);
    const bSequence = BigInt(b.sequence);
    return aSequence > bSequence ? -1 : aSequence < bSequence ? 1 : a.movement_id.localeCompare(b.movement_id);
  });

  return paginate(sorted, pagination);
}

function openingStock(product: Product, sequence: number, admin: OpeningStock["recorded_by"]): OpeningStock {
  const id = randomUUID();
  const number = `BM-${String(sequence).padStart(3, "0")}`;
  return {
    id,
    number,
    transaction_date: businessDate.format(new Date(product.updated_at)),
    recorded_by: admin,
    item: { ...productItem(product, product.stock), id: randomUUID(), purchase_price: product.purchase_price },
    movement: {
      movement_id: randomUUID(),
      sequence: String(sequence),
      transaction_id: id,
      transaction_number: number,
      correction_id: null,
      direction: "in",
      quantity: product.stock,
      stock_before: 0,
      stock_after: product.stock,
      created_at: product.updated_at,
    },
  };
}

export function createProduct(input: CreateProductInput, sessionId: string, key: string, admin: OpeningStock["recorded_by"]) {
  const demo = demoInventory(sessionId);
  const now = Date.now();
  const name = input.name.trim();
  const fingerprint = createHash("sha256").update(JSON.stringify({ ...input, name })).digest("hex");
  const replay = demo.writes.find(write => write.key === key && now - write.savedAt < demoLifetime);
  if (replay) {
    return replay.fingerprint === fingerprint ? replay.result : { code: "IDEMPOTENCY_KEY_REUSED" as const };
  }
  const normalized = searchName(name);
  if (products.some(product => searchName(product.name) === normalized)
    || demo.writes.some(({ result }) => searchName(result.product.name) === normalized)) {
    return { code: "DUPLICATE_NAME" as const };
  }
  const photo = input.photo_upload_id && demo.uploads.get(input.photo_upload_id);
  if (input.photo_upload_id && (!photo || photo.expiresAt <= now)) {
    return { code: "VALIDATION_ERROR" as const };
  }

  const sequence = 109 + demo.writes.length;
  const product: Product = {
    id: randomUUID(),
    sku: `SON-${String(sequence).padStart(3, "0")}`,
    name,
    category: input.category,
    description: input.description ?? null,
    photo_url: photo ? photo.url : null,
    unit: input.unit,
    stock: input.opening_stock,
    purchase_price: input.purchase_price,
    normal_sale_price: input.normal_sale_price ?? null,
    active: true,
    updated_at: new Date(now).toISOString(),
  };
  const opening = product.stock > 0 ? openingStock(product, sequence, admin) : null;
  const result = { product, opening_transaction_id: opening?.id ?? null };
  demo.writes.push({ key, fingerprint, savedAt: now, result, opening });
  if (input.photo_upload_id) demo.uploads.delete(input.photo_upload_id);
  return result;
}
