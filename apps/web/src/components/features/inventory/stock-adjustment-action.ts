"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { saveStockAdjustment, type StockAdjustmentInput } from "@/lib/products";
import { getCurrentSession } from "@/lib/session";

export async function submitStockAdjustment(productId: string, input: StockAdjustmentInput, key: string) {
  const admin = await getCurrentSession();
  if (!admin) redirect("/login");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key)) {
    return { code: "INVALID_KEY" as const };
  }
  const result = saveStockAdjustment(productId, input, key, { id: admin.id, name: admin.name });
  if (!("code" in result)) revalidatePath("/dashboard/produk", "layout");
  return result;
}
