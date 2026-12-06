"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { createProduct, getProducts } from "@/lib/products";
import { getCurrentSession, getMockSessionId, startMockSession } from "@/lib/session";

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
  const admin = await getCurrentSession();
  if (!admin) redirect("/login");
  const raw = Object.fromEntries(Object.keys(initialProductDraft).map(key => [key, formText(form, key)])) as unknown as ProductDraft;
  const { data, errors } = validateProductDraft(raw, getProducts().options);
  if (!data) return { errors };

  const key = formText(form, "idempotency_key");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key)) {
    return { error: "Sesi simpan tidak valid. Periksa isian lalu coba lagi." };
  }
  const photo_upload_id = formText(form, "photo_upload_id") || undefined;
  const sessionId = (await getMockSessionId()) ?? await startMockSession();
  const result = createProduct({ ...data, photo_upload_id }, sessionId, key, { id: admin.id, name: admin.name });
  if ("code" in result) {
    if (result.code === "DUPLICATE_NAME") return { errors: { name: "Nama produk ini sudah digunakan." } };
    if (result.code === "VALIDATION_ERROR") {
      if (result.field === "category") return { errors: { category: "Kategori ini sudah tidak tersedia." } };
      if (result.field === "unit") return { errors: { unit: "Satuan ini sudah tidak tersedia." } };
      return { errors: { photo: "Unggahan foto sudah kedaluwarsa. Pilih foto lagi." } };
    }
    return { error: "Isian berubah sejak percobaan simpan terakhir. Periksa isian lalu coba lagi." };
  }

  revalidatePath("/dashboard/produk");
  const { id, name, stock, unit } = result.product;
  return { product: { id, name, stock, unit } };
}
