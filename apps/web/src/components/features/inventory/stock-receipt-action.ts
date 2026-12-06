"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { saveStockReceipt, type StockReceiptInput } from "@/lib/products";
import { getCurrentSession } from "@/lib/session";

export async function submitStockReceipt(input: StockReceiptInput, key: string) {
  const admin = await getCurrentSession();
  if (!admin) redirect("/login");
  if (typeof key !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key)) {
    return { code: "INVALID_KEY" as const };
  }
  const result = saveStockReceipt(input, key, { id: admin.id, name: admin.name });
  if (!("code" in result)) {
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/produk", "layout");
  }
  return result;
}
