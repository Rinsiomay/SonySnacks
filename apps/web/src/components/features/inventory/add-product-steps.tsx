import { ImagePlus, Pencil, Trash2, Upload } from "lucide-react";
import Image from "next/image";
import { useRef } from "react";

import { Button } from "@/components/shared/button";
import { SelectField, TextAreaField, TextField } from "@/components/shared/field";
import { CurrencyInput } from "@/components/shared/number-fields";
import type { ProductList } from "@/lib/products";

import { formatInventoryPrice } from "./inventory-product";
import { photoMimeTypes, type ProductDraft, type ProductErrors } from "./product-draft";

export interface ProductPhoto {
  name: string;
  preview: string;
  uploadId: string;
}

interface FieldsProps {
  draft: ProductDraft;
  errors: ProductErrors;
  options: ProductList["options"];
  change: (field: keyof ProductDraft, value: string) => void;
}

const fieldStyle = "rounded-none! border-0! bg-transparent! p-0!";

export function ProductInformationFields({
  draft, errors, options, change, photo, uploading, choosePhoto, removePhoto,
}: FieldsProps & {
  photo: ProductPhoto | null;
  uploading: boolean;
  choosePhoto: (file: File) => void;
  removePhoto: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="grid gap-asah-16 min-[810px]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <div className="grid content-start gap-asah-12">
        <TextField
          id="product-name" label="Nama produk" autoComplete="off" required fieldClassName={fieldStyle}
          value={draft.name} error={errors.name} onChange={event => change("name", event.target.value)}
        />
        <SelectField
          id="product-category" label="Kategori" required fieldClassName={fieldStyle}
          value={draft.category} error={errors.category} onChange={event => change("category", event.target.value)}
        >
          <option value="" disabled>Pilih kategori</option>
          {options.categories.map(category => <option key={category}>{category}</option>)}
        </SelectField>
        <TextAreaField
          id="product-description" label="Deskripsi" fieldClassName={fieldStyle}
          value={draft.description} onChange={event => change("description", event.target.value)}
        />
      </div>
      <fieldset className="grid min-w-0 content-start gap-asah-8">
        <legend className="mb-asah-6 text-[13px] font-semibold">Foto produk</legend>
        {photo ? (
          <>
            <Image
              src={photo.preview} alt="Pratinjau foto produk" unoptimized width={640} height={400}
              className="aspect-[5/2] w-full rounded-lg object-cover min-[810px]:aspect-[5/3]"
            />
            <p className="text-xs wrap-break-word text-asah-text-secondary">{photo.name}</p>
          </>
        ) : (
          <div className="grid aspect-[5/2] place-items-center rounded-lg bg-asah-surface text-asah-muted min-[810px]:aspect-[5/3]">
            <ImagePlus aria-hidden="true" size={28} />
          </div>
        )}
        <input
          ref={input} type="file" hidden accept={photoMimeTypes.join(",")}
          onChange={event => {
            const file = event.currentTarget.files?.[0];
            if (file) choosePhoto(file);
            event.currentTarget.value = "";
          }}
        />
        <div className="flex flex-wrap gap-asah-8">
          <Button
            id="product-photo" variant="secondary" size="sm" disabled={uploading}
            aria-describedby={errors.photo ? "product-photo-error" : undefined}
            onClick={() => input.current?.click()}
          >
            <Upload aria-hidden="true" size={15} />
            {uploading ? "Mengunggah…" : photo ? "Ganti foto" : "Unggah foto"}
          </Button>
          {(photo || errors.photo) && (
            <Button variant="ghost" size="sm" disabled={uploading} onClick={removePhoto}>
              <Trash2 aria-hidden="true" size={15} /> {photo ? "Hapus foto" : "Hapus pilihan"}
            </Button>
          )}
        </div>
        {errors.photo && <p id="product-photo-error" role="alert" className="text-xs text-asah-error">{errors.photo}</p>}
      </fieldset>
    </div>
  );
}

