"use server";

import { revalidatePath } from "next/cache";
import { getSessionToken } from "@/lib/private-api";
import { getSaleProducts, type SaleBuyerDraft } from "@/lib/sales";

export async function loadSaleProducts(buyer: SaleBuyerDraft) {
  return getSaleProducts(buyer);
}

export async function refreshSaleViews() {
  if (!await getSessionToken()) return;
  for (const path of ["/dashboard", "/dashboard/produk", "/dashboard/analitik"]) {
    revalidatePath(path);
  }
}
