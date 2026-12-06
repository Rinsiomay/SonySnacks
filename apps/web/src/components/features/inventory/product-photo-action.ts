"use server";

import { redirect } from "next/navigation";

import { mockProductPhotoUpload } from "@/lib/products";
import { getCurrentSession, getMockSessionId, startMockSession } from "@/lib/session";

import { validateProductPhoto } from "./product-draft";


function matchesImageHeader(bytes: Buffer, type: string) {
  switch (type) {
    case "image/jpeg": return bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
    case "image/png": return bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    case "image/webp": return bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
    default: return false;
  }
}

export async function uploadProductPhoto(form: FormData) {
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
