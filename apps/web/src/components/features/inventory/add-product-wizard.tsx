"use client";

import { ArrowLeft, ArrowRight, Check, CircleCheck } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { Button, buttonClassName } from "@/components/shared/button";
import type { ProductList } from "@/lib/products";

import { saveNewProduct, uploadNewProductPhoto } from "./add-product-actions";
import { ProductInformationFields, ProductReview, ProductStockFields, type ProductPhoto } from "./add-product-steps";
import { productsUrl } from "./product-url";
import { informationFields, initialProductDraft, stockFields, validateProductDraft, validateProductPhoto, type ProductDraft, type ProductErrors, type ProductField } from "./product-draft";

const steps = [
  { title: "Informasi produk", description: "Isi informasi dasar dan unggah foto produk." },
  { title: "Stok dan modal", description: "Tentukan satuan, stok awal, serta harga beli dan harga jual per satuan." },
  { title: "Periksa & simpan", description: "Periksa kembali data produk sebelum menyimpan." },
] as const;

type Step = 0 | 1 | 2;
type SavedProduct = Extract<Awaited<ReturnType<typeof saveNewProduct>>, { product: unknown }>["product"];

function firstError(errors: ProductErrors, fields: readonly ProductField[]) {
  return fields.find(field => errors[field]);
}

