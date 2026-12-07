"use client";

import { Check, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";

import { Button } from "@/components/shared/button";
import { PageHeader } from "@/components/shared/page-header";
import { parseProductPrice } from "@/lib/product-price";
import type { Partner, PriceBatch, PriceReference } from "@/lib/partners";

import { submitPriceReferences } from "./partner-actions";
import { PartnerBackLink } from "./partner-back-link";
import { PartnerPriceRow, type PartnerPriceOption, type PartnerPriceRowProps, type PartnerPriceValues } from "./partner-price";
import { partnerUrl, type PartnerView } from "./partner-url";

const rupiah = new Intl.NumberFormat("id-ID");
type RowErrors = NonNullable<PartnerPriceRowProps["errors"]>;

export function PriceReferenceEditor({ partner, references, products, query }: {
  partner: Partner;
  references: PriceReference[];
  products: PartnerPriceOption[];
  query: PartnerView;
}) {
  const router = useRouter();
  const [rows, setRows] = useState<PartnerPriceValues[]>(() => references.length
    ? references.map(({ product_id, sale_price }) => ({ productId: product_id, salePrice: rupiah.format(BigInt(sale_price)) }))
    : [{ productId: "", salePrice: "" }]);
  const [errors, setErrors] = useState<Record<number, RowErrors>>({});
  const [problem, setProblem] = useState("");
  const [pending, startTransition] = useTransition();
  const form = useRef<HTMLFormElement>(null);
  const focusError = useRef(false);
  const backHref = partnerUrl({ ...query, partner: partner.id });
  const selectedIds = new Set(rows.map(({ productId }) => productId).filter(Boolean));
  const freeProducts = products.filter(({ value }) => !selectedIds.has(value));
  const changed = rows.flatMap((row, index) => {
    const price = parseProductPrice(row.salePrice.trim());
    if (references[index]?.sale_price === price) return [];
    return [{ index, row, price }];
  });

  useEffect(() => {
    if (!focusError.current || pending) return;
    focusError.current = false;
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]:not(:disabled)')?.focus();
  }, [errors, pending]);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!changed.length || pending) return;

    setProblem("");
    const items: PriceBatch["items"] = [];
    const fieldErrors: Record<number, RowErrors> = {};
    for (const { index, row, price } of changed) {
      const { productId, salePrice } = row;
      if (productId && price !== null) {
        items.push({ product_id: productId, sale_price: price });
        continue;
      }
      const messages: RowErrors = {};
      if (!productId) messages.productId = "Pilih produk yang tersedia.";
      if (price === null) {
        messages.salePrice = salePrice.trim()
          ? "Masukkan harga rupiah dalam bilangan bulat yang valid."
          : "Harga jual per satuan wajib diisi.";
      }
      fieldErrors[index] = messages;
    }
    if (Object.keys(fieldErrors).length) {
      focusError.current = true;
      setErrors(fieldErrors);
      return;
    }

    startTransition(async () => {
      const result = await submitPriceReferences(partner.id, { items }, query.demo);
      if (!("status" in result)) {
        router.push(backHref);
        return;
      }
      const messages: Record<number, RowErrors> = {};
      for (const { path, message } of result.errors ?? []) {
        const match = /^\/items\/(\d+)\/(product_id|sale_price)$/.exec(path);
        if (!match) continue;
        const destination = changed[Number(match[1])];
        if (!destination) continue;
        const key = match[2] === "product_id" ? "productId" : "salePrice";
        messages[destination.index] = { ...messages[destination.index], [key]: message };
      }
      focusError.current = Boolean(Object.keys(messages).length);
      setErrors(messages);
      if (!Object.keys(messages).length) setProblem(result.detail);
    });
  }

  return (
    <>
      <PartnerBackLink href={backHref} label={`Mitra / ${partner.name}`} />
      <PageHeader variant="plain" breadcrumb={<span className="font-bold uppercase">Harga acuan</span>} title="Kelola Harga Acuan"
        description={`${partner.name} · ${partner.type === "toko" ? "Toko" : "Sales"} · ${partner.code}`} />
      <form ref={form} onSubmit={save} noValidate aria-labelledby="batch-heading" className="grid min-w-0 gap-asah-12 rounded-2xl border border-asah-line bg-asah-white p-asah-16">
        <header className="grid gap-asah-4">
          <h2 id="batch-heading" className="text-xl font-bold tracking-tight">Harga jual khusus</h2>
          <p className="text-[13px] text-asah-text-secondary">Edit harga produk di barisnya. Pemilih produk hanya menawarkan produk yang belum ada di daftar.</p>
        </header>
        {problem && <p role="alert" className="text-sm text-asah-error">{problem}</p>}
        <fieldset className="grid min-w-0 gap-asah-10" disabled={pending}>
          <legend className="sr-only">Daftar harga jual khusus</legend>
          {rows.map((row, index) => {
            const previous = references[index];
            const options = previous
              ? [{ value: previous.product_id, label: previous.name, unit: previous.unit }]
              : products.filter(({ value }) => value === row.productId || !selectedIds.has(value));
            return (
              <div key={index} className="grid min-w-0 gap-asah-4" role="group" aria-label={previous?.name ?? `Harga acuan baru ${index - references.length + 1}`}>
                <p className={`px-asah-4 text-[11px] font-bold uppercase ${previous ? "text-asah-success" : "text-asah-action-strong"}`}>{previous ? "Tersimpan" : "Baru · Belum disimpan"}</p>
                <PartnerPriceRow value={row} options={options} errors={errors[index]} productLocked={Boolean(previous)}
                  onChange={(value) => {
                    setRows((previousRows) => previousRows.map((entry, position) => position === index ? value : entry));
                    setErrors((existing) => {
                      const next = { ...existing };
                      delete next[index];
                      return next;
                    });
                  }} />
              </div>
            );
          })}
        </fieldset>
        <Button variant="secondary" className="w-fit border-asah-line! text-asah-action-strong!" disabled={pending || freeProducts.length <= rows.filter(({ productId }) => !productId).length}
          onClick={() => setRows((previous) => [...previous, { productId: "", salePrice: "" }])}>
          <Plus size={16} aria-hidden="true" /> Tambah harga acuan
        </Button>
        <footer className="flex min-w-0 flex-wrap items-center gap-asah-8 border-t border-asah-line pt-asah-10">
          <p className="w-full text-[13px] text-asah-text-secondary min-[810px]:mr-auto min-[810px]:w-auto">Simpan perubahan untuk menyimpan semua baris sekaligus.</p>
          <Button variant="secondary" className="border-asah-line!" disabled={pending} onClick={() => router.push(backHref)}>Batal</Button>
          <Button type="submit" className="ml-auto min-[810px]:ml-0" disabled={pending || !changed.length}>
            <Check size={16} aria-hidden="true" /> Simpan perubahan
          </Button>
        </footer>
      </form>
    </>
  );
}
