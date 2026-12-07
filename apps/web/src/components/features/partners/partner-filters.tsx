"use client";

import { Search, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

import { TextField } from "@/components/shared/field";
import type { Partner } from "@/lib/partners";

import { partnerUrl, type PartnerView } from "./partner-url";

const types = [
  { value: undefined, label: "Semua" },
  { value: "toko", label: "Toko" },
  { value: "sales", label: "Sales" },
] as const;

export function PartnerFilters({ q = "", type, page_size, demo }: PartnerView) {
  const router = useRouter();
  const search = useRef<HTMLInputElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const selected = useRef(type);

  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (search.current && search.current !== document.activeElement) search.current.value = q;
  }, [q]);
  useEffect(() => { selected.current = type; }, [type]);

  function apply(nextType: Partner["type"] | undefined) {
    window.clearTimeout(timer.current);
    selected.current = nextType;
    router.replace(partnerUrl({ q: search.current?.value.trim(), type: nextType, page_size, demo }), { scroll: false });
  }

  return (
    <form
      role="search"
      aria-label="Cari mitra"
      onSubmit={(event) => { event.preventDefault(); apply(selected.current); }}
      className="grid min-w-0 gap-asah-10 min-[810px]:grid-cols-[minmax(0,2fr)_minmax(215px,1fr)]"
    >
      <TextField
        ref={search}
        name="q"
        type="search"
        label="Cari nama mitra"
        placeholder="Contoh: Toko A"
        autoComplete="off"
        leading={<Search size={19} />}
        defaultValue={q}
        fieldClassName="border-0! bg-transparent p-0!"
        controlClassName="border-asah-line!"
        className="[&::-webkit-search-cancel-button]:appearance-none"
        onChange={() => {
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => apply(selected.current), 250);
        }}
        endControl={q && (
          <button type="button" aria-label="Bersihkan kata pencarian" className="grid size-asah-44 shrink-0 cursor-pointer place-items-center rounded-lg hover:bg-asah-surface focus-visible:outline-2 focus-visible:outline-asah-blue" onClick={() => {
            if (search.current) {
              search.current.value = "";
              search.current.focus();
            }
            apply(selected.current);
          }}>
            <X size={16} aria-hidden="true" />
          </button>
        )}
      />
      <fieldset className="grid min-w-0 content-start gap-asah-6">
        <legend className="mb-asah-6 text-[13px] font-semibold">Jenis mitra</legend>
        <div className="grid grid-cols-3 rounded-lg border border-asah-line bg-asah-white">
          {types.map(({ value, label }) => (
            <button
              key={label}
              type="button"
              aria-pressed={type === value}
              onClick={() => apply(value)}
              className="min-h-asah-44 cursor-pointer rounded-md px-asah-4 text-[13px] font-semibold hover:bg-asah-surface focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-asah-blue aria-pressed:bg-asah-cream aria-pressed:text-asah-action-strong"
            >
              {label}
            </button>
          ))}
        </div>
      </fieldset>
    </form>
  );
}
