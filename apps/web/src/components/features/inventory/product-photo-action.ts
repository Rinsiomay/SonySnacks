import { uploadPhoto } from "@/lib/product-writes";

import { validateProductPhoto } from "./product-draft";


export async function uploadProductPhoto(form: FormData) {
  const file = form.get("file");
  if (!(file instanceof File)) return { error: "Pilih foto produk." };
  const error = validateProductPhoto(file);
  if (error) return { error };
  return uploadPhoto(form);
}
