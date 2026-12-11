import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { AdminShell } from "@/components/features/navigation/admin-shell";
import { partnersHref } from "@/components/features/navigation/navigation-link";
import { PartnerDetail } from "@/components/features/partners/partner-detail";
import { PartnerList } from "@/components/features/partners/partner-list";
import { PartnerProfileEditor } from "@/components/features/partners/partner-profile-editor";
import { partnerUrl, type PartnerView } from "@/components/features/partners/partner-url";
import { PriceReferenceEditor } from "@/components/features/partners/price-reference-editor";
import { getPartner, getPartners, getPriceReferences } from "@/lib/partners";
import { getActiveProducts } from "@/lib/mock-inventory";
import { getCurrentSession } from "@/lib/session";

export const metadata: Metadata = { title: "Mitra & Harga Acuan | Sony Snack" };

type SearchParams = Record<string, string | string[] | undefined>;

function first(value: SearchParams[string]) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function PartnersPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const session = await getCurrentSession();
  if (!session) redirect("/login");

  const params = await searchParams;
  const type = first(params.type);
  const demo = first(params.demo) === "empty" ? "empty" : undefined;
  const mode = first(params.mode);
  const id = first(params.partner);
  const query: PartnerView = {
    q: first(params.q)?.trim(),
    type: type === "toko" || type === "sales" ? type : undefined,
    page: Number(first(params.page)),
    page_size: Number(first(params.page_size)),
    demo,
  };
  const list = getPartners(query, demo);
  const lastPage = Math.max(1, Math.ceil(list.total / list.page_size));
  query.page = Math.min(list.page, lastPage);
  query.page_size = list.page_size;

  let screen;
  if (mode === "tambah") {
    screen = <PartnerProfileEditor key="new" query={query} />;
  } else if (id) {
    const partner = getPartner(id, demo);
    if ("status" in partner) redirect(partnerUrl(query));

    if (mode === "edit") {
      screen = <PartnerProfileEditor key={partner.id} partner={partner} query={query} />;
    } else {
      const result = getPriceReferences(id, {}, demo);
      if ("status" in result) redirect(partnerUrl(query));

      const references = result.data;
      const pages = Math.ceil(result.total / result.page_size);
      for (let page = 2; page <= pages; page++) {
        const next = getPriceReferences(id, { page }, demo);
        if ("data" in next) references.push(...next.data);
      }

      screen = mode === "harga"
        ? <PriceReferenceEditor key={partner.id} partner={partner} references={references} query={query}
            products={getActiveProducts().map(({ id, name, unit }) => ({ value: id, label: name, unit }))} />
        : <PartnerDetail partner={partner} references={references} query={query} />;
    }
  } else {
    if (list.page !== query.page) redirect(partnerUrl(query));
    const hasPartners = list.total > 0 || Boolean((query.q || query.type) && getPartners({}, demo).total);
    screen = <PartnerList result={list} query={query} hasPartners={hasPartners} />;
  }

  const formView = mode === "tambah" || Boolean(id && (mode === "edit" || mode === "harga"));
  return (
    <AdminShell name={session.name} currentHref={partnersHref} hideMobileNavigation={formView} mainClassName="gap-asah-14 py-asah-20">
      {screen}
    </AdminShell>
  );
}
