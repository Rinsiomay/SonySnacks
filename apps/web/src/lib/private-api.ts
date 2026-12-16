import "server-only";

import { cookies } from "next/headers";

const sessionCookie = "sonysnacks_session";
// Batas tunggu panggilan server ke apps/api. Tanpa batas, backend yang menggantung membuat halaman dashboard
// berputar sampai batas waktu fungsi Vercel. Katalog publik memakai 5 detik; dashboard diberi sedikit lebih
// longgar karena satu halaman bisa membaca beberapa halaman data.
const requestTimeoutMs = 10_000;

export async function getSessionToken() {
  return (await cookies()).get(sessionCookie)?.value;
}

export function fetchPrivateApi(path: string, token: string) {
  const origin = process.env.SONY_SNACK_API_ORIGIN?.replace(/\/+$/, "");
  if (!origin) throw new Error("SONY_SNACK_API_ORIGIN is not configured.");

  return fetch(`${origin}/api/v1${path}`, {
    cache: "no-store",
    headers: { Cookie: `${sessionCookie}=${encodeURIComponent(token)}` },
    signal: AbortSignal.timeout(requestTimeoutMs),
  });
}
