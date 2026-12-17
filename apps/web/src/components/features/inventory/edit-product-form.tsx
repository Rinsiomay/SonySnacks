"use client";

import { Check, CircleAlert, Info, LockKeyhole } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { Button, buttonClassName } from "@/components/shared/button";
import { SelectField, TextAreaField, TextField } from "@/components/shared/field";
import { CurrencyInput } from "@/components/shared/number-fields";
import { parseProductPrice } from "@/lib/product-price";
import type { Product, UpdateProductInput } from "@/lib/products";

import type { ProductPhoto } from "./add-product-steps";
import { saveProductEdit } from "./edit-product-action";
import { validateProductPhoto, type ProductErrors, type ProductField } from "./product-draft";
import { uploadProductPhoto } from "./product-photo-action";
import { ProductPhotoField } from "./product-photo-field";

const format = new Intl.NumberFormat("id-ID");
const bareField = "rounded-none! border-0! bg-transparent! p-0!";
const errorOrder = ["name", "category", "description", "photo", "purchase_price", "normal_sale_price"] as const;

export function EditProductForm({ product, categories, backHref, detailHref, savedHref }: {
  product: Product;
  categories: readonly string[];
  backHref: string;
  detailHref: string;
  savedHref: string;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState({
    name: product.name,
    category: product.category,
    description: product.description ?? "",
    purchase_price: format.format(BigInt(product.purchase_price)),
    normal_sale_price: product.normal_sale_price === null ? "" : format.format(BigInt(product.normal_sale_price)),
  });
  const [availableCategories, setAvailableCategories] = useState(categories);
  const [errors, setErrors] = useState<ProductErrors>({});
  const [uploadError, setUploadError] = useState("");
  const [photo, setPhoto] = useState<ProductPhoto | null | undefined>();
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [focus, setFocus] = useState<{ field: ProductField }>();
  const inFlight = useRef(false);
  const busy = uploading || saving;
  const restorePhoto = Boolean(errors.photo && photo && product.photo_url);

  useEffect(() => () => {
    if (photo) URL.revokeObjectURL(photo.preview);
  }, [photo]);
  useEffect(() => {
    if (focus && !busy) document.getElementById(`product-${focus.field}`)?.focus();
  }, [focus, busy]);

  function showErrors(next: ProductErrors) {
    setErrors(next);
    const field = errorOrder.find(key => next[key]);
    setFocus(field ? { field } : undefined);
  }

  function change(field: keyof typeof draft, value: string) {
    setDraft(current => ({ ...current, [field]: value }));
    setErrors(current => ({ ...current, [field]: undefined }));
    setFocus(undefined);
  }

  async function choosePhoto(file: File) {
    if (inFlight.current) return;
    const error = validateProductPhoto(file);
    setUploadError(error ?? "");
    if (error) return;
    const form = new FormData();
    form.set("file", file);
    inFlight.current = true;
    setUploading(true);
    try {
      const result = await uploadProductPhoto(form);
      if ("upload_id" in result) {
        setPhoto({ preview: URL.createObjectURL(file), name: file.name, uploadId: result.upload_id });
        setErrors(current => ({ ...current, photo: undefined }));
      } else {
        setUploadError(result.error);
      }
    } catch {
      setUploadError("Foto gagal diunggah. Pilih foto lagi.");
    } finally {
      inFlight.current = false;
      setUploading(false);
    }
  }

  function removePhoto() {
    setPhoto(restorePhoto ? undefined : null);
    setUploadError("");
    setErrors(current => ({ ...current, photo: undefined }));
    setFocus(undefined);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    setSaveError("");
    const name = draft.name.trim();
    const description = draft.description.trim() || null;
    const purchase = draft.purchase_price.trim();
    const purchasePrice = parseProductPrice(purchase);
    const sale = draft.normal_sale_price.trim();
    const salePrice = sale ? parseProductPrice(sale) : null;
    const next: ProductErrors = {};
    if (!name) next.name = "Masukkan nama produk.";
    if (!availableCategories.includes(draft.category)) {
      next.category = draft.category ? "Kategori ini sudah tidak tersedia. Pilih kategori lain." : "Pilih kategori produk.";
    }
    if (purchasePrice === null) {
      next.purchase_price = purchase.startsWith("-") ? "Harga beli tidak boleh negatif." : "Masukkan harga beli dalam rupiah, minimal Rp0.";
    }
    if (sale && salePrice === null) next.normal_sale_price = "Masukkan harga jual dalam rupiah, minimal Rp0.";
    if (errors.photo) next.photo = errors.photo;
    if (Object.keys(next).length) {
      showErrors(next);
      return;
    }

    const patch: UpdateProductInput = {};
    if (name !== product.name) patch.name = name;
    if (draft.category !== product.category) patch.category = draft.category;
    if (description !== product.description) patch.description = description;
    if (purchasePrice !== null && purchasePrice !== product.purchase_price) patch.purchase_price = purchasePrice;
    if (salePrice !== product.normal_sale_price) patch.normal_sale_price = salePrice;
    if (photo) patch.photo_upload_id = photo.uploadId;
    if (photo === null && product.photo_url) patch.photo_upload_id = null;

    inFlight.current = true;
    setSaving(true);
    let navigated = false;
    try {
      const result = await saveProductEdit(product.id, patch);
      if ("saved" in result) {
        router.replace(savedHref);
        navigated = true;
      } else if ("errors" in result) {
        if (result.categories) setAvailableCategories(result.categories);
        showErrors(result.errors);
      } else {
        setSaveError(result.error);
      }
    } catch {
      setSaveError("uncertain");
    } finally {
      if (!navigated) {
        inFlight.current = false;
        setSaving(false);
      }
    }
  }

  const photoPreview = photo === undefined && product.photo_url ? { preview: product.photo_url } : photo ?? null;
  return (
    <form onSubmit={submit} noValidate className="grid min-w-0 gap-asah-16 rounded-2xl border border-asah-line bg-asah-white p-asah-16 min-[810px]:p-asah-24">
      <fieldset disabled={busy} className="grid min-w-0 gap-asah-16 min-[810px]:grid-cols-[minmax(0,1fr)_240px] min-[810px]:gap-asah-24">
        <section aria-labelledby="product-information" className="grid min-w-0 content-start gap-asah-12">
          <h2 id="product-information" className="text-[18px] font-bold">Informasi produk</h2>
          <TextField id="product-name" label="Nama produk" required autoComplete="off" fieldClassName={bareField}
            value={draft.name} error={errors.name} onChange={event => change("name", event.target.value)} />
          <SelectField id="product-category" label="Kategori" required fieldClassName={bareField}
            value={draft.category} error={errors.category} onChange={event => change("category", event.target.value)}>
            <option value="" disabled>Pilih kategori</option>
            {draft.category && !availableCategories.includes(draft.category) && (
              <option value={draft.category} disabled>{draft.category} (tidak tersedia)</option>
            )}
            {availableCategories.map(category => <option key={category}>{category}</option>)}
          </SelectField>
          <TextAreaField id="product-description" label="Deskripsi" fieldClassName={bareField}
            value={draft.description} error={errors.description} onChange={event => change("description", event.target.value)} />
        </section>
        <ProductPhotoField editing photo={photoPreview} error={uploadError || errors.photo} uploading={uploading} busy={busy}
          removeLabel={restorePhoto ? "Pakai foto lama" : undefined} savedPhotoHidden={!product.active && photo === undefined}
          choosePhoto={choosePhoto} removePhoto={removePhoto} />
      </fieldset>
      <fieldset disabled={busy} className="grid min-w-0 gap-asah-12 border-t border-asah-line pt-asah-16">
        <h2 className="text-[18px] font-bold">Harga beli &amp; stok</h2>
        <div className="grid min-w-0 items-start gap-asah-12 min-[810px]:grid-cols-[repeat(2,minmax(0,1fr))_minmax(150px,210px)]">
          <CurrencyInput id="product-purchase_price" label="Harga beli per satuan" fieldClassName={bareField}
            hint={`Harga beli untuk 1 ${product.unit}.`} value={draft.purchase_price} error={errors.purchase_price}
            onChange={event => change("purchase_price", event.target.value)} />
          <CurrencyInput id="product-normal_sale_price" label="Harga jual normal per satuan" required={false} fieldClassName={bareField}
            hint={`Opsional. Harga jual per ${product.unit}.`} value={draft.normal_sale_price} error={errors.normal_sale_price}
            onChange={event => change("normal_sale_price", event.target.value)} />
          <div className="grid min-w-0 gap-asah-6 rounded-lg bg-asah-surface p-asah-10">
            <dl className="flex flex-wrap items-center gap-x-asah-6">
              <dt className="flex items-center gap-asah-6 text-xs font-semibold text-asah-text-secondary">
                <LockKeyhole aria-hidden="true" size={14} /> Stok saat ini
              </dt>
              <dd className="font-bold wrap-break-word">{format.format(product.stock)} {product.unit}</dd>
            </dl>
            <p className="text-xs text-asah-text-secondary">Tidak dapat diubah di sini.</p>
          </div>
        </div>
        <p className="flex items-start gap-asah-8 rounded-lg bg-asah-info-bg p-asah-12 text-[13px]">
          <Info aria-hidden="true" size={18} className="shrink-0 text-asah-info" />
          <span>Harga baru berlaku untuk transaksi berikutnya. Harga jual normal dipakai jika mitra belum punya harga khusus. Harga pada transaksi yang sudah tercatat tetap sama.</span>
        </p>
      </fieldset>
      {saveError && (
        <div role="alert" className="flex items-start gap-asah-8 rounded-lg bg-asah-error-bg p-asah-12 text-[13px] text-asah-error">
          <CircleAlert aria-hidden="true" size={18} className="shrink-0" />
          {saveError === "uncertain" ? (
            <p>Gagal memastikan perubahan tersimpan. Periksa <Link href={detailHref} className="font-semibold underline">Detail Produk</Link> sebelum mencoba lagi.</p>
          ) : <p>{saveError}</p>}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-asah-8 border-t border-asah-line pt-asah-14 min-[810px]:justify-end">
        <Link href={backHref} className={buttonClassName({ variant: "secondary" })}>Batal</Link>
        <Button type="submit" disabled={busy || Boolean(errors.purchase_price)}>
          <Check aria-hidden="true" size={16} /> {saving ? "Menyimpan…" : "Simpan perubahan"}
        </Button>
      </div>
    </form>
  );
}
