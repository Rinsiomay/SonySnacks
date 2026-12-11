import { saveKeyPattern } from "@/lib/product-paths";
import { createProduct } from "@/lib/product-writes";
import { refreshInventory } from "@/lib/refresh-inventory";

import { initialProductDraft, validateProductDraft, type ProductDraft, type ProductErrors } from "./product-draft";

function formText(form: FormData, field: string) {
  const value = form.get(field);
  return typeof value === "string" ? value : "";
}

type SaveProductResult =
  | { product: { id: string; name: string; stock: number; unit: string } }
  | { errors: ProductErrors }
  | { error: string };

export async function saveNewProduct(form: FormData): Promise<SaveProductResult> {
  const raw = Object.fromEntries(Object.keys(initialProductDraft).map(key => [key, formText(form, key)])) as unknown as ProductDraft;
  // Express checks the current options after replaying a previous successful save.
  const { data, errors } = validateProductDraft(raw);
  if (!data) return { errors };

  const key = formText(form, "idempotency_key");
  if (!saveKeyPattern.test(key)) {
    return { error: "Sesi simpan tidak valid. Periksa isian lalu coba lagi." };
  }
  const photo_upload_id = formText(form, "photo_upload_id") || undefined;
  const result = await createProduct({ ...data, photo_upload_id }, key);
  if ("code" in result) {
    if (result.code === "DUPLICATE_NAME") return { errors: { name: "Nama produk ini sudah digunakan." } };
    if (result.code === "VALIDATION_ERROR") {
      switch (result.field) {
        case "name": return { errors: { name: "Masukkan nama produk hingga 150 karakter." } };
        case "category": return { errors: { category: "Kategori ini sudah tidak tersedia." } };
        case "unit": return { errors: { unit: "Satuan ini sudah tidak tersedia." } };
        case "description": return { errors: { description: "Masukkan deskripsi yang valid." } };
        case "opening_stock": return { errors: { opening_stock: "Masukkan stok awal dalam batas jumlah yang diizinkan." } };
        case "purchase_price": return { errors: { purchase_price: "Masukkan harga beli yang valid." } };
        case "normal_sale_price": return { errors: { normal_sale_price: "Masukkan harga jual yang valid." } };
        case "photo_upload_id": return { errors: { photo: "Unggahan tidak tersedia. Pilih foto lagi." } };
        default: return { error: "Periksa kembali isian produk sebelum menyimpan." };
      }
    }
    return { error: "Isian berubah sejak percobaan simpan terakhir. Periksa isian lalu coba lagi." };
  }

  await refreshInventory().catch(() => undefined);
  const { id, name, stock, unit } = result.product;
  return { product: { id, name, stock, unit } };
}
