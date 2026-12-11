"use client";

import { LogOut } from "lucide-react";
import { useActionState } from "react";

import { Button } from "@/components/shared/button";

import { submitLogout } from "./actions";

export function LogoutForm() {
  const [error, submit, pending] = useActionState(submitLogout, "");

  return (
    <form action={submit}>
      <Button variant="ghost" type="submit" disabled={pending} className="w-full justify-start!">
        <LogOut aria-hidden="true" size={16} />
        Keluar
      </Button>
      {error && <p role="alert" className="text-xs text-asah-error">{error}</p>}
    </form>
  );
}
