"use client";

import { FeedbackState } from "@/components/shared/feedback-state";

export default function AnalyticsError({ retry }: { retry: () => void }) {
  return (
    <main className="mx-auto max-w-[944px] p-asah-20">
      <FeedbackState state="error" title="Data analitik belum bisa dimuat" action={{ label: "Coba lagi", onClick: retry }} />
    </main>
  );
}
