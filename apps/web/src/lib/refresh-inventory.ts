"use server";

import { revalidatePath } from "next/cache";

import { getSessionToken } from "./private-api";

export async function refreshInventory() {
  if (!await getSessionToken()) return;
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/produk", "layout");
}
