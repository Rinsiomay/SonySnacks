import "server-only";

import { cookies } from "next/headers";

const sessionCookie = "sony-snack-fs03-demo";
const mockUser = {
  id: "00000000-0000-4000-8000-000000000003",
  username: "admin.gudang",
  name: "Admin gudang",
  role: "admin",
} as const;

export async function getCurrentSession() {
  const cookieStore = await cookies();
  return cookieStore.get(sessionCookie)?.value === "1" ? mockUser : null;
}

export async function startMockSession() {
  const cookieStore = await cookies();
  cookieStore.set(sessionCookie, "1", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
  });
}

export async function endMockSession() {
  const cookieStore = await cookies();
  cookieStore.delete(sessionCookie);
}
