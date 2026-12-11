import "server-only";

import { createHash, randomUUID } from "node:crypto";

import { getActivePartners, getPartner, getPriceReferences } from "./mock-partners";
import { parseProductPrice } from "./product-price";
import { getActiveProducts, getInventoryBusinessDate, getProduct, getSaleWrites, recordSale } from "./mock-inventory";
import type { Product } from "./product-types";
import { calculateSaleAmounts, calculateSaleLine, discountAmount, isDiscountWithinBase, summarizeSale } from "./sale-calculation";
import { isReceiptDate, isReceiptQuantity } from "./stock-receipt-input";
import { getNextSaleNumber, type SaleDetail, type SaleItem } from "./transactions";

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

type FieldError = { path: string; message: string; available_quantity?: number; max_discount?: string };
type Code = "INVALID_REQUEST" | "VALIDATION_ERROR" | "PRICE_REQUIRED" | "DISCOUNT_EXCEEDS_BASE" | "STOCK_INSUFFICIENT"
  | "PREVIEW_CHANGED" | "PREVIEW_EXPIRED" | "IDEMPOTENCY_IN_PROGRESS" | "IDEMPOTENCY_KEY_REUSED";
export interface SaleProblem {
  type: "about:blank";
  title: string;
  status: number;
  detail: string;
  code: Code;
  errors?: FieldError[];
}

export type SaleProductOption = Pick<Product, "id" | "name" | "sku" | "unit" | "stock" | "purchase_price" | "normal_sale_price">
  & { reference_price: string | null };
type Admin = SaleDetail["recorded_by"];
type StoredPreview = { admin: string; draft: string; impact: string; expires: number };
const previewLifetime = 10 * 60 * 1000;
const replayLifetime = 24 * 60 * 60 * 1000;
const maxRupiah = BigInt("9223372036854775807");
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const processStore = globalThis as typeof globalThis & { sonySnackSalePreviews?: Map<string, StoredPreview> };
const previews = (processStore.sonySnackSalePreviews ??= new Map());

function problem(code: Code, detail: string, errors?: FieldError[]): SaleProblem {
  const status = code === "INVALID_REQUEST" ? 400
    : ["STOCK_INSUFFICIENT", "PREVIEW_CHANGED", "PREVIEW_EXPIRED", "IDEMPOTENCY_IN_PROGRESS"].includes(code) ? 409 : 422;
  const title = status === 409 ? "Konflik" : status === 400 ? "Permintaan tidak valid" : "Periksa isian";
  return { type: "about:blank", title, status, detail, code, ...(errors?.length ? { errors } : {}) };
}

function invalid(path: string, message: string) {
  return problem("VALIDATION_ERROR", message, [{ path, message }]);
}

function discountError(path: string, base: bigint) {
  const message = `Diskon tidak boleh melebihi subtotal Rp${new Intl.NumberFormat("id-ID").format(base)}.`;
  return { path, message, max_discount: String(base) };
}

function canonicalDiscount(value: SaleDraft["discount"]) {
  if (value == null) return null;
  if (typeof value.value !== "string") return undefined;
  if (value.type === "rp" && /^\d+$/.test(value.value)) {
    const digits = parseProductPrice(value.value);
    return digits === null ? undefined : { type: "rp", value: digits } as const;
  }
  if (value.type === "persen" && /^\d{1,19}(?:\.\d{1,2})?$/.test(value.value)) {
    const [whole, fraction] = value.value.split(".");
    const decimals = fraction?.replace(/0+$/, "");
    return { type: "persen", value: String(BigInt(whole)) + (decimals ? "." + decimals : "") } as const;
  }
}

