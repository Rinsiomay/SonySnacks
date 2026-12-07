import { Info, Mail, Pencil, Plus, Tag } from "lucide-react";
import Link from "next/link";

import { buttonClassName } from "@/components/shared/button";
import { FeedbackState } from "@/components/shared/feedback-state";
import { PageHeader } from "@/components/shared/page-header";
import type { Partner, PriceReference } from "@/lib/partners";

import { PartnerBackLink } from "./partner-back-link";
import { PartnerTypeBadge } from "./partner-list";
import { partnerUrl, type PartnerView } from "./partner-url";

const rupiah = new Intl.NumberFormat("id-ID");

export function PartnerDetail({ partner, references, query }: { partner: Partner; references: PriceReference[]; query: PartnerView }) {
  const detail = { ...query, partner: partner.id };
  const editorHref = partnerUrl({ ...detail, mode: "harga" });

  return (
    <>
      <PartnerBackLink href={partnerUrl(query)} label="Mitra" />
      <PageHeader variant="plain" breadcrumb={<span className="font-bold uppercase">Detail mitra</span>} title={partner.name} description={partner.code} />
      <section aria-labelledby="partner-profile" className="grid min-w-0 gap-asah-12 rounded-2xl border border-asah-line bg-asah-white p-asah-16">
        <div className="flex min-w-0 flex-wrap items-center gap-asah-8">
          <PartnerTypeBadge type={partner.type} />
          <h2 id="partner-profile" className="text-lg font-bold">Profil mitra</h2>
          <Link href={partnerUrl({ ...detail, mode: "edit" })} className={buttonClassName({ variant: "secondary", size: "sm", className: "ml-auto border-asah-line!" })}>
            <Pencil size={15} className="text-asah-action-strong" aria-hidden="true" /> Edit mitra
          </Link>
        </div>
        <dl className="grid min-w-0 gap-asah-12 border-t border-asah-line pt-asah-12 min-[810px]:grid-cols-[minmax(0,1fr)_minmax(0,2.5fr)]">
          <div className="grid content-start gap-asah-4">
            <dt className="text-xs text-asah-text-secondary">Kontak</dt>
            <dd className="flex min-w-0 items-start gap-asah-6 text-[13px] wrap-anywhere">
              {partner.contact && <Mail size={15} className="mt-0.5 shrink-0" aria-hidden="true" />}
              <span>{partner.contact ?? "Belum ada kontak"}</span>
            </dd>
          </div>
          <div className="grid content-start gap-asah-4">
            <dt className="text-xs text-asah-text-secondary">Catatan ketentuan</dt>
            <dd className="text-[13px] wrap-anywhere whitespace-pre-line">{partner.terms_note ?? "Belum ada catatan"}</dd>
          </div>
        </dl>
      </section>
      <section aria-labelledby="price-references" className="grid min-w-0 gap-asah-12 rounded-2xl border border-asah-line bg-asah-white p-asah-16">
        <div className="flex flex-wrap items-center justify-between gap-asah-8">
          <div className="grid gap-asah-4">
            <h2 id="price-references" className="text-xl font-bold tracking-tight">Harga acuan</h2>
            <p className="text-xs text-asah-text-secondary">{references.length} produk{references.length ? " · Tersimpan" : ""}</p>
          </div>
          {references.length > 0 && <Link href={editorHref} className={buttonClassName({ className: "w-full min-[810px]:w-fit" })}>
            <Tag size={16} aria-hidden="true" /> Kelola harga acuan
          </Link>}
        </div>
        <p className="flex items-start gap-asah-8 rounded-lg bg-asah-info-bg p-asah-10 text-[13px] text-asah-info">
          <Info size={16} className="shrink-0" aria-hidden="true" />
          Harga acuan otomatis mengisi harga jual awal pada transaksi baru dan bisa diubah saat mencatat penjualan.
        </p>
        {references.length ? (
          <table aria-labelledby="price-references" className="w-full table-fixed border-separate border-spacing-0 text-left text-[13px]">
            <thead className="sr-only bg-asah-cream text-xs min-[810px]:not-sr-only">
              <tr>
                <th scope="col" className="rounded-l-lg px-asah-10 py-asah-8">Produk</th>
                <th scope="col" className="rounded-r-lg px-asah-10 py-asah-8 text-right">Harga per satuan</th>
              </tr>
            </thead>
            <tbody>
              {references.map(({ product_id, name, unit, sale_price }) => (
                <tr key={product_id} className="[&:last-child>td]:border-b-0 [&>td]:border-b [&>td]:border-asah-line [&>td]:px-asah-10 [&>td]:py-asah-10">
                  <td className="font-semibold wrap-anywhere">{name}</td>
                  <td className="text-right wrap-anywhere"><span className="font-semibold">Rp{rupiah.format(BigInt(sale_price))}</span><span className="text-asah-text-secondary">/{unit}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <FeedbackState state="empty" variant="embedded" icon={Tag} title="Belum ada harga acuan"
            description={`Tambahkan harga jual khusus untuk produk yang dibeli ${partner.name}.`}
            action={{ label: "Tambah harga acuan", href: editorHref, icon: Plus, appearance: "primary" }} />
        )}
      </section>
    </>
  );
}
