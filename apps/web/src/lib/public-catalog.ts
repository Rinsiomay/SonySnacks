import "server-only";

import { demoProducts } from "./public-catalog-demo";

export interface PublicProduct {
  id: string;
  name: string;
  description: string | null;
  photo_url: string | null;
}

export interface PublicBusinessProfile {
  name: string;
  address: string;
  maps_url: string;
  contact_name: string;
  whatsapp_number: string;
}

type CatalogEnvironment = Record<string, string | undefined>;
type ProductResult = { status: "found"; product: PublicProduct } | { status: "missing" | "unavailable" };

const productId = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
const uploadedPhoto = /^\/api\/v1\/uploads\/products\/[\w.-]+$/;
const pageSize = 100;

function apiRoot(env: CatalogEnvironment) {
  const origin = env.SONY_SNACK_API_ORIGIN?.trim().replace(/\/+$/, "");
  return origin ? `${origin}/api/v1` : undefined;
}

export function isCatalogDemo(env: CatalogEnvironment = process.env) {
  return !apiRoot(env) && env.SONY_SNACK_CATALOG_DEMO === "1";
}

async function request(baseUrl: string, path: string) {
  try {
    return await fetch(`${baseUrl}${path}`, { cache: "no-store", signal: AbortSignal.timeout(5000) });
  } catch {
    return null;
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" ? value as Record<string, unknown> : null;
}

function parseProduct(value: unknown): PublicProduct | null {
  const row = asRecord(value);
  if (!row || typeof row.id !== "string" || !productId.test(row.id) || typeof row.name !== "string") return null;

  return {
    id: row.id,
    name: row.name,
    description: typeof row.description === "string" ? row.description : null,
    photo_url: typeof row.photo_url === "string" && uploadedPhoto.test(row.photo_url) ? row.photo_url : null,
  };
}

export async function getPublicProducts(env: CatalogEnvironment = process.env): Promise<PublicProduct[] | null> {
  const baseUrl = apiRoot(env);
  if (!baseUrl) return isCatalogDemo(env) ? demoProducts : null;

  const products = new Map<string, PublicProduct>();
  let page = 1;
  let lastPage = 1;
  do {
    const response = await request(baseUrl, `/public/products?page=${page}&page_size=${pageSize}`);
    if (!response?.ok) return null;
    const result = asRecord(await response.json().catch(() => null));
    if (!result || !Array.isArray(result.data) || typeof result.total !== "number" ||
      !Number.isSafeInteger(result.total) || result.total < 0 || typeof result.page_size !== "number" ||
      !Number.isInteger(result.page_size) || result.page_size <= 0 || result.page !== page) return null;

    const entries = result.data.map(parseProduct);
    for (const product of entries) {
      if (!product) return null;
      products.set(product.id, product);
    }
    if (entries.length < result.page_size) break;
    if (page === 1) lastPage = Math.ceil(result.total / result.page_size);
    page += 1;
  } while (page <= lastPage);

  return [...products.values()];
}

export async function getPublicProduct(id: string, env: CatalogEnvironment = process.env): Promise<ProductResult> {
  if (!productId.test(id)) return { status: "missing" };

  const baseUrl = apiRoot(env);
  if (!baseUrl) {
    if (!isCatalogDemo(env)) return { status: "unavailable" };
    const product = demoProducts.find((item) => item.id === id.toLowerCase());
    return product ? { status: "found", product } : { status: "missing" };
  }

  const response = await request(baseUrl, `/public/products/${id}`);
  if (response?.status === 404 || response?.status === 400) return { status: "missing" };
  if (!response?.ok) return { status: "unavailable" };

  const product = parseProduct(await response.json().catch(() => null));
  return product ? { status: "found", product } : { status: "unavailable" };
}

export async function getPublicBusinessProfile(env: CatalogEnvironment = process.env): Promise<PublicBusinessProfile | null> {
  const baseUrl = apiRoot(env);
  if (!baseUrl) return null;

  const response = await request(baseUrl, "/public/business-profile");
  if (!response?.ok) return null;
  const profile = asRecord(await response.json().catch(() => null));
  if (!profile) return null;

  const { name, address, maps_url, contact_name, whatsapp_number } = profile;
  if (typeof name !== "string" || !name.trim() || typeof address !== "string" || !address.trim() ||
    typeof contact_name !== "string" || !contact_name.trim() || typeof maps_url !== "string" ||
    typeof whatsapp_number !== "string" || !/^[1-9]\d{7,14}$/.test(whatsapp_number)) return null;

  if (URL.parse(maps_url)?.protocol !== "https:") return null;
  return { name, address, maps_url, contact_name, whatsapp_number };
}
