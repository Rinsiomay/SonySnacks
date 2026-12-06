import "server-only";

import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";

const sessionCookie = "sony-snack-fs03-demo";
const sessionIdFormat = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const mockUser = {
  id: "00000000-0000-4000-8000-000000000003",
  username: "admin.gudang",
  name: "Admin gudang",
  role: "admin",
} as const;

export async function getCurrentSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookie)?.value;
  return token && (token === "1" || sessionIdFormat.test(token)) ? mockUser : null;
}

export async function getMockSessionId() {
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookie)?.value;
  return token && sessionIdFormat.test(token) ? token : undefined;
}

export async function startMockSession() {
  const cookieStore = await cookies();
  const token = randomUUID();
  cookieStore.set(sessionCookie, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
  });
  return token;
}

export async function endMockSession() {
  const cookieStore = await cookies();
  cookieStore.delete(sessionCookie);
}
