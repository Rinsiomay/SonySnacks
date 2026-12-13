import { ArrowRight, Mail, Plus, Search, Store, UserRound, Users, X } from "lucide-react";
import Link from "next/link";

import { buttonClassName } from "@/components/shared/button";
import { FeedbackState } from "@/components/shared/feedback-state";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination } from "@/components/shared/pagination";
import type { Partner, PartnerList as PartnerListResult } from "@/lib/partners";

import { PartnerFilters } from "./partner-filters";
import { partnerUrl, type PartnerView } from "./partner-url";

export function PartnerTypeBadge({ type }: { type: Partner["type"] }) {
  return <span className={`w-fit rounded-full px-asah-8 py-asah-4 text-xs font-semibold ${type === "toko" ? "bg-asah-cream text-asah-action-strong" : "bg-asah-info-bg text-asah-info"}`}>{type === "toko" ? "Toko" : "Sales"}</span>;
}

function Identity({ partner }: { partner: Partner }) {
  const Icon = partner.type === "toko" ? Store : UserRound;
  return (
    <div className="flex min-w-0 items-center gap-asah-8">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-asah-surface text-asah-action-strong">
        <Icon aria-hidden="true" size={17} />
      </span>
      <span className="grid min-w-0 gap-asah-4">
        <span className="font-semibold wrap-anywhere">{partner.name}</span>
        <span className="text-xs text-asah-text-secondary">{partner.code}</span>
      </span>
    </div>
  );
}

function DetailLink({ partner, query, mobile = false }: { partner: Partner; query: PartnerView; mobile?: boolean }) {
  return (
    <Link href={partnerUrl({ ...query, partner: partner.id })} aria-label={`Lihat detail ${partner.name}`} className={buttonClassName({ variant: "secondary", size: "sm", className: mobile ? "w-full border-asah-line!" : "border-asah-line! px-asah-8! whitespace-nowrap" })}>
      <ArrowRight size={16} className="shrink-0 text-asah-action-strong" aria-hidden="true" />
      Lihat detail
    </Link>
  );
}

export function PartnerList({ result, query, hasPartners }: { result: PartnerListResult; query: PartnerView; hasPartners: boolean }) {
  const { data, page, page_size, total } = result;
  const filtered = Boolean(query.q || query.type);
  const addHref = partnerUrl({ ...query, mode: "tambah" });

  return (
    <>
      <PartnersHeading />
      {hasPartners && (
        <Link href={addHref} className={buttonClassName({ className: "w-full min-[810px]:w-fit" })}>
          <Plus aria-hidden="true" size={17} /> Tambah mitra
        </Link>
      )}
      <section aria-labelledby="partners-heading" className="grid min-w-0 gap-asah-12 rounded-2xl border border-asah-line bg-asah-white p-asah-14 min-[810px]:p-asah-16">
        <div className="flex flex-wrap items-baseline justify-between gap-asah-8">
          <h2 id="partners-heading" className="text-xl font-bold tracking-tight">Daftar mitra</h2>
          <p role="status" className="text-xs text-asah-text-secondary">{total} {filtered && hasPartners ? "hasil" : "mitra"}</p>
        </div>
        <PartnerFilters {...query} />
        {data.length > 0 ? (
          <>
            <table className="hidden w-full table-fixed border-separate border-spacing-0 text-left text-[13px] min-[810px]:table" aria-labelledby="partners-heading">
              <colgroup><col /><col className="w-[15%]" /><col className="w-[26%]" /><col className="w-[133px]" /></colgroup>
              <thead className="bg-asah-cream text-xs">
                <tr>{["Nama mitra", "Jenis", "Kontak", "Aksi"].map((column) => (
                  <th key={column} scope="col" className="h-asah-44 px-asah-10 font-semibold first:rounded-l-lg last:rounded-r-lg">{column}</th>
                ))}</tr>
              </thead>
              <tbody>
                {data.map((partner) => (
                  <tr key={partner.id} className="[&:last-child>td]:border-b-0 [&>td]:border-b [&>td]:border-asah-line [&>td]:px-asah-10 [&>td]:py-asah-8">
                    <td><Identity partner={partner} /></td>
                    <td><PartnerTypeBadge type={partner.type} /></td>
                    <td className="wrap-anywhere">{partner.contact ?? "Belum ada kontak"}</td>
                    <td><DetailLink partner={partner} query={query} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="grid min-w-0 gap-asah-8 min-[810px]:hidden">
              {data.map((partner) => (
                <li key={partner.id} className="grid min-w-0 gap-asah-10 rounded-2xl border border-asah-line p-asah-12 text-[13px]">
                  <div className="flex min-w-0 items-center justify-between gap-asah-8">
                    <Identity partner={partner} /><PartnerTypeBadge type={partner.type} />
                  </div>
                  <div className="grid gap-asah-4 border-t border-asah-line pt-asah-8">
                    <span className="text-xs text-asah-text-secondary">Kontak</span>
                    <span className="flex items-start gap-asah-6 wrap-anywhere">
                      {partner.contact && <Mail size={15} className="mt-0.5 shrink-0" aria-hidden="true" />}
                      <span>{partner.contact ?? "Belum ada kontak"}</span>
                    </span>
                  </div>
                  <DetailLink mobile partner={partner} query={query} />
                </li>
              ))}
            </ul>
          </>
        ) : !hasPartners ? (
          <FeedbackState
            state="empty" variant="embedded" icon={Users}
            title="Belum ada mitra"
            description="Tambahkan toko atau sales agar bisa dipilih saat mencatat penjualan."
            action={{ href: addHref, label: "Tambah mitra", icon: Plus, appearance: "primary" }}
          />
        ) : (
          <FeedbackState
            state="empty" variant="embedded" icon={Search}
            title="Mitra tidak ditemukan"
            description="Coba kata kunci lain atau ubah jenis mitra."
            action={{ href: partnerUrl({ page_size, demo: query.demo }), label: "Hapus kriteria", icon: X, appearance: "outlined" }}
          />
        )}
        {total > page_size && <Pagination key={partnerUrl(query)} href={partnerUrl(query)} label="Paginasi mitra" page={page} lastPage={Math.ceil(total / page_size)} />}
      </section>
    </>
  );
}

export function PartnersHeading() {
  return (
    <PageHeader variant="plain" breadcrumb={<span className="font-bold uppercase">Workspace inventori</span>}
      title="Mitra" description="Kelola toko dan sales yang bisa dipilih saat mencatat penjualan." />
  );
}
