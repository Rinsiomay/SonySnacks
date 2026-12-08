import "server-only";

import type { CorrectionRecord } from "./transaction-corrections";

import { createHash, randomUUID } from "node:crypto";

import type { SaleDetail, TransactionRow } from "./transactions";
import { parseProductPrice } from "./product-price";
import { isSaleQa, saleQaBasrengId, saleQaKerupukId } from "./sales-qa";
import { isReceiptDate, isReceiptQuantity, maxStock } from "./stock-receipt-input";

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

export const stockAdjustmentReasons = ["selisih_hitung_fisik", "pecah_kemasan", "rusak", "kedaluwarsa"] as const;
export type StockAdjustmentReason = (typeof stockAdjustmentReasons)[number];

export interface StockAdjustmentInput {
  counted_stock: number;
  reason: StockAdjustmentReason;
  expected_stock_before: number;
  note?: string;
}

type StockChange = { before: number; after: number };

interface StockTransactionDetail {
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
  product_id: string;
  quantity: number;
  transaction_date: string;
  note?: string;
}

export interface StockReceiptDetail extends StockTransactionDetail {
  type: "barang_masuk";
  source: "pabrik";
}

export type InventoryTransactionDetail = StockReceiptDetail | StockAdjustmentDetail
  | (Omit<StockReceiptDetail, "source"> & { source: "opening_stock" });

interface StockWrite<Detail extends StockTransactionDetail> {
  detail: Detail;
  movement: StockMovement;
  key: string;
  fingerprint: string;
  savedAt: number;
}

interface SaleWrite {
  detail: SaleDetail;
  key: string;
  fingerprint: string;
  savedAt: number;
  ledger: { productId: string; movement: StockMovement }[];
}

interface DemoInventory {
  products: Map<string, Product>;
  options: Record<ProductOptionKind, Set<string>>;
  productWrites: ProductWrite[];
  adjustments: StockWrite<StockAdjustmentDetail>[];
  receipts?: StockWrite<StockReceiptDetail>[];
  corrections?: CorrectionRecord[];
  sales?: SaleWrite[];
  nextMovementSequence: number;
}

const demoLifetime = 24 * 60 * 60 * 1000;
type PhotoUpload = { url: string; expiresAt: number };
const processStore = globalThis as typeof globalThis & {
  sonySnackFs10Inventory?: DemoInventory;
  sonySnackTemporaryProductPhotos?: Map<string, Map<string, PhotoUpload>>;
};

const sessionUploads = (processStore.sonySnackTemporaryProductPhotos ??= new Map<string, Map<string, PhotoUpload>>());

export function mockProductPhotoUpload(sessionId: string, mime: string, bytes: Buffer) {
  const now = Date.now();
  for (const [owner, ownedUploads] of sessionUploads) {
    for (const [id, upload] of ownedUploads) {
      if (now >= upload.expiresAt) ownedUploads.delete(id);
    }
    if (ownedUploads.size === 0) sessionUploads.delete(owner);
  }
  const uploads = sessionUploads.get(sessionId) ?? new Map<string, PhotoUpload>();
  const upload_id = randomUUID();
  const expiresAt = now + demoLifetime;
  uploads.set(upload_id, { url: `data:${mime};base64,${bytes.toString("base64")}`, expiresAt });
  sessionUploads.set(sessionId, uploads);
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
    id: "de305d54-75b4-431b-adb2-eb6b9e546014",
    sku: "SON-047", name: "Basreng", category: "Keripik", description: null, photo_url: null,
    unit: "bal", stock: isSaleQa ? 12 : 51, purchase_price: "11000", normal_sale_price: isSaleQa ? "15000" : "14000",
    active: true, updated_at: "2026-06-30T14:15:00+07:00",
  },
  {
    id: "2cf4f7e4-ff2e-4d6f-83bc-55a10144c1b1",
    sku: "SON-052", name: "Kerupuk", category: "Keripik", description: null, photo_url: null,
    unit: "bal", stock: isSaleQa ? 8 : 27, purchase_price: "7000", normal_sale_price: "10000",
    active: true, updated_at: "2026-06-30T14:15:00+07:00",
  },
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

