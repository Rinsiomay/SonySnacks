import { CircleCheck } from "lucide-react";

type SaleStep = {
  id: string;
  label: string;
};

export type SaleStepsProps = {
  currentStep: number;
  steps?: readonly SaleStep[];
};

const defaultSteps: readonly SaleStep[] = [
  { id: "partner", label: "Pilih mitra" },
  { id: "items", label: "Isi penjualan" },
  { id: "review", label: "Tinjau" },
];

const stepStyles = {
  complete: { badge: "bg-asah-success-bg text-asah-success", text: "Selesai" },
  current: { badge: "bg-asah-action-strong text-asah-white", text: "Sedang diisi" },
  upcoming: { badge: "bg-asah-surface text-asah-text-secondary", text: "Belum dimulai" },
};

export function SaleSteps({ currentStep, steps = defaultSteps }: SaleStepsProps) {
  return (
    <div className="@container rounded-2xl border border-asah-line bg-asah-white p-asah-16 font-asah-sans">
      <ol
        aria-label="Langkah penjualan"
        className="flex flex-col gap-asah-12 @xl:flex-row @xl:items-center"
      >
        {steps.map((step, index) => {
          const status = index < currentStep ? "complete" : index === currentStep ? "current" : "upcoming";
          const { badge, text } = stepStyles[status];

          return (
            <li
              key={step.id}
              aria-current={status === "current" ? "step" : undefined}
              className="flex min-w-0 items-center gap-asah-10 @xl:not-last:flex-1 @xl:not-last:after:h-px @xl:not-last:after:min-w-2 @xl:not-last:after:flex-1 @xl:not-last:after:bg-asah-line"
            >
              <span
                aria-hidden="true"
                className={`grid size-8 shrink-0 place-items-center rounded-full text-xs font-bold ${badge}`}
              >
                {status === "complete" ? <CircleCheck size={16} /> : String(index + 1).padStart(2, "0")}
              </span>
              <span className="grid min-w-0 gap-[3px]">
                <span className="wrap-anywhere text-sm font-[650] text-asah-ink">{step.label}</span>
                <span className="text-[11px] text-asah-text-secondary">{text}</span>
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
