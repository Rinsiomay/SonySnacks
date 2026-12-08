import "server-only";

import { randomUUID } from "node:crypto";
import { getCorrectionRecords, getProduct, recordTransactionCorrection, type StockMovement } from "./products";
import { maxStock } from "./stock-receipt-input";
import { getTransaction, type SaleDetail, type SaleItem, type TransactionDetail } from "./transactions";

export type CorrectableTransaction = Exclude<TransactionDetail, { type: "penyesuaian_stok" }>;
type Admin = CorrectableTransaction["recorded_by"];
type NominalDiscount = { type: "rp"; value: string };
type Discount = SaleDetail["discount"];

export interface CorrectionDraft {
  revision: number;
  items: { item_id: string; quantity: number; discount?: NominalDiscount }[];
  discount?: NominalDiscount;
}

interface CorrectionChange {
  item_id: string;
  product_id: string;
  quantity_before: number;
  quantity_after: number;
  stock_delta: number;
  stock_before: number;
  stock_after: number;
}

export interface CorrectionPreview {
  preview_token: string;
  expires_at: string;
  revision: number;
  changes: CorrectionChange[];
  totals_before: SaleDetail["totals"] | null;
  totals_after: SaleDetail["totals"] | null;
  items_before?: SaleItem[];
  items_after?: SaleItem[];
}

export interface CorrectionResult {
  correction_id: string;
  changes: CorrectionChange[];
  transaction: CorrectableTransaction;
}

export interface CorrectionRecord {
  before: CorrectableTransaction;
  result: CorrectionResult;
  admin: Admin;
  key: string;
  fingerprint: string;
  savedAt: number;
  ledger: { productId: string; movement: StockMovement }[];
}

export interface CorrectionError {
  code: "VALIDATION_ERROR" | "NO_CHANGES" | "NOT_FOUND" | "DISCOUNT_EXCEEDS_BASE" | "DISCOUNT_NOT_ALLOWED"
    | "STOCK_INSUFFICIENT" | "PREVIEW_CHANGED" | "PREVIEW_EXPIRED" | "REVISION_CONFLICT" | "IDEMPOTENCY_KEY_REUSED";
  errors?: { path: string; message: string; max_discount?: string }[];
  transaction?: CorrectableTransaction;
}

const previewLifetime = 10 * 60 * 1000;
const replayLifetime = 24 * 60 * 60 * 1000;
const zero = BigInt(0);
const percentScale = BigInt(10000);
type StoredPreview = { admin: string; transaction: string; draft: string; impact: string; expires: number };
const processStore = globalThis as typeof globalThis & { sonySnackCorrectionPreviews?: Map<string, StoredPreview> };
const previews = (processStore.sonySnackCorrectionPreviews ??= new Map());

function validDiscount(discount: NominalDiscount | undefined) {
  return discount === undefined || (discount?.type === "rp" && typeof discount.value === "string" && /^\d{1,19}$/.test(discount.value));
}

function validDraft(draft: CorrectionDraft) {
  return draft && Number.isSafeInteger(draft.revision) && draft.revision > 0 && validDiscount(draft.discount)
    && Array.isArray(draft.items) && draft.items.every(item => item && typeof item.item_id === "string"
      && Number.isInteger(item.quantity) && item.quantity > 0 && item.quantity <= maxStock && validDiscount(item.discount));
}

function normalizeDraft(draft: CorrectionDraft) {
  return JSON.stringify([draft.revision, draft.discount && BigInt(draft.discount.value).toString(),
    draft.items.map(item => [item.item_id, item.quantity, item.discount && BigInt(item.discount.value).toString()])
      .toSorted((a, b) => String(a[0]).localeCompare(String(b[0])))]);
}

function discountAmount(discount: Discount, base: bigint) {
  if (!discount) return zero;
  if (discount.type === "rp") return BigInt(discount.value);
  const [whole, fraction = ""] = discount.value.split(".");
  const basisPoints = BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, "0"));
  return (base * basisPoints + BigInt(5000)) / percentScale;
}

function resolveDiscount(original: Discount, update: NominalDiscount | undefined, base: bigint, path: string)
  : { discount: Discount; amount: bigint } | CorrectionError {
  const originalAmount = discountAmount(original, base);
  if (update && (original?.type !== "rp" || originalAmount <= base)) {
    return { code: "DISCOUNT_NOT_ALLOWED", errors: [{ path, message: "Potongan ini masih sesuai dengan dasar perhitungan." }] };
  }
  const discount = update ? { ...update, value: BigInt(update.value).toString() } : original;
  const amount = update ? discountAmount(discount, base) : originalAmount;
  if (amount > base) {
    return { code: "DISCOUNT_EXCEEDS_BASE", errors: [{ path, message: "Potongan melebihi dasar perhitungan.", max_discount: base.toString() }] };
  }
  return { discount, amount };
}

