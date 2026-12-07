import type { PartnerDemo, PartnerQuery } from "@/lib/partners";
import { partnersHref } from "@/components/features/navigation/navigation-link";

export type PartnerView = PartnerQuery & {
  demo?: PartnerDemo;
  partner?: string;
  mode?: "tambah" | "edit" | "harga";
};

export function partnerUrl({ q, type, page, page_size, demo, partner, mode }: PartnerView = {}) {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (type) params.set("type", type);
  if (page && page !== 1) params.set("page", String(page));
  if (page_size && page_size !== 20) params.set("page_size", String(page_size));
  if (demo) params.set("demo", demo);
  if (partner) params.set("partner", partner);
  if (mode) params.set("mode", mode);
  return params.size ? partnersHref + "?" + params : partnersHref;
}
