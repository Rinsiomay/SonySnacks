import "server-only";

import { isSaleQa, saleQaBasrengId } from "./sales-qa";

import { randomUUID } from "node:crypto";
import { parseProductPrice } from "./product-price";
import { getProduct } from "./mock-inventory";

export interface Partner {
  id: string;
  code: string;
  name: string;
  type: "toko" | "sales";
  contact: string | null;
  terms_note: string | null;
  active: boolean;
  updated_at: string;
}

interface Pagination {
  page?: number;
  page_size?: number;
}

export interface PartnerQuery extends Pagination {
  q?: string;
  type?: Partner["type"];
}

export interface PartnerList {
  data: Partner[];
  page: number;
  page_size: number;
  total: number;
}

export interface PriceReference {
  product_id: string;
  name: string;
  unit: string;
  sale_price: string;
  updated_at: string;
}

export type PartnerInput = Pick<Partner, "name" | "type"> & Partial<Pick<Partner, "contact" | "terms_note">>;
export type PriceBatch = { items: Pick<PriceReference, "product_id" | "sale_price">[] };
export type PartnerDemo = "empty" | undefined;

interface FieldError {
  path: string;
  message: string;
}

interface PartnerProblem {
  type: "about:blank";
  title: string;
  status: 404 | 409 | 422;
  detail: string;
  code: "NOT_FOUND" | "DUPLICATE_NAME" | "VALIDATION_ERROR";
  errors?: FieldError[];
}

interface DemoData {
  partners: Map<string, Partner>;
  prices: Map<string, Map<string, Pick<PriceReference, "sale_price" | "updated_at">>>;
  nextCode: number;
}

const tokoA = "a557d5f0-53ba-4214-991f-30e18849c002";
const keripik = "a96b2c8e-ac08-4ed2-bd0d-36be2e456014";
const makaroni = "a96b2c8e-ac08-4ed2-bd0d-36be2e456021";
const seedTime = "2026-06-29T10:15:00+07:00";
const seedPartners: Partner[] = [
  { id: "a557d5f0-53ba-4214-991f-30e18849c001", code: "MIT-021", name: "Toko B", type: "toko", contact: "toko-b@example.test", terms_note: null, active: true, updated_at: seedTime },
  { id: tokoA, code: "MIT-024", name: "Toko A", type: "toko", contact: "toko-a@example.test", terms_note: "Pembayaran maksimal 7 hari setelah barang diterima. Konfirmasi jumlah pesanan sebelum pengiriman.", active: true, updated_at: seedTime },
  { id: "a557d5f0-53ba-4214-991f-30e18849c003", code: "MIT-025", name: "Sales A", type: "sales", contact: null, terms_note: null, active: true, updated_at: seedTime },
];

const processStore = globalThis as typeof globalThis & { sonySnackPartnerDemos?: [DemoData, DemoData] };
const demos: [DemoData, DemoData] = processStore.sonySnackPartnerDemos ??= [
  {
    partners: new Map(seedPartners.map((partner) => [partner.id, partner])),
    prices: new Map([[tokoA, new Map([
      [keripik, { sale_price: "14000", updated_at: seedTime }],
      [makaroni, { sale_price: "10000", updated_at: seedTime }],
      ...(isSaleQa ? [[saleQaBasrengId, { sale_price: "14000", updated_at: seedTime }] as const] : []),
    ])]]),
    nextCode: 26,
  },
  { partners: new Map(), prices: new Map(), nextCode: 1 },
];

const byName = new Intl.Collator("id-ID", { sensitivity: "base" });
const normalize = (value: string) => value.trim().toLocaleLowerCase("id-ID");

function dataset(demo: PartnerDemo) {
  return demos[demo === "empty" ? 1 : 0];
}

function paginate<T>(rows: T[], { page = 1, page_size = 20 }: Pagination) {
  const number = Number.isSafeInteger(page) && page > 0 ? page : 1;
  const size = Number.isSafeInteger(page_size) && page_size > 0 ? Math.min(page_size, 100) : 20;
  const start = (number - 1) * size;
  return { data: rows.slice(start, start + size), page: number, page_size: size, total: rows.length };
}

function notFound(): PartnerProblem {
  return { type: "about:blank", title: "Mitra tidak ditemukan", status: 404, detail: "Pilih mitra dari daftar.", code: "NOT_FOUND" };
}

function validation(errors: FieldError[]): PartnerProblem {
  return { type: "about:blank", title: "Periksa isian", status: 422, detail: "Perbaiki isian yang ditandai.", code: "VALIDATION_ERROR", errors };
}

export function getPartners({ q, type, ...pagination }: PartnerQuery = {}, demo?: PartnerDemo): PartnerList {
  const search = normalize(q ?? "");
  const rows = getActivePartners(demo)
    .filter((partner) => (!type || partner.type === type) && normalize(partner.name).includes(search));
  return paginate(rows, pagination);
}