function normalize(input: SaleDraft): SaleDraft | SaleProblem {
  if (!input || typeof input.transaction_date !== "string" || !isReceiptDate(input.transaction_date, getInventoryBusinessDate())) {
    return invalid("/transaction_date", "Isi tanggal penjualan sampai hari ini.");
  }
  const buyer = input.buyer;
  if (!buyer || (buyer.type !== "direct" && buyer.type !== "partner")) return invalid("/buyer/type", "Pilih jenis pembeli.");
  if (buyer.type === "partner" && (typeof buyer.partner_id !== "string" || !uuid.test(buyer.partner_id))) {
    return invalid("/buyer/partner_id", "Pilih toko atau sales aktif.");
  }
  if (buyer.type === "direct" && buyer.name !== undefined && typeof buyer.name !== "string") {
    return invalid("/buyer/name", "Isi nama pembeli dengan teks.");
  }
  if (input.note !== undefined && typeof input.note !== "string") return invalid("/note", "Isi catatan dengan teks.");
  if (!Array.isArray(input.items) || input.items.length === 0) return invalid("/items", "Tambahkan minimal satu produk.");
  const seen = new Set<string>();
  const items: SaleDraftItem[] = [];
  for (const [index, row] of input.items.entries()) {
    const path = `/items/${index}`;
    if (!row || typeof row.product_id !== "string" || !uuid.test(row.product_id)) {
      return invalid(path + "/product_id", "Pilih produk aktif.");
    }
    const product_id = row.product_id.toLowerCase();
    if (seen.has(product_id)) return invalid(path + "/product_id", "Produk ini sudah ada di transaksi.");
    seen.add(product_id);
    if (!isReceiptQuantity(row.quantity)) return invalid(path + "/quantity", "Isi jumlah dengan bilangan bulat positif.");
    if (row.price_mode !== "auto" && row.price_mode !== "normal" && row.price_mode !== "manual") {
      return invalid(path + "/price_mode", "Pilih cara menentukan harga.");
    }
    const item: SaleDraftItem = { product_id, quantity: row.quantity, price_mode: row.price_mode };
    if (row.price_mode === "manual") {
      const price = typeof row.sale_price === "string" && /^\d+$/.test(row.sale_price) ? parseProductPrice(row.sale_price) : null;
      if (price === null) return invalid(path + "/sale_price", "Isi harga jual dalam rupiah bulat.");
      item.sale_price = price;
    } else if (row.sale_price !== undefined) {
      return invalid(path + "/sale_price", "Harga jual hanya diisi untuk mode manual.");
    }
    const discount = canonicalDiscount(row.discount);
    if (discount === undefined) return invalid(path + "/discount", "Isi potongan Rp atau persen yang valid.");
    items.push({ ...item, discount });
  }
  const discount = canonicalDiscount(input.discount);
  if (discount === undefined) return invalid("/discount", "Isi potongan Rp atau persen yang valid.");
  return {
    transaction_date: input.transaction_date,
    buyer: buyer.type === "partner" ? { type: "partner", partner_id: buyer.partner_id.toLowerCase() }
      : { type: "direct", name: buyer.name?.trim() || undefined },
    items, discount, note: input.note?.trim() || undefined,
  };
}

function partnerPrice(partnerId: string | null, productId: string) {
  if (!partnerId) return null;
  const result = getPriceReferences(partnerId, { product_id: productId });
  return "data" in result ? result.data[0]?.sale_price ?? null : null;
}

export function getSaleBuyers() {
  return getActivePartners().map(({ id, name, code, type }) => ({ id, name, code, type }));
}

export function getSaleProducts(buyer: SaleBuyerDraft): SaleProductOption[] {
  const partnerId = buyer.type === "partner" ? buyer.partner_id : null;
  return getActiveProducts().map(({ id, name, sku, stock, unit, purchase_price, normal_sale_price }) => ({
    id, name, sku, stock, unit, purchase_price, normal_sale_price, reference_price: partnerPrice(partnerId, id),
  }));
}

function calculate(draft: SaleDraft): PreviewData | SaleProblem {
  const indexedItems = draft.items.map((row, index) => ({ row, index }));
  const products = new Map(indexedItems.toSorted((a, b) => a.row.product_id.localeCompare(b.row.product_id))
    .map(({ row }) => [row.product_id, getProduct(row.product_id)]));
  const shortages = indexedItems.flatMap(({ row, index }) => {
    const product = products.get(row.product_id);
    if (!product?.active || row.quantity <= product.stock) return [];
    return [{ path: `/items/${index}/quantity`, available_quantity: product.stock,
      message: `Stok ${product.name} hanya ${product.stock} ${product.unit}. Kurangi jumlah menjadi maksimal ${product.stock} ${product.unit}.` }];
  });
  if (shortages.length) return problem("STOCK_INSUFFICIENT", shortages[0].message, shortages);

  let buyer: SaleDetail["buyer"];
  if (draft.buyer.type === "partner") {
    const partner = getPartner(draft.buyer.partner_id);
    if (!("active" in partner) || !partner.active) return invalid("/buyer/partner_id", "Pilih toko atau sales aktif.");
    buyer = { type: "partner", partner_id: partner.id, name: partner.name };
  } else {
    buyer = { type: "direct", partner_id: null, name: draft.buyer.name || "Pembeli langsung" };
  }

  const rows = [];
  const lines = [];
  const requiredPrices: FieldError[] = [];
  const badDiscounts: FieldError[] = [];
  for (const { row, index } of indexedItems) {
    const product = products.get(row.product_id);
    if (!product?.active) return invalid(`/items/${index}/product_id`, "Produk ini sudah tidak aktif. Pilih produk lain.");
    const reference = row.price_mode === "auto" ? partnerPrice(buyer.partner_id, product.id) : null;
    const price = row.price_mode === "manual" ? row.sale_price! : reference ?? product.normal_sale_price;
    if (price === null) {
      requiredPrices.push({ path: `/items/${index}/sale_price`, message: "Harga jual belum tersedia. Pilih dan isi harga manual." });
      continue;
    }
    const discount = row.discount ?? null;
    const line = calculateSaleLine(row.quantity, price, product.purchase_price, discount);
    if (!isDiscountWithinBase(discount, line.itemDiscount, line.gross)) {
      badDiscounts.push(discountError(`/items/${index}/discount`, line.gross));
      continue;
    }
    const price_source: SaleItem["price_source"] = row.price_mode === "manual" ? "manual" : reference === null ? "normal" : "mitra";
    rows.push({
      product_id: product.id, name: product.name, sku: product.sku, unit: product.unit, quantity: row.quantity,
      sale_price: price, purchase_price: product.purchase_price, price_source, discount,
      stock_change: { before: product.stock, after: product.stock - row.quantity },
    });
    lines.push({ ...line, product_id: product.id });
  }
  if (requiredPrices.length) return problem("PRICE_REQUIRED", requiredPrices[0].message, requiredPrices);
  if (badDiscounts.length) return problem("DISCOUNT_EXCEEDS_BASE", badDiscounts[0].message, badDiscounts);
  const discount = draft.discount ?? null;
  const total = summarizeSale(lines);
  const adjustment = discountAmount(discount, total.base);
  if (!isDiscountWithinBase(discount, adjustment, total.base)) {
    const error = discountError("/discount", total.base);
    return problem("DISCOUNT_EXCEEDS_BASE", error.message, [error]);
  }
  const { items, totals } = calculateSaleAmounts(lines, adjustment, total);
  if (total.gross > maxRupiah || total.cost > maxRupiah) return invalid("/items", "Nilai transaksi melebihi batas rupiah.");
  const warnings: SaleWarning[] = [];
  if (BigInt(totals.profit) < BigInt(0)) warnings.push({ code: "NEGATIVE_PROFIT", message: "Laba negatif. Total penjualan di bawah modal." });
  if (totals.net_sales === "0") warnings.push({ code: "ZERO_NET_SALES", message: "Total penjualan setelah diskon Rp0." });
  return { buyer, transaction_date: draft.transaction_date, items: rows.map((row, index) => ({ ...row, ...items[index] })), totals, warnings };
}

