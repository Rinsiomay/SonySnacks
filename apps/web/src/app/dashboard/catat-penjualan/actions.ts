"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getSaleProducts, previewSale, saveSale, type SaleBuyerDraft, type SaleDraft } from "@/lib/sales";
import { getCurrentSession } from "@/lib/session";

async function requireAdmin() {
  const admin = await getCurrentSession();
  if (!admin) redirect("/login");
  return admin;
}

export async function loadSaleProducts(buyer: SaleBuyerDraft) {
  await requireAdmin();
  return getSaleProducts(buyer);
}

export async function reviewSale(draft: SaleDraft) {
  const admin = await requireAdmin();
  return previewSale(draft, admin);
}

export async function submitSale(draft: SaleDraft & { preview_token: string }, key: string) {
  const admin = await requireAdmin();
  const result = saveSale(draft, key, admin);
  if (!("code" in result)) {
    for (const path of ["/dashboard", "/dashboard/riwayat", "/dashboard/produk", "/dashboard/rekap", "/dashboard/analitik"]) {
      revalidatePath(path);
    }
  }
  return result;
}
