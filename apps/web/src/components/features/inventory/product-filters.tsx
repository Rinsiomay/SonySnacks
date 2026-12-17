"use client";

import { ListFilter, Search, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

import { SelectField, TextField } from "@/components/shared/field";
import type { ProductQuery } from "@/lib/products";

import { productsUrl } from "./product-url";

const fieldClassName = "border-0! bg-transparent p-0!";

const statuses = [
  { value: "active", label: "Aktif" },
  { value: "archived", label: "Arsip" },
] as const;

export function ProductFilters({
  q,
  category,
  status,
  categories,
  pageSize,
}: {
  q: string;
  category: string;
  status: NonNullable<ProductQuery["status"]>;
  categories: readonly string[];
  pageSize: number;
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const selected = useRef(status);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  useEffect(() => { selected.current = status; }, [status]);

  useEffect(() => {
    const input = formRef.current?.elements.namedItem("q");
    if (input instanceof HTMLInputElement && document.activeElement !== input) input.value = q;
  }, [q]);

  useEffect(() => {
    const select = formRef.current?.elements.namedItem("category");
    if (select instanceof HTMLSelectElement) select.value = category;
  }, [category]);

  function apply(form: HTMLFormElement) {
    window.clearTimeout(timer.current);
    const data = new FormData(form);
    router.replace(productsUrl({
      q: String(data.get("q") ?? "").trim(),
      category: String(data.get("category") ?? ""),
      status: selected.current,
      page_size: pageSize,
    }), { scroll: false });
  }

  return (
    <>
      <div role="group" aria-label="Status produk" className="grid w-full grid-cols-2 gap-asah-4 rounded-lg border border-asah-line p-[2px] min-[810px]:w-[260px]">
        {statuses.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={status === value}
            onClick={() => {
              selected.current = value;
              if (formRef.current) apply(formRef.current);
            }}
            className="min-h-asah-44 cursor-pointer rounded-md px-asah-4 text-[13px] font-medium hover:bg-asah-surface focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-asah-blue aria-pressed:bg-asah-cream aria-pressed:font-bold aria-pressed:text-asah-action-strong"
          >
            {label}
          </button>
        ))}
      </div>
      {status === "archived" && (
        <p className="text-[13px] leading-[1.45] text-asah-text-secondary">
          Produk arsip tidak tampil di katalog publik, bot, dan pencatatan baru. Stok dan riwayatnya tetap tersimpan.
        </p>
      )}
      <form
        ref={formRef}
        role="search"
        aria-label="Cari produk"
        className="grid min-w-0 gap-asah-10 min-[810px]:grid-cols-[minmax(0,1fr)_218px]"
        onSubmit={event => {
          event.preventDefault();
          apply(event.currentTarget);
        }}
      >
        <TextField
          label="Cari nama produk"
          name="q"
          type="search"
          autoComplete="off"
          defaultValue={q}
          placeholder="Contoh: Keripik Pisang"
          className="[&::-webkit-search-cancel-button]:appearance-none"
          leading={<Search size={20} />}
          fieldClassName={fieldClassName}
          controlClassName="border-asah-line!"
          onChange={event => {
            const form = event.currentTarget.form;
            window.clearTimeout(timer.current);
            if (form) timer.current = window.setTimeout(() => apply(form), 250);
          }}
          endControl={q && (
            <button
              type="button"
              aria-label="Bersihkan kata pencarian"
              className="grid min-h-11 min-w-11 shrink-0 cursor-pointer place-items-center rounded-lg text-asah-text-secondary hover:bg-asah-surface focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-asah-blue"
              onClick={() => {
                const form = formRef.current;
                const input = form?.elements.namedItem("q");
                if (!form || !(input instanceof HTMLInputElement)) return;
                input.value = "";
                input.focus();
                apply(form);
              }}
            >
              <X aria-hidden="true" size={16} />
            </button>
          )}
        />
        <SelectField
          label="Kategori"
          name="category"
          defaultValue={category}
          leading={<ListFilter size={20} />}
          fieldClassName={fieldClassName}
          controlClassName="border-asah-line!"
          onChange={event => {
            if (event.currentTarget.form) apply(event.currentTarget.form);
          }}
        >
          <option value="">Semua kategori</option>
          {category && !categories.includes(category) && <option value={category}>{category}</option>}
          {categories.map(option => <option key={option} value={option}>{option}</option>)}
        </SelectField>
      </form>
    </>
  );
}
