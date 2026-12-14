import { readApiProblem } from "./api-problem";
import type { SaleDetail, SaleItem, TransactionDetail } from "./transactions";

export type CorrectableTransaction = Exclude<TransactionDetail, { type: "penyesuaian_stok" }>;
export type NominalDiscount = { type: "rp"; value: string };

export interface CorrectionDraft {
  revision: number;
  items: { item_id: string; quantity: number; discount?: NominalDiscount }[];
  discount?: NominalDiscount;
}

export interface CorrectionChange {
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

export interface CorrectionError {
  code: string;
  detail?: string;
  errors?: { path: string; message: string; max_discount?: string }[];
}

export const transactionDiscountKey = "transaction";

export type CorrectionDiscountField = { max?: string; original: string; message: string };

export function correctionItemId(path: string, draft: CorrectionDraft) {
  const index = path.match(/^\/items\/(\d+)(?:\/|$)/)?.[1];
  return index === undefined ? undefined : draft.items[Number(index)]?.item_id;
}

export function correctionDiscountFields(transaction: SaleDetail, draft: CorrectionDraft, error: CorrectionError) {
  const fields: Record<string, CorrectionDiscountField> = {};
  for (const field of error.errors ?? []) {
    const key = /^\/discount(?:\/|$)/.test(field.path) ? transactionDiscountKey
      : /^\/items\/\d+\/discount(?:\/|$)/.test(field.path) ? correctionItemId(field.path, draft) : undefined;
    const original = key === transactionDiscountKey ? transaction.discount : transaction.items.find(item => item.id === key)?.discount;
    if (key && original?.type === "rp") {
      const max = field.max_discount;
      fields[key] = { original: original.value, max: max && /^\d+$/.test(max) ? max : undefined, message: field.message };
    }
  }
  return fields;
}

async function postCorrection<T>(id: string, step: "dry-run" | "commit", draft: CorrectionDraft, key?: string): Promise<T | CorrectionError> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (key !== undefined) headers["Idempotency-Key"] = key;
  const response = await fetch(`/api/v1/transactions/${encodeURIComponent(id)}/corrections/${step}`, {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers,
    body: JSON.stringify(draft),
  });
  if (response.ok) return response.json();
  const problem = await readApiProblem(response);
  if (response.status === 401 && problem?.code === "AUTH_REQUIRED") window.location.assign("/login");
  if (!problem || response.status >= 500) throw new Error(`Correction request failed (${response.status}).`);
  return problem;
}

export async function previewTransactionCorrection(id: string, draft: CorrectionDraft) {
  const result = await postCorrection<CorrectionPreview>(id, "dry-run", draft);
  if (!("code" in result) && result.items_after?.some(item => BigInt(item.item_discount) > BigInt(item.gross_sales))) {
    throw new Error("Correction preview returned an item discount above its subtotal.");
  }
  return result;
}

export function commitTransactionCorrection(id: string, draft: CorrectionDraft & { preview_token: string }, key: string) {
  return postCorrection<CorrectionResult>(id, "commit", draft, key);
}
