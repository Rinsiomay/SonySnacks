import "server-only";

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
