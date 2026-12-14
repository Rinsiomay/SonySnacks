"use server";

import { revalidatePath } from "next/cache";

import { getSessionToken } from "@/lib/private-api";
import { getProduct } from "@/lib/products";
import { getTransaction } from "@/lib/transactions";

export async function loadCorrectionTransaction(id: string) {
  const detail = await getTransaction(id);
  return detail?.type === "penyesuaian_stok" ? null : detail;
}

export async function loadCorrectionStocks(productIds: string[]) {
  const products = await Promise.all(productIds.map(id => getProduct(id)));
  return Object.fromEntries(products.flatMap(product => product ? [[product.id, product.stock] as const] : []));
}

export async function refreshCorrectionViews() {
  if (!await getSessionToken()) return;
  for (const path of ["/dashboard", "/dashboard/produk", "/dashboard/riwayat", "/dashboard/rekap", "/dashboard/analitik"]) {
    revalidatePath(path);
  }
}
