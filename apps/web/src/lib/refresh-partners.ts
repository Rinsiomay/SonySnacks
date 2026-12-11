"use server";

import { revalidatePath } from "next/cache";

import { getSessionToken } from "./private-api";

export async function refreshPartners() {
  if (!await getSessionToken()) return;
  revalidatePath("/dashboard/mitra");
}
