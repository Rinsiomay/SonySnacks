"use client";

import { CircleCheck } from "lucide-react";
import { useEffect } from "react";

export function ProductEditNotice() {
  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.delete("edited");
    window.history.replaceState(null, "", url);
  }, []);

  return (
    <p role="status" className="flex items-center gap-asah-8 rounded-lg bg-asah-success-bg p-asah-12 text-[13px] font-semibold text-asah-success">
      <CircleCheck aria-hidden="true" size={18} /> Perubahan disimpan
    </p>
  );
}
