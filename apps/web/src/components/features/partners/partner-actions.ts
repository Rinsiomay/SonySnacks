import type { PartnerDemo, PartnerInput, PriceBatch } from "@/lib/partners";
import { createPartner, savePriceReferences, updatePartner } from "@/lib/partner-writes";
import { refreshPartners } from "@/lib/refresh-partners";

export async function submitPartner(input: PartnerInput, demo?: PartnerDemo, id?: string) {
  // Retain the legacy argument for callers while the live route always uses Express.
  void demo;
  if (id) return submitPartnerEdit(id, input);
  const result = await createPartner(input);
  if (!("status" in result)) await refreshPartners().catch(() => undefined);
  return result;
}

export async function submitPartnerEdit(id: string, input: Partial<PartnerInput>) {
  const result = await updatePartner(id, input);
  if (!("status" in result)) await refreshPartners().catch(() => undefined);
  return result;
}

export async function submitPriceReferences(id: string, batch: PriceBatch, demo?: PartnerDemo) {
  void demo;
  const result = await savePriceReferences(id, batch);
  if (!("status" in result)) await refreshPartners().catch(() => undefined);
  return result;
}
