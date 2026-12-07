"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { partnersHref } from "@/components/features/navigation/navigation-link";
import { createPartner, savePriceReferences, updatePartner, type PartnerDemo, type PartnerInput, type PriceBatch } from "@/lib/partners";
import { getCurrentSession } from "@/lib/session";

export async function submitPartner(input: PartnerInput, demo?: PartnerDemo, id?: string) {
  if (!await getCurrentSession()) redirect("/login");
  const result = id ? updatePartner(id, input, demo) : createPartner(input, demo);
  if (!("status" in result)) revalidatePath(partnersHref);
  return result;
}

export async function submitPriceReferences(id: string, batch: PriceBatch, demo?: PartnerDemo) {
  if (!await getCurrentSession()) redirect("/login");
  const result = savePriceReferences(id, batch, demo);
  if (!("status" in result)) revalidatePath(partnersHref);
  return result;
}
