"use client";

import { ArrowLeft, LockKeyhole, Plus, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";

import { Button, buttonClassName } from "@/components/shared/button";
import { TextField } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import type { ProductOption, ProductOptionKind } from "@/lib/products";

import { updateProductOption } from "./product-option-actions";

type Operation = { action: "add" } | { action: "rename"; original: string } | { action: "delete"; original: string };
type OptionError = { message: string; status?: "locked" | "field" };

function OptionList({ kind, options }: { kind: ProductOptionKind; options: ProductOption[] }) {
  const label = kind === "category" ? "Kategori" : "Satuan";
  const nameLabel = label.toLowerCase();
  const [operation, setOperation] = useState<Operation | null>(null);
  const [error, setError] = useState<OptionError>();
  const [pending, startTransition] = useTransition();
  const field = useRef<HTMLInputElement>(null);
  const add = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const headingId = `manage-product-${kind}`;

  useEffect(() => {
    if (operation) {
      (operation.action === "delete" ? cancel.current : field.current)?.focus();
    } else if (opener.current) {
      (opener.current.isConnected ? opener.current : add.current)?.focus();
      opener.current = null;
    }
  }, [operation]);

  function open(next: Operation, trigger: HTMLButtonElement) {
    opener.current = trigger;
    setError(undefined);
    setOperation(next);
  }

  function close() {
    setOperation(null);
    setError(undefined);
  }

  function submit(event: FormEvent<HTMLFormElement>, current: Operation) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    setError(undefined);

    startTransition(async () => {
      try {
        const result = await updateProductOption(current.action === "delete" ? { ...current, kind } : { ...current, kind, name });
        if (!result || !("code" in result)) {
          close();
          return;
        }
        switch (result.code) {
          case "OPTION_IN_USE":
            setError({ status: "locked", message: "Pilihan sedang dipakai. Ubah nama dan Hapus aktif kembali saat pilihan dipakai 0 produk." });
            break;
          case "DUPLICATE_NAME":
            setError({ status: "field", message: `${label} “${name.toLocaleLowerCase("id-ID")}” sudah ada.` });
            field.current?.focus();
            break;
          case "VALIDATION_ERROR":
            setError({ status: "field", message: `Masukkan nama ${nameLabel}.` });
            field.current?.focus();
            break;
          default: setError({ message: "Pilihan ini sudah tidak tersedia. Periksa daftar terbaru." });
        }
      } catch {
        setError({ message: "Perubahan belum dapat dikonfirmasi. Periksa daftar sebelum mencoba lagi." });
      }
    });
  }

  function nameForm(current: Exclude<Operation, { action: "delete" }>) {
    const adding = current.action === "add";
    return (
      <form className="grid gap-asah-8 rounded-lg bg-asah-surface p-asah-12" onSubmit={event => submit(event, current)}>
        <TextField
          ref={field}
          label={`Nama ${nameLabel}`}
          name="name"
          autoComplete="off"
          required
          disabled={pending}
          defaultValue={adding ? "" : current.original}
          error={error?.status === "field" ? error.message : undefined}
          onChange={() => setError(undefined)}
          fieldClassName="border-0! bg-transparent p-0!"
        />
        <div className="flex flex-wrap justify-end gap-asah-8">
          <Button variant="secondary" size="sm" disabled={pending} onClick={close}>Batal</Button>
          <Button type="submit" size="sm" disabled={pending}>{pending ? "Menyimpan…" : adding ? "Tambah" : "Simpan nama"}</Button>
        </div>
      </form>
    );
  }

  return (
    <section aria-labelledby={headingId} className="grid min-w-0 content-start gap-asah-8 rounded-2xl border border-asah-line bg-asah-white p-asah-14 min-[810px]:p-asah-16">
      <div className="flex flex-wrap items-center justify-between gap-asah-8">
        <h3 id={headingId} className="text-[17px] font-bold">{label}</h3>
        {operation?.action !== "add" && (
          <Button ref={add} variant="secondary" size="sm" disabled={pending} onClick={event => open({ action: "add" }, event.currentTarget)}>
            <Plus aria-hidden="true" size={16} /> Tambah {nameLabel}
          </Button>
        )}
      </div>
      {error && error.status !== "field" && (
        <p role="alert" className={`rounded-lg p-asah-12 text-[13px] ${error.status === "locked" ? "bg-asah-warning-bg text-asah-warning" : "bg-asah-error-bg text-asah-error"}`}>
          {error.message}
        </p>
      )}
      {operation?.action === "add" && nameForm(operation)}
      {options.length === 0 ? (
        <p className="border-t border-asah-line pt-asah-12 pb-asah-4 text-sm text-asah-text-secondary">Belum ada {nameLabel}.</p>
      ) : (
        <ul>
          {options.map(option => {
            const locked = option.product_count > 0;
            const editing = operation && "original" in operation && operation.original === option.name ? operation : null;
            return (
              <li key={option.name} className="grid min-w-0 gap-asah-8 border-t border-asah-line py-asah-10">
                <div className="flex min-w-0 flex-col gap-asah-6 min-[1150px]:flex-row min-[1150px]:items-center min-[1150px]:justify-between">
                  <div className="min-w-0">
                    <p className="flex items-center gap-asah-6 text-sm font-semibold wrap-anywhere">
                      {locked && <LockKeyhole aria-hidden="true" className="shrink-0 text-asah-text-secondary" size={14} />}
                      {option.name}
                    </p>
                    <p className="text-xs text-asah-text-secondary">
                      {locked ? "Dipakai " : ""}{option.product_count.toLocaleString("id-ID")} produk
                    </p>
                  </div>
                  {!editing && (
                    <div className="flex shrink-0 flex-wrap gap-asah-8">
                      <Button
                        variant="secondary" size="sm" disabled={locked || pending}
                        aria-label={`Ubah nama ${option.name}`}
                        onClick={event => open({ action: "rename", original: option.name }, event.currentTarget)}
                      >Ubah nama</Button>
                      <Button
                        variant="secondary" size="sm" disabled={locked || pending}
                        aria-label={`Hapus ${option.name}`}
                        onClick={event => open({ action: "delete", original: option.name }, event.currentTarget)}
                      >Hapus</Button>
                    </div>
                  )}
                </div>
                {editing?.action === "rename" && nameForm(editing)}
                {editing?.action === "delete" && (
                  <form className="grid gap-asah-8 rounded-lg bg-asah-surface p-asah-12" onSubmit={event => submit(event, editing)}>
                    <div className="flex items-start gap-asah-10 rounded-lg bg-asah-warning-bg p-asah-12 text-[13px] text-asah-warning">
                      <TriangleAlert aria-hidden="true" className="shrink-0" size={18} />
                      <div className="grid gap-asah-4 wrap-anywhere">
                        <p className="font-bold">Hapus {nameLabel} {option.name}?</p>
                        <p>{label} ini tidak dipakai produk dan akan dihapus dari pilihan.</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap justify-end gap-asah-8">
                      <Button ref={cancel} variant="secondary" size="sm" disabled={pending} onClick={close}>Batal</Button>
                      <Button type="submit" variant="danger" size="sm" disabled={pending} className="bg-asah-error! text-asah-white! hover:bg-asah-error/90!">
                        {pending ? "Menghapus…" : `Hapus ${nameLabel}`}
                      </Button>
                    </div>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function ProductOptionsPanel({ categories, units, backHref }: { categories: ProductOption[]; units: ProductOption[]; backHref: string }) {
  const options = [...categories, ...units];
  const allLocked = options.length > 0 && options.every(option => option.product_count > 0);
  return (
    <>
      <PageHeader
        title="Produk & Stok"
        breadcrumb={<p className="font-bold uppercase">Workspace inventori</p>}
        description="Kelola produk, stok, dan harga beli per satuan."
        variant="plain"
      />
      <section aria-labelledby="manage-product-title" className="grid gap-asah-12 min-[810px]:gap-asah-16">
        <Link href={backHref} className={buttonClassName({ variant: "ghost", size: "sm", className: "justify-self-start px-0! text-asah-action-strong!" })}>
          <ArrowLeft aria-hidden="true" size={16} /> Kembali ke daftar produk
        </Link>
        <div className="grid gap-asah-5">
          <h2 id="manage-product-title" className="text-[22px] leading-tight font-bold min-[810px]:text-2xl">Kelola pilihan produk</h2>
          <p className="text-[13px] text-asah-text-secondary">Atur kategori dan satuan untuk formulir produk.</p>
        </div>
        {allLocked && (
          <div className="flex items-start gap-asah-10 rounded-lg bg-asah-warning-bg p-asah-12 text-[13px] text-asah-warning">
            <TriangleAlert aria-hidden="true" className="shrink-0" size={18} />
            <div>
              <p className="font-bold">Pilihan sedang dipakai</p>
              <p>Ubah nama dan Hapus aktif kembali saat pilihan dipakai 0 produk.</p>
            </div>
          </div>
        )}
        <div className="grid items-start gap-asah-12 min-[810px]:grid-cols-2 min-[810px]:gap-asah-16">
          <OptionList kind="category" options={categories} />
          <OptionList kind="unit" options={units} />
        </div>
      </section>
    </>
  );
}