// Next compiles actions and pages separately. Share one inventory for the demo account within the process.
const inventory: DemoInventory = (processStore.sonySnackFs10Inventory ??= {
  products: new Map(products.map(product => [product.id, product])),
  options: { category: new Set(products.map(product => product.category)), unit: new Set(["pak", "toples", "bal"]) },
  productWrites: [],
  adjustments: [],
  nextMovementSequence: 111,
});
const receipts = (inventory.receipts ??= []);
const corrections = (inventory.corrections ??= []);
const sales = (inventory.sales ??= []);

export function getSaleWrites(): readonly SaleWrite[] {
  return sales;
}

export function recordSale(write: Omit<SaleWrite, "ledger">) {
  const { detail } = write;
  const entries = detail.items.map((item, index) => {
    const product = inventory.products.get(item.product_id)!;
    const movement: StockMovement = {
      movement_id: randomUUID(), sequence: String(inventory.nextMovementSequence + index),
      transaction_id: detail.id, transaction_number: detail.number, correction_id: null,
      direction: "out", quantity: item.quantity, stock_before: item.stock_change.before,
      stock_after: item.stock_change.after, created_at: detail.created_at,
    };
    return { product: { ...product, stock: movement.stock_after, updated_at: detail.created_at }, movement };
  });
  const ledger = entries.map(({ product, movement }) => ({ productId: product.id, movement }));
  for (const { product } of entries) inventory.products.set(product.id, product);
  inventory.nextMovementSequence += ledger.length;
  sales.push({ ...write, ledger });
}

export function getCorrectionRecords(): readonly CorrectionRecord[] {
  return corrections;
}

export function recordTransactionCorrection(record: Omit<CorrectionRecord, "ledger">) {
  const { correction_id, transaction, changes } = record.result;
  const created_at = new Date(record.savedAt).toISOString();
  const writes = changes.filter(change => change.stock_delta !== 0).map((change, index) => {
    const product = inventory.products.get(change.product_id)!;
    const movement: StockMovement = {
      movement_id: randomUUID(), sequence: String(inventory.nextMovementSequence + index),
      transaction_id: transaction.id, transaction_number: transaction.number, correction_id,
      direction: change.stock_delta > 0 ? "in" : "out", quantity: Math.abs(change.stock_delta),
      stock_before: change.stock_before, stock_after: change.stock_after, created_at,
    };
    return { product: { ...product, stock: change.stock_after, updated_at: created_at }, movement };
  });
  for (const { product } of writes) inventory.products.set(product.id, product);
  inventory.nextMovementSequence += writes.length;
  corrections.push({ ...record, ledger: writes.map(({ product, movement }) => ({ productId: product.id, movement })) });
}

function productItem({ id, name, sku, unit }: Product, quantity: number): TransactionRow["product_summary"][number] {
  return { product_id: id, name, sku, quantity, unit };
}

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
  "de305d54-75b4-431b-adb2-eb6b9e546014": [{
    movement_id: "0e62456a-e9ff-4617-8c43-ba851aed0009", sequence: "109",
    transaction_id: "8c36ba0d-d5d5-4b55-b80f-ff601bf47025", transaction_number: "TRX-025",
    correction_id: null, direction: "out", quantity: 5,
    stock_before: 56, stock_after: 51, created_at: "2026-06-30T14:15:00+07:00",
  }, {
    movement_id: "0e62456a-e9ff-4617-8c43-ba851aed0011", sequence: "101",
    transaction_id: "8c36ba0d-d5d5-4b55-b80f-ff601bf47026", transaction_number: "TRX-026",
    correction_id: null, direction: "out", quantity: 5,
    stock_before: 61, stock_after: 56, created_at: "2026-06-25T13:00:00+07:00",
  }],
  "2cf4f7e4-ff2e-4d6f-83bc-55a10144c1b1": [{
    movement_id: "0e62456a-e9ff-4617-8c43-ba851aed0010", sequence: "110",
    transaction_id: "8c36ba0d-d5d5-4b55-b80f-ff601bf47025", transaction_number: "TRX-025",
    correction_id: null, direction: "out", quantity: 3,
    stock_before: 30, stock_after: 27, created_at: "2026-06-30T14:15:00+07:00",
  }, {
    movement_id: "0e62456a-e9ff-4617-8c43-ba851aed0012", sequence: "102",
    transaction_id: "8c36ba0d-d5d5-4b55-b80f-ff601bf47026", transaction_number: "TRX-026",
    correction_id: null, direction: "out", quantity: 3,
    stock_before: 33, stock_after: 30, created_at: "2026-06-25T13:00:00+07:00",
  }],
};