export function previewSale(input: SaleDraft, admin: Admin): SalePreview | SaleProblem {
  const draft = normalize(input);
  if ("code" in draft) return draft;
  const result = calculate(draft);
  if ("code" in result) return result;
  const now = Date.now();
  for (const [token, record] of previews) {
    if (record.expires <= now) previews.delete(token);
  }
  const preview_token = randomUUID();
  const expires = now + previewLifetime;
  previews.set(preview_token, { admin: admin.id, draft: JSON.stringify(draft), impact: JSON.stringify(result), expires });
  return { ...result, preview_token, expires_at: new Date(expires).toISOString() };
}

export function saveSale(input: SaleDraft & { preview_token: string }, key: string, admin: Admin): SaleDetail | SaleProblem {
  if (typeof key !== "string" || !uuid.test(key) || !input || typeof input.preview_token !== "string" || !uuid.test(input.preview_token)) {
    return problem("INVALID_REQUEST", "Kunci simpan atau token pratinjau tidak valid.");
  }
  const now = Date.now();
  const draft = normalize(input);
  const draftFingerprint = JSON.stringify(draft);
  const payload = JSON.stringify(input, (_field, value) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))) : value);
  const fingerprint = createHash("sha256").update(payload).digest("hex");
  const replay = getSaleWrites().findLast(write => write.key === key && write.detail.recorded_by.id === admin.id
    && now - write.savedAt < replayLifetime);
  if (replay) return replay.fingerprint === fingerprint ? replay.detail
    : problem("IDEMPOTENCY_KEY_REUSED", "Kunci ini sudah dipakai untuk isian yang berbeda.");
  if ("code" in draft) return draft;

  const preview = previews.get(input.preview_token);
  if (!preview || preview.admin !== admin.id || preview.expires <= now) {
    return problem("PREVIEW_EXPIRED", "Pratinjau kedaluwarsa. Periksa ulang sebelum menyimpan.");
  }
  const changed = () => problem("PREVIEW_CHANGED", "Harga atau proyeksi stok berubah. Periksa kembali sebelum menyimpan.");
  if (preview.draft !== draftFingerprint) return changed();
  const result = calculate(draft);
  if ("code" in result) return result.code === "STOCK_INSUFFICIENT" ? result : changed();
  if (preview.impact !== JSON.stringify(result)) return changed();

  const detail: SaleDetail = {
    id: randomUUID(), number: getNextSaleNumber(), type: "penjualan", transaction_date: result.transaction_date,
    created_at: new Date(now).toISOString(), recorded_by: admin, revision: 1, buyer: result.buyer, source: null,
    channel: "dashboard", note: draft.note ?? null, items: result.items.map(row => ({
      ...row, id: randomUUID(), original_stock_change: { ...row.stock_change },
    })), discount: draft.discount ?? null, totals: result.totals,
  };
  recordSale({ detail, key, fingerprint, savedAt: now });
  previews.delete(input.preview_token);
  return detail;
}
