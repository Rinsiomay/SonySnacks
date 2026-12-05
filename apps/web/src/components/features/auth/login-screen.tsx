import { LockKeyhole } from "lucide-react";

import { SonySnackBrand } from "@/components/shared/sony-snack-brand";

import { LoginForm } from "./login-form";

export function LoginScreen() {
  return (
    <main className="min-h-dvh bg-asah-white font-asah-sans text-asah-ink min-[810px]:grid min-[810px]:grid-cols-[minmax(0,5fr)_minmax(0,9fr)]">
      <div className="flex min-h-asah-80 flex-col justify-center border-b border-asah-line px-asah-24 min-[810px]:items-start min-[810px]:justify-between min-[810px]:gap-asah-32 min-[810px]:border-0 min-[810px]:bg-asah-ink min-[810px]:p-asah-40 min-[810px]:text-asah-white">
        <SonySnackBrand />
        <div className="hidden w-full space-y-asah-16 min-[810px]:block">
          <p className="text-xs font-semibold tracking-widest text-asah-cream uppercase">Distributor camilan</p>
          <p className="text-asah-intro">Inventori Sony Snack</p>
          <p className="text-asah-label text-asah-white/80">Kelola stok, pesanan, dan mitra dari satu dashboard.</p>
        </div>
        <p className="hidden items-center gap-asah-8 border-t border-asah-white/20 pt-asah-12 text-xs min-[810px]:flex">
          <LockKeyhole aria-hidden="true" size={16} />
          Akses pengelola
        </p>
      </div>
      <section aria-labelledby="login-title" className="px-asah-24 pt-asah-40 pb-asah-24 min-[810px]:grid min-[810px]:place-items-center min-[810px]:p-asah-40">
        <div className="mx-auto grid w-full max-w-asah-login-form gap-asah-24">
          <header className="space-y-asah-8">
            <p className="text-xs font-semibold tracking-widest text-asah-action-strong uppercase">Akses pengelola</p>
            <h1 id="login-title" className="text-asah-subhead font-bold">Masuk ke dashboard</h1>
            <p className="text-asah-label text-asah-text-secondary">Gunakan akun pengelola inventori Sony Snack.</p>
          </header>
          <LoginForm />
        </div>
      </section>
    </main>
  );
}
