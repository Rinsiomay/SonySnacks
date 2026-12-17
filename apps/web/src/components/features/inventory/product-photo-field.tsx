import { ImagePlus, Trash2, Upload } from "lucide-react";
import Image from "next/image";
import { useRef } from "react";

import { Button } from "@/components/shared/button";

import { photoMimeTypes } from "./product-draft";

export function ProductPhotoField({
  photo, error, uploading, busy = uploading, choosePhoto, removePhoto, editing = false, removeLabel, savedPhotoHidden = false,
}: {
  photo: { preview: string; name?: string } | null;
  error?: string;
  uploading: boolean;
  busy?: boolean;
  choosePhoto: (file: File) => void;
  removePhoto: () => void;
  editing?: boolean;
  removeLabel?: string;
  savedPhotoHidden?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <fieldset className="grid min-w-0 content-start gap-asah-8">
      <legend className="mb-asah-6 text-[13px] font-semibold">Foto produk{editing ? " (opsional)" : ""}</legend>
      {photo && !savedPhotoHidden ? (
        <>
          <Image
            src={photo.preview} alt="Pratinjau foto produk" unoptimized width={640} height={400}
            className={`w-full rounded-lg object-cover ${editing ? "h-[140px] min-[810px]:h-[165px]" : "aspect-[5/2] min-[810px]:aspect-[5/3]"}`}
          />
          {photo.name && <p className="text-xs wrap-break-word text-asah-text-secondary">{photo.name}</p>}
        </>
      ) : (
        <div className={`grid place-content-center justify-items-center gap-asah-6 rounded-lg bg-asah-surface ${editing ? "h-[140px] border border-asah-line text-asah-text-secondary min-[810px]:h-[165px]" : "aspect-[5/2] text-asah-muted min-[810px]:aspect-[5/3]"}`}>
          <ImagePlus aria-hidden="true" size={editing ? 24 : 28} />
          {editing && <p className="px-asah-12 text-center text-[13px]">{photo ? "Foto tersimpan. Tampil lagi setelah produk diaktifkan." : "Belum ada foto"}</p>}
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
          id="product-photo" variant="secondary" size="sm" disabled={busy}
          className={editing ? "px-asah-10!" : undefined}
          aria-describedby={error ? "product-photo-error" : undefined}
          onClick={() => input.current?.click()}
        >
          <Upload aria-hidden="true" size={15} />
          {uploading ? "Mengunggah…" : photo ? "Ganti foto" : "Unggah foto"}
        </Button>
        {(photo || error) && (
          <Button variant={editing ? "secondary" : "ghost"} size="sm" disabled={busy} onClick={removePhoto}
            className={editing ? "px-asah-8! text-asah-error" : undefined}>
            <Trash2 aria-hidden="true" size={15} /> {removeLabel ?? (photo ? "Hapus foto" : "Hapus pilihan")}
          </Button>
        )}
      </div>
      {error && <p id="product-photo-error" role="alert" className="text-xs text-asah-error">{error}</p>}
    </fieldset>
  );
}
