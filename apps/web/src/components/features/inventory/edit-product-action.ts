"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { inventoryHref } from "@/components/features/navigation/navigation-link";
import { getProductOptions, updateProduct, type UpdateProductInput } from "@/lib/products";
import { getCurrentSession, getMockSessionId, startMockSession } from "@/lib/session";

import type { ProductErrors } from "./product-draft";

type EditResult =
  | { saved: true }
  | { errors: ProductErrors; categories?: string[] }
  | { error: string };

export async function saveProductEdit(id: string, input: UpdateProductInput): Promise<EditResult> {
  if (!await getCurrentSession()) redirect("/login");
  if (typeof id !== "string" || !input || typeof input !== "object") {
    return { error: "Perubahan belum tersimpan. Coba simpan lagi." };
  }
  const sessionId = (await getMockSessionId()) ?? await startMockSession();
  const result = updateProduct(id, input, sessionId);
  if ("product" in result) {
    revalidatePath(inventoryHref);
    return { saved: true };
  }
  if (result.code === "NOT_FOUND") return { error: "Produk tidak ditemukan. Buka kembali Produk & Stok." };
  if (result.code === "DUPLICATE_NAME") return { errors: { name: "Nama produk ini sudah digunakan." } };
  if (result.field === "category") return {
    errors: { category: "Kategori ini sudah tidak tersedia. Pilih kategori lain." },
    categories: getProductOptions("category").map(option => option.name),
  };
  if (result.field === "photo_upload_id") return { errors: { photo: "Unggahan tidak tersedia. Pilih foto lagi." } };
  const messages = {
    name: "Masukkan nama produk.",
    description: "Masukkan deskripsi yang valid.",
    purchase_price: "Masukkan harga beli dalam rupiah, minimal Rp0.",
    normal_sale_price: "Masukkan harga jual dalam rupiah, minimal Rp0.",
  };
  return { errors: { [result.field]: messages[result.field] } };
}