function ProductSteps({ current }: { current: Step | 3 }) {
  return (
    <ol aria-label="Langkah tambah produk" className="grid grid-cols-3 gap-asah-6 rounded-2xl border border-asah-line bg-asah-white p-asah-10 min-[810px]:flex min-[810px]:gap-asah-10 min-[810px]:px-asah-16 min-[810px]:py-asah-14">
      {steps.map(({ title }, index) => {
        const done = index < current;
        const active = index === current;
        const marker = done ? "bg-asah-success-bg text-asah-success" : active ? "bg-asah-action-strong text-asah-white" : "bg-asah-surface text-asah-text-secondary";
        return (
          <li
            key={title} aria-current={active ? "step" : undefined}
            className="flex min-w-0 flex-col items-center gap-asah-5 text-center min-[810px]:flex-row min-[810px]:gap-asah-8 min-[810px]:text-left min-[810px]:not-last:grow min-[810px]:not-last:after:ml-asah-4 min-[810px]:not-last:after:h-px min-[810px]:not-last:after:grow min-[810px]:not-last:after:bg-asah-line"
          >
            <span aria-hidden="true" className={`grid size-[30px] shrink-0 place-items-center rounded-full text-xs font-semibold ${marker}`}>
              {done ? <CircleCheck size={16} /> : `0${index + 1}`}
            </span>
            <span className={`text-[10px] leading-tight font-semibold wrap-break-word min-[810px]:text-sm ${active ? "text-asah-action-strong" : ""}`}>
              {title}{done && <span className="sr-only">, selesai</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function ProductSaved({ product }: { product: SavedProduct }) {
  return (
    <section className="grid gap-asah-10 rounded-2xl bg-asah-success-bg p-asah-18" aria-labelledby="product-step-heading">
      <span className="grid size-asah-36 place-items-center text-asah-success">
        <CircleCheck aria-hidden="true" size={20} />
      </span>
      <h2 id="product-step-heading" tabIndex={-1} className="text-[17px] leading-tight font-bold min-[810px]:text-[21px]">
        Produk berhasil disimpan
      </h2>
      <p className="text-[13px] leading-[1.45] wrap-break-word text-asah-text-secondary">
        {product.name} sudah ditambahkan ke Produk &amp; Stok dengan stok awal {new Intl.NumberFormat("id-ID").format(product.stock)} {product.unit}.
      </p>
      <Link href={productsUrl({ product: product.id })} className={buttonClassName({ className: "justify-self-start" })}>
        <ArrowRight size={16} aria-hidden="true" /> Lihat produk
      </Link>
    </section>
  );
}

export function AddProductWizard({ options, backHref }: { options: ProductList["options"]; backHref: string }) {
  const [step, setStep] = useState<Step>(0);
  const [draft, setDraft] = useState(initialProductDraft);
  const [errors, setErrors] = useState<ProductErrors>({});
  const [photo, setPhoto] = useState<ProductPhoto | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saved, setSaved] = useState<SavedProduct | null>(null);
  const [focus, setFocus] = useState<{ target: ProductField | "heading" } | null>(null);
  const inFlight = useRef(false);
  const saveKey = useRef<string | null>(null);

  useEffect(() => {
    if (focus) document.getElementById(focus.target === "heading" ? "product-step-heading" : `product-${focus.target}`)?.focus();
  }, [focus, step, saved]);

  useEffect(() => () => {
    if (photo) URL.revokeObjectURL(photo.preview);
  }, [photo]);

  function change(field: keyof ProductDraft, value: string) {
    setDraft(current => ({ ...current, [field]: value }));
    setErrors(current => ({ ...current, [field]: undefined }));
    setFocus(null);
    saveKey.current = null;
  }

  function goTo(next: Step, target: ProductField | "heading" = "heading") {
    setStep(next);
    setFocus({ target });
    setSaveError("");
  }

  async function choosePhoto(file: File) {
    if (inFlight.current) return;
    const error = validateProductPhoto(file);
    setErrors(current => ({ ...current, photo: error }));
    if (error) return;
    const form = new FormData();
    form.set("file", file);
    inFlight.current = true;
    setUploading(true);
    try {
      const result = await uploadNewProductPhoto(form);
      if ("upload_id" in result) {
        setPhoto({ name: file.name, preview: URL.createObjectURL(file), uploadId: result.upload_id });
        saveKey.current = null;
      } else {
        setErrors(current => ({ ...current, photo: result.error }));
      }
    } catch {
      setErrors(current => ({ ...current, photo: "Foto gagal diunggah. Pilih foto lagi." }));
    } finally {
      inFlight.current = false;
      setUploading(false);
    }
  }

  function removePhoto() {
    setPhoto(null);
    setErrors(current => ({ ...current, photo: undefined }));
    saveKey.current = null;
  }

  async function advance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    const validation = validateProductDraft(draft, options);
    const currentErrors = { ...validation.errors, photo: errors.photo };
    const badInformation = firstError(currentErrors, informationFields);
    const badStock = firstError(currentErrors, stockFields);
    const badField = step === 0 ? badInformation : step === 1 ? badStock : badInformation ?? badStock;
    if (badField) {
      const fields = step === 0 ? informationFields : step === 1 ? stockFields : [...informationFields, ...stockFields];
      setErrors(previous => ({ ...previous, ...Object.fromEntries(fields.map(field => [field, currentErrors[field]])) }));
      goTo(informationFields.some(field => field === badField) ? 0 : 1, badField);
      return;
    }
    if (step < 2) {
      goTo(step === 0 ? 1 : 2);
      return;
    }

    const form = new FormData();
    for (const [key, value] of Object.entries(draft)) form.set(key, value);
    if (photo) form.set("photo_upload_id", photo.uploadId);
    saveKey.current ??= crypto.randomUUID();
    form.set("idempotency_key", saveKey.current);
    inFlight.current = true;
    setSaving(true);
    setSaveError("");
    try {
      const result = await saveNewProduct(form);
      if ("product" in result) {
        setSaved(result.product);
        setFocus({ target: "heading" });
      } else if ("errors" in result) {
        setErrors(result.errors);
        const field = firstError(result.errors, informationFields);
        goTo(field ? 0 : 1, field ?? firstError(result.errors, stockFields));
      } else {
        setSaveError(result.error);
      }
    } catch {
      setSaveError("Produk belum bisa disimpan. Coba lagi.");
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  const busy = uploading || saving;
  return (
    <>
      <ProductSteps current={saved ? 3 : step} />
      <div className="grid min-w-0 gap-asah-16 rounded-2xl border border-asah-line bg-asah-white p-asah-16 min-[810px]:p-asah-24">
        {saved ? <ProductSaved product={saved} /> : (
          <form className="grid min-w-0 gap-asah-16" onSubmit={advance} noValidate>
            <div className="grid gap-asah-5">
              <h2 id="product-step-heading" tabIndex={-1} className="text-[22px] leading-tight font-bold">{steps[step].title}</h2>
              <p className="text-[13px] leading-[1.45] text-asah-text-secondary">{steps[step].description}</p>
            </div>
            {step === 0 && (
              <ProductInformationFields
                draft={draft} options={options} errors={errors} change={change} photo={photo} uploading={uploading}
                choosePhoto={choosePhoto} removePhoto={removePhoto}
              />
            )}
            {step === 1 && <ProductStockFields draft={draft} options={options} errors={errors} change={change} />}
            {step === 2 && <ProductReview draft={draft} photo={photo} busy={busy} edit={goTo} />}
            {saveError && <p role="alert" className="rounded-lg bg-asah-error-bg p-asah-12 text-sm text-asah-error">{saveError}</p>}
            <div className="flex flex-wrap items-center justify-between gap-asah-8 border-t border-asah-line pt-asah-12">
              {step === 0 ? (
                <Link href={backHref} className={buttonClassName({ variant: "secondary" })}>
                  <ArrowLeft size={16} aria-hidden="true" /> Kembali
                </Link>
              ) : (
                <Button variant="secondary" disabled={busy} onClick={() => goTo(step === 2 ? 1 : 0)}>
                  <ArrowLeft size={16} aria-hidden="true" /> Kembali
                </Button>
              )}
              <Button type="submit" disabled={busy || (step === 1 && Boolean(firstError(errors, stockFields)))}>
                {step === 2 ? <><Check size={16} aria-hidden="true" /> {saving ? "Menyimpan…" : "Simpan produk"}</>
                  : <>Lanjut <ArrowRight size={16} aria-hidden="true" /></>}
              </Button>
            </div>
          </form>
        )}
      </div>
    </>
  );
}