export function getFixtureStockMovements(productId: string): readonly StockMovement[] {
  const rows = Object.hasOwn(movementsByProduct, productId) ? movementsByProduct[productId] : [];
  if (!isSaleQa || (productId !== saleQaBasrengId && productId !== saleQaKerupukId)) return rows;
  const after = productId === saleQaBasrengId ? 12 : 8;
  return rows.filter(row => row.transaction_number !== "TRX-025")
    .map(row => ({ ...row, stock_before: after + row.quantity, stock_after: after }));
}

function inboundDetail(
  item: OpeningStock["item"], movement: StockMovement, source: StockReceiptDetail["source"] | "opening_stock",
  recorded_by: OpeningStock["recorded_by"], transaction_date: string,
): InventoryTransactionDetail {
  const stock_change = { before: movement.stock_before, after: movement.stock_after };
  return {
    id: movement.transaction_id, number: movement.transaction_number, type: "barang_masuk", transaction_date,
    created_at: movement.created_at, recorded_by, revision: 1, buyer: null, source, channel: "dashboard",
    note: null, items: [{ ...item, stock_change, original_stock_change: stock_change }], discount: null, totals: null,
  };
}

const stockFixtureAdmin = { id: "99caa225-cb9c-4cc8-acb7-f73603520a01", name: "Admin gudang" };
const seededInbound = [
  { product: keripik, number: "BM-018", id: "049f65af-9315-4f32-a964-af6e887d0018", source: "pabrik" },
  { product: makaroni, number: "BM-012", id: "049f65af-9315-4f32-a964-af6e887d0012", source: "opening_stock" },
] as const;

const inboundFixtures = seededInbound.map(({ product, number, id, source }) => {
  const movement = movementsByProduct[product.id].find(row => row.transaction_number === number)!;
  return inboundDetail(
    { ...productItem(product, movement.quantity), id, purchase_price: product.purchase_price },
    movement, source, stockFixtureAdmin, movement.created_at.slice(0, 10),
  );
});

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

export function getInventoryBusinessDate() {
  return businessDate.format(new Date());
}

function searchName(name: string) {
  return name.trim().toLocaleLowerCase("id-ID");
}

function optionNames(kind: ProductOptionKind) {
  return Array.from(inventory.options[kind]).sort((a, b) => byName.compare(a, b));
}

function productCount(kind: ProductOptionKind, name: string) {
  let count = 0;
  for (const product of inventory.products.values()) {
    if (product[kind] === name) count += 1;
  }
  return count;
}

export function getProductOptions(kind: ProductOptionKind): ProductOption[] {
  return optionNames(kind).map(name => ({ name, product_count: productCount(kind, name) }));
}

function optionNameExists(kind: ProductOptionKind, name: string, except?: string) {
  const normalized = searchName(name);
  return Array.from(inventory.options[kind]).some(option => option !== except && searchName(option) === normalized);
}

export function createProductOption(kind: ProductOptionKind, input: string) {
  const name = input.trim();
  if (!name) return { code: "VALIDATION_ERROR" as const };
  if (optionNameExists(kind, name)) return { code: "DUPLICATE_NAME" as const };
  inventory.options[kind].add(name);
  return { name };
}

export function renameProductOption(kind: ProductOptionKind, from: string, input: string) {
  if (!inventory.options[kind].has(from)) return { code: "NOT_FOUND" as const };
  if (productCount(kind, from) > 0) return { code: "OPTION_IN_USE" as const };
  const name = input.trim();
  if (!name) return { code: "VALIDATION_ERROR" as const };
  if (optionNameExists(kind, name, from)) return { code: "DUPLICATE_NAME" as const };
  inventory.options[kind].delete(from);
  inventory.options[kind].add(name);
  return { name };
}

