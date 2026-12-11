"use client";

import { FeedbackState } from "@/components/shared/feedback-state";

export default function PartnersError({ retry }: { retry: () => void }) {
  return (
    <main className="mx-auto max-w-[944px] p-asah-20">
      <FeedbackState state="error" title="Data mitra belum bisa dimuat" action={{ label: "Coba lagi", onClick: retry }} />
    </main>
  );
}
