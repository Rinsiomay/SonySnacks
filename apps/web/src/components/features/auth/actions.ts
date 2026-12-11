import { isAuthRequired, readApiProblem } from "@/lib/api-problem";

export interface LoginErrors {
  username?: string;
  password?: string;
}

export async function submitLogin(_: LoginErrors, formData: FormData): Promise<LoginErrors> {
  const username = formData.get("username");
  const password = formData.get("password");
  const hasUsername = typeof username === "string" && username.trim().length > 0;
  const hasPassword = typeof password === "string" && password.length > 0;
  if (!hasUsername || !hasPassword) {
    return {
      username: hasUsername ? undefined : "Masukkan username.",
      password: hasPassword ? undefined : "Masukkan kata sandi.",
    };
  }

  const response = await fetch("/api/v1/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  }).catch(() => null);
  if (response?.status === 200) {
    window.location.replace("/dashboard");
    return {};
  }

  const problem = response && await readApiProblem(response);
  if (problem?.code === "INVALID_CREDENTIALS") {
    return { password: "Username atau kata sandi salah." };
  }
  if (problem?.code === "RATE_LIMITED") {
    return { password: "Terlalu banyak percobaan masuk. Coba lagi nanti." };
  }

  const errors: LoginErrors = {};
  for (const { path, message } of problem?.errors ?? []) {
    if (path === "/username") errors.username = message;
    if (path === "/password") errors.password = message;
  }
  return errors.username || errors.password
    ? errors
    : { password: "Gagal masuk. Coba lagi." };
}

export async function submitLogout(): Promise<string> {
  const response = await fetch("/api/v1/auth/logout", { method: "POST" }).catch(() => null);
  if (response && (response.status === 204 || await isAuthRequired(response))) {
    window.location.replace("/login");
    return "";
  }
  return "Gagal keluar. Coba lagi.";
}
