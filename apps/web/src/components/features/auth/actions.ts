"use server";

import { redirect } from "next/navigation";

import { endMockSession, startMockSession } from "@/lib/session";

export interface LoginErrors {
  username?: string;
  password?: string;
}

function isFilled(value: FormDataEntryValue | null) {
  return typeof value === "string" && value.trim().length > 0;
}

export async function submitMockLogin(_: LoginErrors, formData: FormData): Promise<LoginErrors> {
  const errors: LoginErrors = {};

  if (!isFilled(formData.get("username"))) errors.username = "Masukkan username.";
  if (!isFilled(formData.get("password"))) errors.password = "Masukkan kata sandi.";
  if (errors.username || errors.password) return errors;

  await startMockSession();
  redirect("/dashboard");
}

export async function submitMockLogout() {
  await endMockSession();
  redirect("/login");
}
