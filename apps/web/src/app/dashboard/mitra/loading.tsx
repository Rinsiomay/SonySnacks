import { FeedbackState } from "@/components/shared/feedback-state";

export default function PartnersLoading() {
  return (
    <main className="mx-auto max-w-[944px] p-asah-20">
      <FeedbackState state="loading" title="Memuat data mitra" />
    </main>
  );
}
