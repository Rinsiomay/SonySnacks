import type { Metadata } from "next";

import { LoginScreen } from "@/components/features/auth/login-screen";

export const metadata: Metadata = { title: "Masuk | Sony Snack" };

export default function LoginPage() {
  return <LoginScreen />;
}
