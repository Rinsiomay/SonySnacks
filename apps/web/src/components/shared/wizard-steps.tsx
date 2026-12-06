import { CircleCheck } from "lucide-react";

export function WizardSteps({ label, steps, current }: { label: string; steps: readonly string[]; current: number }) {
  return (
    <ol aria-label={label} className="flex gap-asah-6 rounded-2xl border border-asah-line bg-asah-white p-asah-10 min-[810px]:gap-asah-10 min-[810px]:px-asah-16 min-[810px]:py-asah-14">
      {steps.map((title, index) => {
        const done = index < current;
        const active = index === current;
        const marker = done ? "bg-asah-success-bg text-asah-success" : active ? "bg-asah-action-strong text-asah-white" : "bg-asah-surface text-asah-text-secondary";
        return (
          <li
            key={title} aria-current={active ? "step" : undefined}
            className="flex min-w-0 flex-1 flex-col items-center gap-asah-5 text-center min-[810px]:flex-initial min-[810px]:flex-row min-[810px]:gap-asah-8 min-[810px]:text-left min-[810px]:not-last:grow min-[810px]:not-last:after:ml-asah-4 min-[810px]:not-last:after:h-px min-[810px]:not-last:after:grow min-[810px]:not-last:after:bg-asah-line"
          >
            <span aria-hidden="true" className={`grid size-[30px] shrink-0 place-items-center rounded-full text-xs font-semibold ${marker}`}>
              {done ? <CircleCheck size={16} /> : String(index + 1).padStart(2, "0")}
            </span>
            <span className={`text-[10px] leading-tight font-semibold wrap-break-word min-[810px]:text-sm ${active ? "text-asah-action-strong" : ""}`}>
              {title}{done && <span className="sr-only">, selesai</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
