import "server-only";

import { cookies } from "next/headers";

const sessionCookie = "sonysnacks_session";

export async function getSessionToken() {
  return (await cookies()).get(sessionCookie)?.value;
}

export function fetchPrivateApi(path: string, token: string) {
  const origin = process.env.SONY_SNACK_API_ORIGIN?.replace(/\/+$/, "");
  if (!origin) throw new Error("SONY_SNACK_API_ORIGIN is not configured.");

  return fetch(`${origin}/api/v1${path}`, {
    cache: "no-store",
    headers: { Cookie: `${sessionCookie}=${encodeURIComponent(token)}` },
  });
}