function allocateDiscount(total: bigint, bases: bigint[], items: SaleItem[]) {
  const base = bases.reduce((sum, amount) => sum + amount, zero);
  if (base === zero || total === zero) return bases.map(() => zero);
  const amounts = bases.map(amount => total * amount / base);
  const remainderOrder = bases.map((amount, index) => ({ index, remainder: total * amount % base }))
    .sort((a, b) => a.remainder === b.remainder
      ? items[a.index].product_id.localeCompare(items[b.index].product_id) : a.remainder > b.remainder ? -1 : 1);
  const remaining = Number(total - amounts.reduce((sum, amount) => sum + amount, zero));
  for (const { index } of remainderOrder.slice(0, remaining)) amounts[index] += BigInt(1);
  return amounts;
}

function correctedSale(sale: SaleDetail, draft: CorrectionDraft, changes: CorrectionChange[]): SaleDetail | CorrectionError {
  const items: SaleItem[] = [];
  const bases: bigint[] = [];
  const errors: NonNullable<CorrectionError["errors"]> = [];
  let gross = zero;
  let itemDiscount = zero;
  let cost = zero;
  for (const item of sale.items) {
    const index = draft.items.findIndex(entry => entry.item_id === item.id);
    const update = draft.items[index];
    const quantity = update?.quantity ?? item.quantity;
    const itemGross = BigInt(quantity) * BigInt(item.sale_price);
    const itemCost = BigInt(quantity) * BigInt(item.purchase_price);
    const resolved = resolveDiscount(item.discount, update?.discount, itemGross, `/items/${index}/discount`);
    if ("code" in resolved) {
      if (resolved.code !== "DISCOUNT_EXCEEDS_BASE") return resolved;
      errors.push(...(resolved.errors ?? []));
      continue;
    }
    const change = changes.find(entry => entry.item_id === item.id);
    items.push({
      ...item, quantity, gross_sales: itemGross.toString(), cost_of_goods: itemCost.toString(),
      discount: resolved.discount, item_discount: resolved.amount.toString(),
      stock_change: change?.stock_delta ? { before: change.stock_before, after: change.stock_after } : item.stock_change,
    });
    gross += itemGross;
    itemDiscount += resolved.amount;
    cost += itemCost;
    bases.push(itemGross - resolved.amount);
  }
  if (errors.length) return { code: "DISCOUNT_EXCEEDS_BASE", errors };
  const base = gross - itemDiscount;
  const resolved = resolveDiscount(sale.discount, draft.discount, base, "/discount");
  if ("code" in resolved) return resolved;
  const allocated = allocateDiscount(resolved.amount, bases, items);
  const net = base - resolved.amount;
  return {
    ...sale, revision: sale.revision + 1, discount: resolved.discount,
    items: items.map((item, index) => {
      const itemNet = bases[index] - allocated[index];
      return { ...item, net_sales: itemNet.toString(), profit: (itemNet - BigInt(item.cost_of_goods)).toString(),
        allocated_transaction_discount: allocated[index].toString() };
    }),
    totals: {
      gross_sales: gross.toString(), item_discount: itemDiscount.toString(), after_item_discounts: base.toString(),
      transaction_discount: resolved.amount.toString(), net_sales: net.toString(),
      cost_of_goods: cost.toString(), profit: (net - cost).toString(),
    },
  };
}