export function getActivePartners(demo?: PartnerDemo) {
  return [...dataset(demo).partners.values()].filter(partner => partner.active)
    .sort((first, second) => byName.compare(first.name, second.name) || first.id.localeCompare(second.id));
}

export function getPartner(id: string, demo?: PartnerDemo): Partner | PartnerProblem {
  return dataset(demo).partners.get(id) ?? notFound();
}

function savePartner(data: DemoData, input: Partial<PartnerInput>, existing?: Partner): Partner | PartnerProblem {
  const name = (input.name ?? existing?.name ?? "").trim();
  const type = input.type ?? existing?.type;
  const errors: FieldError[] = [];
  if (!name) errors.push({ path: "/name", message: "Nama mitra wajib diisi." });
  if (type !== "toko" && type !== "sales") {
    errors.push({ path: "/type", message: "Pilih jenis Toko atau Sales." });
    return validation(errors);
  }
  if (errors.length) return validation(errors);

  if ([...data.partners.values()].some((partner) => partner.id !== existing?.id && normalize(partner.name) === normalize(name))) {
    const message = "Nama mitra sudah digunakan.";
    return { type: "about:blank", title: message, status: 409, detail: message, code: "DUPLICATE_NAME", errors: [{ path: "/name", message }] };
  }

  const partner: Partner = {
    id: existing?.id ?? randomUUID(),
    code: existing?.code ?? `MIT-${String(data.nextCode++).padStart(3, "0")}`,
    name,
    type,
    contact: input.contact === undefined ? existing?.contact ?? null : input.contact?.trim() || null,
    terms_note: input.terms_note === undefined ? existing?.terms_note ?? null : input.terms_note?.trim() || null,
    active: existing?.active ?? true,
    updated_at: new Date().toISOString(),
  };
  data.partners.set(partner.id, partner);
  return partner;
}

export function createPartner(input: PartnerInput, demo?: PartnerDemo) {
  return savePartner(dataset(demo), input);
}

export function updatePartner(id: string, input: Partial<PartnerInput>, demo?: PartnerDemo) {
  const data = dataset(demo);
  const existing = data.partners.get(id);
  return existing ? savePartner(data, input, existing) : notFound();
}

export function getPriceReferences(id: string, { product_id, ...pagination }: Pagination & { product_id?: string } = {}, demo?: PartnerDemo) {
  const data = dataset(demo);
  if (!data.partners.has(id)) return notFound();

  const rows: PriceReference[] = [];
  for (const [productId, price] of data.prices.get(id) ?? []) {
    if (product_id && productId !== product_id) continue;
    const product = getProduct(productId);
    if (product) rows.push({ product_id: productId, name: product.name, unit: product.unit, ...price });
  }
  rows.sort((first, second) => byName.compare(first.name, second.name) || first.product_id.localeCompare(second.product_id));
  return paginate(rows, pagination);
}

export function savePriceReferences(id: string, { items }: PriceBatch, demo?: PartnerDemo) {
  const data = dataset(demo);
  if (!data.partners.has(id)) return notFound();
  if (!items.length) return validation([{ path: "/items", message: "Tambahkan setidaknya satu harga acuan." }]);

  const previous = data.prices.get(id);
  const counts = new Map<string, number>();
  for (const { product_id } of items) counts.set(product_id, (counts.get(product_id) ?? 0) + 1);
  const errors: FieldError[] = [];
  const saved: PriceReference[] = [];
  const updated_at = new Date().toISOString();

  items.forEach(({ product_id, sale_price }, index) => {
    const product = getProduct(product_id);
    const price = /^[0-9]+$/.test(sale_price) ? parseProductPrice(sale_price) : null;
    const unavailable = !product || (!product.active && !previous?.has(product_id));
    const duplicate = (counts.get(product_id) ?? 0) > 1;
    if (unavailable || duplicate) errors.push({ path: `/items/${index}/product_id`, message: duplicate ? "Produk sudah dipilih di baris lain." : "Pilih produk yang tersedia." });
    if (price === null) errors.push({ path: `/items/${index}/sale_price`, message: sale_price.trim() ? "Masukkan harga rupiah dalam bilangan bulat yang valid." : "Harga jual per satuan wajib diisi." });
    if (product && price !== null && !unavailable && !duplicate) {
      saved.push({ product_id, name: product.name, unit: product.unit, sale_price: price, updated_at });
    }
  });

  if (errors.length) return validation(errors);
  const next = new Map(previous);
  for (const { product_id, sale_price } of saved) next.set(product_id, { sale_price, updated_at });
  data.prices.set(id, next);
  return { items: saved };
}