export function deleteProductOption(kind: ProductOptionKind, name: string) {
  if (!inventory.options[kind].has(name)) return { code: "NOT_FOUND" as const };
  if (productCount(kind, name) > 0) return { code: "OPTION_IN_USE" as const };
  inventory.options[kind].delete(name);
}

export function getProducts({ q, category, ...pagination }: ProductQuery = {}): ProductList {
  const search = q && searchName(q);
  const selectedCategory = category?.trim();
  const rows = getActiveProducts().filter(product => (!search || searchName(product.name).includes(search))
    && (!selectedCategory || product.category === selectedCategory));

  return { ...paginate(rows, pagination), options: { categories: optionNames("category"), units: optionNames("unit") } };
}

export function getActiveProducts() {
  return Array.from(inventory.products.values()).filter(product => product.active)
    .sort((a, b) => byName.compare(a.name, b.name) || a.id.localeCompare(b.id));
}

export function getProduct(id: string): Product | null {
  return inventory.products.get(id) ?? null;
}

function openingForProduct(id: string) {
  return inventory.productWrites.find(({ result }) => result.product.id === id)?.opening;
}

export function getInventoryTransactions(): InventoryTransactionDetail[] {
  return [
    ...inboundFixtures,
    ...inventory.productWrites.flatMap(({ opening }) => opening
      ? [inboundDetail(opening.item, opening.movement, "opening_stock", opening.recorded_by, opening.transaction_date)]
      : []),
    ...receipts.map(({ detail }) => detail),
    ...inventory.adjustments.map(({ detail }) => detail),
  ];
}

export function getProductStockMovements(id: string, pagination: Pagination = {}): PageResult<StockMovement> {
  const opening = openingForProduct(id);
  const fixture = getFixtureStockMovements(id);
  const recent = [...inventory.adjustments, ...receipts]
    .flatMap(({ detail, movement }) => detail.items[0].product_id === id ? [movement] : []);
  const corrected = corrections.flatMap(({ ledger }) => ledger.flatMap(entry => entry.productId === id ? [entry.movement] : []));
  const sold = sales.flatMap(({ ledger }) => ledger.flatMap(entry => entry.productId === id ? [entry.movement] : []));
  const rows = [...(opening ? [opening.movement] : fixture), ...recent, ...sold, ...corrected];
  const sorted = rows.toSorted((a, b) => {
    const aSequence = BigInt(a.sequence);
    const bSequence = BigInt(b.sequence);
    return aSequence > bSequence ? -1 : aSequence < bSequence ? 1 : a.movement_id.localeCompare(b.movement_id);
  });

  return paginate(sorted, pagination);
}

export function getStockAdjustment(id: string): StockAdjustmentDetail | null {
  return inventory.adjustments.find(({ detail }) => detail.id === id)?.detail ?? null;
}

export function getStockReceipt(id: string): StockReceiptDetail | null {
  const detail = receipts.find(write => write.detail.id === id)?.detail;
  return detail ? latestReceipt(detail) : null;
}

function latestReceipt(detail: StockReceiptDetail): StockReceiptDetail {
  const updated = corrections.findLast(record => record.result.transaction.id === detail.id)?.result.transaction;
  return updated?.type === "barang_masuk" && updated.source === "pabrik" ? updated : detail;
}

function receiptNumber(sequence: number) {
  return "BM-" + String(sequence).padStart(3, "0");
}

