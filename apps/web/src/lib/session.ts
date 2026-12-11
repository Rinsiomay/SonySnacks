import "server-only";

import { createHash } from "node:crypto";
import { redirect } from "next/navigation";

import { isAuthRequired } from "./api-problem";
import { fetchPrivateApi, getSessionToken } from "./private-api";

interface AdminSession {
  id: string;
  username: string;
  name: string;
  role: "admin";
}

export async function getCurrentSession(): Promise<AdminSession | null> {
  const token = await getSessionToken();
  if (!token) return null;

  const response = await fetchPrivateApi("/auth/me", token);
  if (await isAuthRequired(response)) return null;
  if (!response.ok) throw new Error(`Session verification failed (${response.status}).`);
  return response.json();
}

export async function getMockSessionId() {
  const token = await getSessionToken();
  // Sementara hingga irisan produk, unggahan mock terikat ke satu sesi login.
  return token ? createHash("sha256").update("mock-product-uploads:").update(token).digest("hex") : undefined;
}

export async function startMockSession() {
  const id = await getMockSessionId();
  if (!id) redirect("/login");
  return id;
}