export function ProductStockFields({ draft, errors, options, change }: FieldsProps) {
  return (
    <div className="grid items-start gap-asah-12 min-[810px]:grid-cols-2">
      <SelectField
        id="product-unit" label="Satuan utama" required fieldClassName={fieldStyle}
        value={draft.unit} error={errors.unit} onChange={event => change("unit", event.target.value)}
      >
        <option value="" disabled>Pilih satuan</option>
        {options.units.map(unit => <option key={unit}>{unit}</option>)}
      </SelectField>
      <TextField
        id="product-opening_stock" label="Stok awal" inputMode="numeric" required fieldClassName={fieldStyle}
        hint="Bilangan bulat, boleh 0." trailing={draft.unit} value={draft.opening_stock} error={errors.opening_stock}
        onChange={event => change("opening_stock", event.target.value)}
      />
      <CurrencyInput
        id="product-purchase_price" label="Harga beli tetap per satuan" fieldClassName={fieldStyle}
        hint={draft.unit ? `Harga beli per ${draft.unit}, bukan total stok.` : "Harga beli per satuan, bukan total stok."}
        value={draft.purchase_price} error={errors.purchase_price} onChange={event => change("purchase_price", event.target.value)}
      />
      <CurrencyInput
        id="product-normal_sale_price" label="Harga jual normal per satuan" required={false} fieldClassName={fieldStyle}
        hint="Opsional. Dipakai jika mitra tidak punya harga khusus."
        value={draft.normal_sale_price} error={errors.normal_sale_price} onChange={event => change("normal_sale_price", event.target.value)}
      />
    </div>
  );
}

function ReviewCard({
  title, fields, photo, edit, busy,
}: {
  title: string;
  fields: [string, string][];
  photo?: ProductPhoto | null;
  edit: () => void;
  busy: boolean;
}) {
  return (
    <section className="grid min-w-0 gap-asah-8 rounded-lg bg-asah-surface p-asah-12">
      <div className="flex flex-wrap items-center justify-between gap-asah-8">
        <h3 className="text-sm font-bold">{title}</h3>
        <Button
          variant="secondary" size="sm" aria-label={`Ubah ${title.toLowerCase()}`}
          disabled={busy} onClick={edit} className="bg-asah-white"
        >
          <Pencil aria-hidden="true" size={14} className="text-asah-action-strong" /> Ubah
        </Button>
      </div>
      {photo && (
        <Image
          src={photo.preview} alt="Pratinjau foto produk" unoptimized width={640} height={160}
          className="h-24 w-full rounded-lg object-cover"
        />
      )}
      <dl className="grid gap-asah-8">
        {fields.map(([label, value]) => (
          <div key={label} className="grid min-w-0 gap-asah-4">
            <dt className="text-xs text-asah-text-secondary">{label}</dt>
            <dd className="text-sm font-semibold wrap-break-word">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function ProductReview({
  draft, photo, busy, edit,
}: {
  draft: ProductDraft;
  photo: ProductPhoto | null;
  busy: boolean;
  edit: (step: 0 | 1) => void;
}) {
  const quantity = new Intl.NumberFormat("id-ID").format(Number(draft.opening_stock));
  const perUnit = (value: string) => `${formatInventoryPrice(value.trim().replaceAll(".", ""))} / ${draft.unit}`;
  return (
    <div className="grid items-start gap-asah-12 min-[810px]:grid-cols-2">
      <ReviewCard title="Informasi produk" photo={photo} busy={busy} edit={() => edit(0)} fields={[
        ["Nama produk", draft.name.trim()],
        ["Kategori", draft.category],
        ["Deskripsi", draft.description.trim() || "—"],
        ["Foto", photo?.name ?? "—"],
      ]} />
      <ReviewCard title="Stok dan modal" busy={busy} edit={() => edit(1)} fields={[
        ["Satuan utama", draft.unit],
        ["Stok awal", `${quantity} ${draft.unit}`],
        ["Harga beli tetap per satuan", perUnit(draft.purchase_price)],
        ["Harga jual normal per satuan", draft.normal_sale_price.trim() ? perUnit(draft.normal_sale_price) : "—"],
      ]} />
    </div>
  );
}
