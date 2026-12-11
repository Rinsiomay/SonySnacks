import { getCategoryNames, updateProduct } from "@/lib/product-writes";
import { refreshInventory } from "@/lib/refresh-inventory";
import type { UpdateProductInput } from "@/lib/products";

import type { ProductErrors } from "./product-draft";

type EditResult =
  | { saved: true }
  | { errors: ProductErrors; categories?: string[] }
  | { error: string };

export async function saveProductEdit(id: string, input: UpdateProductInput): Promise<EditResult> {
  if (typeof id !== "string" || !input || typeof input !== "object") {
    return { error: "Perubahan belum tersimpan. Coba simpan lagi." };
  }
  const result = await updateProduct(id, input);
  if ("product" in result) {
    await refreshInventory().catch(() => undefined);
    return { saved: true };
  }
  if (result.code === "NOT_FOUND") return { error: "Produk tidak ditemukan. Buka kembali Produk & Stok." };
  if (result.code === "DUPLICATE_NAME") return { errors: { name: "Nama produk ini sudah digunakan." } };
  if (result.code !== "VALIDATION_ERROR") return { error: "Perubahan belum tersimpan. Coba simpan lagi." };
  if (result.field === "category") return {
    errors: { category: "Kategori ini sudah tidak tersedia. Pilih kategori lain." },
    categories: await getCategoryNames(),
  };
  if (result.field === "photo_upload_id") return { errors: { photo: "Unggahan tidak tersedia. Pilih foto lagi." } };
  switch (result.field) {
    case "name": return { errors: { name: "Masukkan nama produk hingga 150 karakter." } };
    case "description": return { errors: { description: "Masukkan deskripsi yang valid." } };
    case "purchase_price": return { errors: { purchase_price: "Masukkan harga beli dalam rupiah, minimal Rp0." } };
    case "normal_sale_price": return { errors: { normal_sale_price: "Masukkan harga jual dalam rupiah, minimal Rp0." } };
    default: return { error: "Periksa kembali isian sebelum menyimpan." };
  }
}
