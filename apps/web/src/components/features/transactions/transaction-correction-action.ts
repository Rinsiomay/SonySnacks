"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { reportsHref } from "@/components/features/navigation/navigation-link";
import { getProduct } from "@/lib/mock-inventory";
import { getCurrentSession } from "@/lib/session";
import { commitTransactionCorrection, previewTransactionCorrection, type CorrectionDraft } from "@/lib/transaction-corrections";
import { getTransaction } from "@/lib/transactions";

export async function checkCorrection(id: string, input: CorrectionDraft) {
  const admin = await getCurrentSession();
  if (!admin) redirect("/login");
  return previewTransactionCorrection(id, input, { id: admin.id, name: admin.name });
}

export async function saveCorrection(id: string, input: CorrectionDraft & { preview_token: string }, key: string) {
  const admin = await getCurrentSession();
  if (!admin) redirect("/login");
  if (typeof key !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key)) {
    return { code: "VALIDATION_ERROR" as const };
  }
  const result = commitTransactionCorrection(id, input, key, { id: admin.id, name: admin.name });
  if (!("code" in result)) {
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/produk", "layout");
    revalidatePath("/dashboard/riwayat", "layout");
    revalidatePath(reportsHref);
  } else if (result.code === "STOCK_INSUFFICIENT") {
    const stocks = getTransaction(id)?.items.flatMap(item => {
      const product = getProduct(item.product_id);
      return product ? [[item.product_id, product.stock] as const] : [];
    }) ?? [];
    return { ...result, currentStocks: Object.fromEntries(stocks) };
  }
  return result;
}
