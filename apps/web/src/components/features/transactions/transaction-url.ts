import { historyHref } from "@/components/features/navigation/navigation-link";
import { isReceiptDate } from "@/lib/stock-receipt-input";
import type { TransactionQuery, TransactionRow } from "@/lib/transactions";

export type HistorySearchParams = Record<string, string | string[] | undefined>;
const transactionTypes = new Set<string>(["penjualan", "barang_masuk", "penyesuaian_stok"]);

export function firstParam(value: HistorySearchParams[string]) {
  return Array.isArray(value) ? value[0] : value;
}

export function readTransactionQuery(params: HistorySearchParams): TransactionQuery {
  const from = firstParam(params.from);
  const to = firstParam(params.to);
  const dates = from && to && from <= to && isReceiptDate(from, "9999-12-31") && isReceiptDate(to, "9999-12-31")
    ? { from, to } : {};
  const type = firstParam(params.type);
  return {
    ...dates,
    type: type && transactionTypes.has(type) ? type as TransactionRow["type"] : undefined,
    product_id: firstParam(params.product_id)?.trim(),
    partner_name: firstParam(params.partner_name)?.trim(),
    page: Number(firstParam(params.page)),
    page_size: Number(firstParam(params.page_size)),
  };
}

export function transactionsUrl({ from, to, type, product_id, partner_name, page, page_size }: TransactionQuery = {}, transaction?: string) {
  const params = new URLSearchParams();
  if (from && to) {
    params.set("from", from);
    params.set("to", to);
  }
  if (type) params.set("type", type);
  if (product_id) params.set("product_id", product_id);
  if (partner_name) params.set("partner_name", partner_name);
  if (page && page > 1) params.set("page", String(page));
  if (page_size && page_size !== 20) params.set("page_size", String(page_size));
  if (transaction) params.set("transaction", transaction);
  return params.size ? historyHref + "?" + params.toString() : historyHref;
}

export function transactionCorrectionUrl(id: string, query: TransactionQuery) {
  const search = transactionsUrl(query).slice(historyHref.length);
  return `${historyHref}/${encodeURIComponent(id)}/koreksi${search}`;
}