function calculate(id: string, draft: CorrectionDraft): {
  before: CorrectableTransaction; transaction: CorrectableTransaction; changes: CorrectionChange[];
} | CorrectionError {
  const before = getTransaction(id);
  if (!before || before.type === "penyesuaian_stok") return { code: "NOT_FOUND" };
  if (draft.revision !== before.revision) return { code: "REVISION_CONFLICT", transaction: before };
  if (before.type === "barang_masuk" && (draft.discount || draft.items.some(item => item.discount))) {
    return { code: "DISCOUNT_NOT_ALLOWED" };
  }
  const changes: CorrectionChange[] = [];
  const seen = new Set<string>();
  for (const [index, entry] of draft.items.entries()) {
    const original = before.items.find(item => item.id === entry.item_id);
    if (!original || seen.has(entry.item_id)) {
      return { code: "VALIDATION_ERROR", errors: [{ path: `/items/${index}/item_id`, message: "Item transaksi tidak valid." }] };
    }
    seen.add(entry.item_id);
    const delta = (entry.quantity - original.quantity) * (before.type === "penjualan" ? -1 : 1);
    if (delta === 0 && !entry.discount) continue;
    const product = getProduct(original.product_id);
    if (!product) return { code: "NOT_FOUND" };
    const after = product.stock + delta;
    const path = `/items/${index}/quantity`;
    if (after < 0) return { code: "STOCK_INSUFFICIENT", errors: [{ path,
      message: `Stok aktual ${original.name} tersisa ${product.stock} ${original.unit}. Perubahan ${original.quantity} → ${entry.quantity} mengurangi ${-delta} ${original.unit}.`,
    }] };
    if (after > maxStock) return { code: "VALIDATION_ERROR", errors: [{ path, message: `Stok ${original.name} melebihi batas.` }] };
    changes.push({ item_id: original.id, product_id: product.id, quantity_before: original.quantity,
      quantity_after: entry.quantity, stock_delta: delta || 0, stock_before: product.stock, stock_after: after });
  }
  if (!changes.length && !draft.discount) return { code: "NO_CHANGES" };

  if (before.type === "penjualan") {
    const transaction = correctedSale(before, draft, changes);
    if ("code" in transaction) return transaction;
    return { before, transaction, changes };
  }
  const transaction = {
    ...before, revision: before.revision + 1,
    items: before.items.map(item => {
      const change = changes.find(entry => entry.item_id === item.id);
      return change ? { ...item, quantity: change.quantity_after,
        stock_change: { before: change.stock_before, after: change.stock_after } } : item;
    }),
  };
  return { before, transaction, changes };
}

function fingerprintImpact({ changes, transaction }: { changes: CorrectionChange[]; transaction: CorrectableTransaction }) {
  return JSON.stringify([changes.toSorted((a, b) => a.item_id.localeCompare(b.item_id)), transaction]);
}

export function previewTransactionCorrection(id: string, draft: CorrectionDraft, admin: Admin): CorrectionPreview | CorrectionError {
  if (!validDraft(draft)) return { code: "VALIDATION_ERROR" };
  const calculated = calculate(id, draft);
  if ("code" in calculated) return calculated;
  const { before, transaction, changes } = calculated;
  const now = Date.now();
  for (const [token, value] of previews) if (value.expires <= now) previews.delete(token);
  const preview_token = randomUUID();
  const expires = now + previewLifetime;
  previews.set(preview_token, { admin: admin.id, transaction: id, draft: normalizeDraft(draft), impact: fingerprintImpact(calculated), expires });
  return {
    preview_token, expires_at: new Date(expires).toISOString(), revision: before.revision, changes,
    totals_before: before.totals, totals_after: transaction.totals,
    ...(before.type === "penjualan" && transaction.type === "penjualan"
      ? { items_before: before.items, items_after: transaction.items } : {}),
  };
}

export function commitTransactionCorrection(id: string, draft: CorrectionDraft & { preview_token: string }, key: string, admin: Admin)
  : CorrectionResult | CorrectionError {
  if (!validDraft(draft) || typeof draft.preview_token !== "string" || !key) return { code: "VALIDATION_ERROR" };
  const now = Date.now();
  const normalized = normalizeDraft(draft);
  const fingerprint = JSON.stringify([normalized, draft.preview_token]);
  const replay = getCorrectionRecords().findLast(record => record.key === key && record.admin.id === admin.id
    && record.before.id === id && now - record.savedAt < replayLifetime);
  if (replay) return replay.fingerprint === fingerprint ? replay.result : { code: "IDEMPOTENCY_KEY_REUSED" };

  const preview = previews.get(draft.preview_token);
  if (!preview || preview.transaction !== id || preview.admin !== admin.id || preview.expires <= now) return { code: "PREVIEW_EXPIRED" };
  if (preview.draft !== normalized) return { code: "PREVIEW_CHANGED" };
  const calculated = calculate(id, draft);
  if ("code" in calculated) return calculated;
  if (preview.impact !== fingerprintImpact(calculated)) return { code: "PREVIEW_CHANGED" };
  const { before, transaction, changes } = calculated;
  const result = { correction_id: randomUUID(), changes, transaction };
  recordTransactionCorrection({ before, result, admin, key, fingerprint, savedAt: now });
  return result;
}
