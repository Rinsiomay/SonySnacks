"use client";

import { CalendarDays, ListFilter, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import { Button } from "@/components/shared/button";
import { ProductPicker, type PickerOption } from "@/components/shared/entity-picker";
import { SelectField, TextField } from "@/components/shared/field";
import { isReceiptDate } from "@/lib/stock-receipt-input";
import type { TransactionQuery } from "@/lib/transactions";

import { shortDate, transactionLabels } from "./transaction-display";
import { transactionsUrl } from "./transaction-url";

const fieldClassName = "border-0! bg-transparent p-0!";
const controlClassName = "border-asah-line!";
type DateRange = Pick<TransactionQuery, "from" | "to">;

function DateRangeField({ value, onApply }: { value: DateRange; onApply: (dates: DateRange) => void }) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const label = value.from && value.to
    ? shortDate.formatRange(new Date(value.from), new Date(value.to)) : "Semua tanggal";

  function close() {
    setOpen(false);
    setError("");
    trigger.current?.focus();
  }

  return (
    <div className="relative min-w-0 space-y-asah-6" onKeyDown={event => {
      if (event.key === "Escape" && open) close();
    }}>
      <label htmlFor={id} className="block text-[13px] leading-snug font-semibold">Rentang tanggal</label>
      <button
        ref={trigger} id={id} aria-expanded={open} aria-describedby={id + "-value"} aria-controls={open ? id + "-dates" : undefined} type="button"
        onClick={() => open ? close() : setOpen(true)}
        className="flex min-h-[46px] w-full cursor-pointer items-center gap-asah-8 rounded-lg border border-asah-line bg-asah-white px-asah-10 text-left text-[13px] font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-asah-blue min-[810px]:text-sm"
      >
        <CalendarDays aria-hidden="true" size={16} className="shrink-0 text-asah-text-secondary" />
        <span id={id + "-value"} className="min-w-0 flex-1 wrap-break-word">{label}</span>
      </button>
      {open && (
        <form
          id={id + "-dates"} noValidate
          className="absolute top-full left-0 z-10 mt-asah-6 grid w-[min(320px,calc(100vw-72px))] gap-asah-10 rounded-xl border border-asah-line bg-asah-white p-asah-12 shadow-lg"
          onSubmit={event => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const from = String(data.get("from"));
            const to = String(data.get("to"));
            if (!isReceiptDate(from, "9999-12-31") || !isReceiptDate(to, "9999-12-31") || from > to) {
              setError("Isi kedua tanggal. Tanggal akhir harus sama dengan atau setelah tanggal awal.");
              return;
            }
            onApply({ from, to });
            close();
          }}
        >
          <TextField label="Tanggal awal" type="date" name="from" defaultValue={value.from} aria-invalid={Boolean(error)} fieldClassName={fieldClassName} controlClassName={controlClassName} />
          <TextField label="Tanggal akhir" type="date" name="to" defaultValue={value.to} aria-invalid={Boolean(error)} fieldClassName={fieldClassName} controlClassName={controlClassName} />
          {error && <p role="alert" className="text-xs text-asah-error">{error}</p>}
          <div className="flex flex-wrap justify-between gap-asah-8">
            <Button size="sm" variant="ghost" onClick={() => { onApply({}); close(); }}>Semua tanggal</Button>
            <Button size="sm" type="submit">Terapkan</Button>
          </div>
        </form>
      )}
    </div>
  );
}

export function TransactionFilters({ query, products }: { query: TransactionQuery; products: readonly PickerOption[] }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const partnerInput = useRef<HTMLInputElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const dates = useRef<DateRange>({ from: query.from, to: query.to });
  const { from, to, type, product_id, partner_name, page_size } = query;

  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => { dates.current = { from, to }; }, [from, to]);
  useEffect(() => {
    const select = form.current?.elements.namedItem("type");
    if (select instanceof HTMLSelectElement) select.value = type ?? "";
  }, [type]);
  useEffect(() => {
    const select = form.current?.elements.namedItem("product_id");
    if (select instanceof HTMLSelectElement) select.value = product_id ?? "";
  }, [product_id]);
  useEffect(() => {
    if (partnerInput.current && document.activeElement !== partnerInput.current) {
      partnerInput.current.value = partner_name ?? "";
    }
  }, [partner_name]);

  function apply(range = dates.current) {
    window.clearTimeout(timer.current);
    if (!form.current) return;
    const data = new FormData(form.current);
    router.replace(transactionsUrl({
      ...range, page_size,
      type: String(data.get("type") ?? "") as TransactionQuery["type"],
      product_id: String(data.get("product_id") ?? ""),
      partner_name: String(data.get("partner_name") ?? "").trim(),
    }), { scroll: false });
  }

  return (
    <div className="grid min-w-0 gap-x-asah-10 gap-y-asah-12 min-[360px]:grid-cols-2 lg:grid-cols-4">
      <DateRangeField value={{ from, to }} onApply={value => { dates.current = value; apply(value); }} />
      <form ref={form} role="search" aria-label="Filter transaksi" className="contents" onSubmit={event => { event.preventDefault(); apply(); }}>
        <SelectField
          label="Jenis transaksi" name="type" defaultValue={type ?? ""}
          leading={<ListFilter size={16} />}
          fieldClassName={fieldClassName}
          controlClassName={controlClassName + (type === "penyesuaian_stok" ? " max-[430px]:[&>span:first-child]:hidden" : "")}
          onChange={() => apply()}
          className="ps-asah-8! pe-asah-32! text-[13px]! min-[810px]:text-sm!"
        >
          <option value="">Semua jenis</option>
          {Object.entries(transactionLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </SelectField>
        <ProductPicker
          name="product_id" required={false} placeholder="Semua produk" defaultValue={product_id ?? ""}
          options={products} fieldClassName={fieldClassName + " col-span-full lg:col-span-1"} controlClassName={controlClassName}
          onChange={() => apply()}
        />
        <TextField
          ref={partnerInput} label="Cari nama mitra" name="partner_name" type="search" autoComplete="off" defaultValue={partner_name}
          placeholder="Contoh: Toko A" maxLength={150} leading={<Search size={16} />}
          fieldClassName={fieldClassName + " col-span-full lg:col-span-1"} controlClassName={controlClassName}
          onChange={() => {
            window.clearTimeout(timer.current);
            timer.current = window.setTimeout(() => apply(), 250);
          }}
        />
      </form>
    </div>
  );
}