function openingStock(product: Product, sequence: number, admin: OpeningStock["recorded_by"]): OpeningStock {
  const id = randomUUID();
  const number = receiptNumber(sequence);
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
  const now = Date.now();
  const name = input.name.trim();
  const fingerprint = createHash("sha256").update(JSON.stringify({ ...input, name })).digest("hex");
  const replay = inventory.productWrites.find(write => write.key === key && now - write.savedAt < demoLifetime);
  if (replay) {
    return replay.fingerprint === fingerprint ? replay.result : { code: "IDEMPOTENCY_KEY_REUSED" as const };
  }
  const normalized = searchName(name);
  if (Array.from(inventory.products.values()).some(product => searchName(product.name) === normalized)) {
    return { code: "DUPLICATE_NAME" as const };
  }
  for (const kind of ["category", "unit"] as const) {
    if (!inventory.options[kind].has(input[kind])) return { code: "VALIDATION_ERROR" as const, field: kind };
  }
  const uploads = sessionUploads.get(sessionId);
  const photo = input.photo_upload_id && uploads?.get(input.photo_upload_id);
  if (input.photo_upload_id && (!photo || photo.expiresAt <= now)) {
    return { code: "VALIDATION_ERROR" as const };
  }

  const skuNumber = 109 + inventory.productWrites.length;
  const product: Product = {
    id: randomUUID(),
    sku: `SON-${String(skuNumber).padStart(3, "0")}`,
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
  const opening = product.stock > 0 ? openingStock(product, inventory.nextMovementSequence++, admin) : null;
  const result = { product, opening_transaction_id: opening?.id ?? null };
  inventory.products.set(product.id, product);
  inventory.productWrites.push({ key, fingerprint, savedAt: now, result, opening });
  if (input.photo_upload_id && uploads) {
    uploads.delete(input.photo_upload_id);
    if (uploads.size === 0) sessionUploads.delete(sessionId);
  }
  return result;
}

export function updateProduct(id: string, input: UpdateProductInput, sessionId: string) {
  const current = getProduct(id);
  if (!current) return { code: "NOT_FOUND" as const };
  const { name, category, description, purchase_price, normal_sale_price, photo_upload_id } = input;
  const patch: Partial<Product> = {};
  const invalid = (field: keyof UpdateProductInput) => ({ code: "VALIDATION_ERROR" as const, field });

  if (name !== undefined) {
    if (typeof name !== "string" || !name.trim()) return invalid("name");
    const normalized = searchName(name);
    for (const product of inventory.products.values()) {
      if (product.id !== id && searchName(product.name) === normalized) return { code: "DUPLICATE_NAME" as const };
    }
    patch.name = name.trim();
  }
  if (category !== undefined) {
    if (!inventory.options.category.has(category)) return invalid("category");
    patch.category = category;
  }
  if (description !== undefined) {
    if (description !== null && typeof description !== "string") return invalid("description");
    patch.description = description?.trim() || null;
  }
  for (const field of ["purchase_price", "normal_sale_price"] as const) {
    const price = field === "purchase_price" ? purchase_price : normal_sale_price;
    if (price === undefined) continue;
    if (field === "normal_sale_price" && price === null) {
      patch.normal_sale_price = null;
    } else if (typeof price === "string" && parseProductPrice(price) === price) {
      patch[field] = price;
    } else {
      return invalid(field);
    }
  }

  const now = Date.now();
  const uploads = sessionUploads.get(sessionId);
  if (photo_upload_id === null) {
    patch.photo_url = null;
  } else if (photo_upload_id !== undefined) {
    const photo = uploads?.get(photo_upload_id);
    if (!photo || photo.expiresAt <= now) return invalid("photo_upload_id");
    patch.photo_url = photo.url;
  }

  if (Object.keys(patch).length === 0) return { product: current };
  const product = { ...current, ...patch, updated_at: new Date(now).toISOString() };
  inventory.products.set(id, product);
  if (photo_upload_id && uploads) {
    uploads.delete(photo_upload_id);
    if (uploads.size === 0) sessionUploads.delete(sessionId);
  }
  return { product };
}

export function saveStockReceipt(input: StockReceiptInput, key: string, admin: OpeningStock["recorded_by"]) {
  const now = Date.now();
  if (!input || typeof input.product_id !== "string" || typeof input.transaction_date !== "string"
    || !isReceiptQuantity(input.quantity) || !isReceiptDate(input.transaction_date, businessDate.format(new Date(now)))
    || (input.note !== undefined && typeof input.note !== "string")) {
    return { code: "VALIDATION_ERROR" as const };
  }
  const { product_id, quantity, transaction_date } = input;
  const note = input.note?.trim() || null;
  const fingerprint = createHash("sha256").update(JSON.stringify([product_id, quantity, transaction_date, note])).digest("hex");
  const replay = receipts.find(write => write.key === key && write.detail.recorded_by.id === admin.id
    && now - write.savedAt < demoLifetime);
  if (replay) return replay.fingerprint === fingerprint ? replay.detail : { code: "IDEMPOTENCY_KEY_REUSED" as const };

  const product = getProduct(product_id);
  if (!product?.active) return { code: "NOT_FOUND" as const };
  const stock_change = { before: product.stock, after: product.stock + quantity };
  if (stock_change.after > maxStock) return { code: "STOCK_LIMIT_EXCEEDED" as const };

  const sequence = inventory.nextMovementSequence;
  const id = randomUUID();
  const number = receiptNumber(sequence);
  const created_at = new Date(now).toISOString();
  const detail: StockReceiptDetail = {
    id, number, type: "barang_masuk", transaction_date, created_at, recorded_by: admin, revision: 1,
    buyer: null, source: "pabrik", channel: "dashboard", note, discount: null, totals: null,
    items: [{
      id: randomUUID(), ...productItem(product, quantity), purchase_price: product.purchase_price,
      stock_change, original_stock_change: stock_change,
    }],
  };
  const movement: StockMovement = {
    movement_id: randomUUID(), sequence: String(sequence), transaction_id: id, transaction_number: number, correction_id: null,
    direction: "in", quantity, stock_before: stock_change.before, stock_after: stock_change.after, created_at,
  };
  receipts.push({ detail, movement, key, fingerprint, savedAt: now });
  inventory.products.set(product_id, { ...product, stock: stock_change.after, updated_at: created_at });
  inventory.nextMovementSequence += 1;
  return detail;
}

export function saveStockAdjustment(
  productId: string, input: StockAdjustmentInput, key: string, admin: OpeningStock["recorded_by"],
) {
  const now = Date.now();
  const { expected_stock_before, counted_stock, reason, note } = input;
  if (![counted_stock, expected_stock_before].every(stock => Number.isInteger(stock) && stock >= 0 && stock <= 2147483647)
    || !stockAdjustmentReasons.includes(reason)) {
    return { code: "VALIDATION_ERROR" as const };
  }
  const fingerprint = createHash("sha256").update(JSON.stringify([expected_stock_before, counted_stock, reason, note ?? null])).digest("hex");
  const replay = inventory.adjustments.find(write => write.key === key && write.detail.recorded_by.id === admin.id
    && write.detail.items[0].product_id === productId && now - write.savedAt < demoLifetime);
  if (replay) return replay.fingerprint === fingerprint ? replay.detail : { code: "IDEMPOTENCY_KEY_REUSED" as const };

  const product = getProduct(productId);
  if (!product?.active) return { code: "NOT_FOUND" as const };
  if (product.stock !== expected_stock_before) return { code: "PREVIEW_CHANGED" as const, stock: product.stock };
  if (product.stock === counted_stock) return { code: "NO_CHANGES" as const };

  const sequence = inventory.nextMovementSequence;
  const id = randomUUID();
  const number = `PS-${String(inventory.adjustments.length + 1).padStart(3, "0")}`;
  const created_at = new Date(now).toISOString();
  const stock_change = { before: product.stock, after: counted_stock };
  const delta = counted_stock - product.stock;
  const quantity = Math.abs(delta);
  const detail: StockAdjustmentDetail = {
    id, number, type: "penyesuaian_stok",
    transaction_date: businessDate.format(new Date(now)),
    created_at, recorded_by: admin, revision: 1,
    buyer: null, source: null, channel: "dashboard",
    note: note ?? null, adjustment_reason: reason, discount: null, totals: null,
    items: [{
      id: randomUUID(), ...productItem(product, quantity), purchase_price: product.purchase_price,
      stock_change, original_stock_change: stock_change,
    }],
  };
  const movement: StockMovement = {
    movement_id: randomUUID(), sequence: String(sequence), transaction_id: id, transaction_number: number, correction_id: null,
    direction: delta > 0 ? "in" : "out", quantity, stock_before: stock_change.before, stock_after: stock_change.after, created_at,
  };

  inventory.adjustments.push({ detail, movement, key, fingerprint, savedAt: now });
  inventory.products.set(product.id, { ...product, stock: counted_stock, updated_at: created_at });
  inventory.nextMovementSequence += 1;
  return detail;
}
