"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { createProduct, getProducts, mockProductPhotoUpload } from "@/lib/products";
import { getCurrentSession, getMockSessionId, startMockSession } from "@/lib/session";

import { initialProductDraft, validateProductDraft, validateProductPhoto, type ProductDraft, type ProductErrors } from "./product-draft";

function formText(form: FormData, field: string) {
  const value = form.get(field);
  return typeof value === "string" ? value : "";
}

function matchesImageHeader(bytes: Buffer, type: string) {
  switch (type) {
    case "image/jpeg": return bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
    case "image/png": return bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    case "image/webp": return bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
    default: return false;
  }
}

export async function uploadNewProductPhoto(form: FormData) {
  if (!await getCurrentSession()) redirect("/login");
  const file = form.get("file");
  if (!(file instanceof File)) return { error: "Pilih foto produk." };
  const error = validateProductPhoto(file);
  if (error) return { error };
  const bytes = Buffer.from(await file.arrayBuffer());
  if (!matchesImageHeader(bytes, file.type)) return { error: "Format foto tidak sesuai dengan isi file." };
  const sessionId = (await getMockSessionId()) ?? await startMockSession();
  return mockProductPhotoUpload(sessionId, file.type, bytes);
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
