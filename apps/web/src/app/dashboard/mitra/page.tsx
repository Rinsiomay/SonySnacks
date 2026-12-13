import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { AdminShell } from "@/components/features/navigation/admin-shell";
import { partnersHref } from "@/components/features/navigation/navigation-link";
import { PartnerDetail } from "@/components/features/partners/partner-detail";
import { PartnerList, PartnersHeading } from "@/components/features/partners/partner-list";
import { PartnerProfileEditor } from "@/components/features/partners/partner-profile-editor";
import { partnerUrl, type PartnerView } from "@/components/features/partners/partner-url";
import { PriceReferenceEditor } from "@/components/features/partners/price-reference-editor";
import { PageData } from "@/components/shared/page-data";
import { PageDataSnapshot } from "@/components/shared/page-data-cache";
import { PageBackLink, PageHeader } from "@/components/shared/page-header";
import { pageDataKey } from "@/lib/page-data-key";
import { getAllPriceReferences, getPartner, getPartners } from "@/lib/partners";
import { getActiveProducts } from "@/lib/products";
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
  const requestedMode = first(params.mode);
  const mode = requestedMode === "tambah" || requestedMode === "edit" || requestedMode === "harga" ? requestedMode : undefined;
  const id = first(params.partner);
  const query: PartnerView = {
    q: first(params.q)?.trim(),
    type: type === "toko" || type === "sales" ? type : undefined,
    page: Number(first(params.page)),
    page_size: Number(first(params.page_size)),
  };
  if (params.demo !== undefined) redirect(partnerUrl({ ...query, partner: id, mode }));

  const formView = mode === "tambah" || Boolean(id && (mode === "edit" || mode === "harga"));
  const title = mode === "tambah" ? "Tambah Mitra"
    : !id ? undefined
      : mode === "edit" ? "Edit Mitra" : mode === "harga" ? "Kelola Harga Acuan" : "Detail Mitra";
  const loading = id && mode === "harga" ? "Memuat harga acuan" : "Memuat data mitra";
  const cacheKey = await pageDataKey(partnerUrl({ ...query, partner: id, mode }));
  const heading = title ? (
    <div className="grid gap-asah-5">
      <PageBackLink href={partnerUrl({ ...query, partner: id && formView ? id : undefined })} label="Mitra" />
      <PageHeader variant="plain" title={title} />
    </div>
  ) : <PartnersHeading />;

  return (
    <AdminShell name={session.name} currentHref={partnersHref} hideMobileNavigation={formView} mainClassName="gap-asah-14 py-asah-20">
      <PageData cacheKey={cacheKey} heading={heading} loading={loading} readOnlyWhileRefreshing={formView}>
        <PartnersData cacheKey={cacheKey} query={query} id={id} mode={mode} />
      </PageData>
    </AdminShell>
  );
}

async function PartnersData({ cacheKey, query: requestedQuery, id, mode }: {
  cacheKey: string;
  query: PartnerView;
  id?: string;
  mode?: PartnerView["mode"];
}) {
  const list = await getPartners(requestedQuery);
  const lastPage = Math.max(1, Math.ceil(list.total / list.page_size));
  const query = { ...requestedQuery, page: Math.min(list.page, lastPage), page_size: list.page_size };

  let screen;
  if (mode === "tambah") {
    screen = <PartnerProfileEditor key="new" query={query} />;
  } else if (id) {
    const partner = await getPartner(id);
    if ("status" in partner) redirect(partnerUrl(query));

    if (mode === "edit") {
      screen = <PartnerProfileEditor key={partner.id} partner={partner} query={query} />;
    } else {
      const references = await getAllPriceReferences(id);
      if ("status" in references) redirect(partnerUrl(query));

      screen = mode === "harga"
        ? <PriceReferenceEditor key={partner.id} partner={partner} references={references} query={query}
            products={(await getActiveProducts()).map(({ id, name, unit }) => ({ value: id, label: name, unit }))} />
        : <PartnerDetail partner={partner} references={references} query={query} />;
    }
  } else {
    if (list.page !== query.page) redirect(partnerUrl(query));
    const hasPartners = list.total > 0 || Boolean((query.q || query.type) && (await getPartners({ page_size: 1 })).total);
    screen = <PartnerList result={list} query={query} hasPartners={hasPartners} />;
  }

  return <PageDataSnapshot cacheKey={cacheKey}>{screen}</PageDataSnapshot>;
}
