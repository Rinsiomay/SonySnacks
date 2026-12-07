"use client";

import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";

import { Button, buttonClassName } from "./button";
import { Field } from "./field";


const pageButtonWidth = 44;
const pageButtonGap = 6;
const minimumSlots = 5;
const maximumSlots = 14;
const variantClass = "border-asah-line!";
const directionClass = "w-asah-44 px-0! min-[810px]:w-[104px]";
const disabledClass = "bg-asah-surface! text-asah-text-secondary! disabled:opacity-100!";
const numberClass = "h-asah-44 w-asah-44 shrink-0 px-0!";

function pageRange(first: number, last: number) {
  return Array.from({ length: last - first + 1 }, (_, index) => first + index);
}

function pageItems(page: number, lastPage: number, slots: number) {
  if (lastPage <= slots) return pageRange(1, lastPage);

  if (page <= slots - 3) return [...pageRange(1, slots - 2), "after", lastPage];
  if (page >= lastPage - slots + 4) return [1, "before", ...pageRange(lastPage - slots + 3, lastPage)];

  const middleSlots = slots - 4;
  const first = page - Math.floor((middleSlots - 1) / 2);
  return [1, "before", ...pageRange(first, first + middleSlots - 1), "after", lastPage];
}

function PageDirection({ direction, href }: { direction: "previous" | "next"; href?: string }) {
  const label = direction === "previous" ? "Sebelumnya" : "Berikutnya";
  const Icon = direction === "previous" ? ChevronLeft : ChevronRight;
  const content = (
    <>
      <Icon aria-hidden="true" size={18} className="min-[810px]:hidden" />
      <span className="hidden min-[810px]:block">{label}</span>
    </>
  );
  const className = `${variantClass} ${directionClass} ${direction === "next" ? "justify-self-end" : ""}`;
  return href ? (
    <Link href={href} aria-label={label} className={buttonClassName({ variant: "secondary", size: "sm", className })}>
      {content}
    </Link>
  ) : (
    <Button disabled aria-label={label} variant="secondary" size="sm" className={`${className} ${disabledClass}`}>
      {content}
    </Button>
  );
}

export function Pagination({ page, lastPage, href, label }: { page: number; lastPage: number; href: string; label: string }) {
  const router = useRouter();
  const formId = useId();
  const numberRow = useRef<HTMLOListElement>(null);
  const jumpField = useRef<HTMLInputElement>(null);
  const jumpToggle = useRef<HTMLButtonElement>(null);
  const mobileJumpToggle = useRef<HTMLButtonElement>(null);
  const [slots, setSlots] = useState(minimumSlots);
  const [jumpOpen, setJumpOpen] = useState(false);
  const [jumpError, setJumpError] = useState("");

  function pageUrl(destination: number) {
    const [path, search] = href.split("?");
    const params = new URLSearchParams(search);
    if (destination === 1) params.delete("page");
    else params.set("page", String(destination));
    return params.size ? path + "?" + params.toString() : path;
  }

  useEffect(() => {
    const row = numberRow.current;
    if (!row) return;
    const observer = new ResizeObserver(([entry]) => {
      const availableSlots = Math.floor((entry.contentRect.width + pageButtonGap) / (pageButtonWidth + pageButtonGap));
      setSlots(Math.max(minimumSlots, Math.min(availableSlots, maximumSlots)));
    });
    observer.observe(row);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!jumpOpen) return;
    const field = jumpField.current;
    field?.focus({ preventScroll: true });
    field?.form?.scrollIntoView({ block: "nearest" });
  }, [jumpOpen, jumpError]);

  function toggleJump() {
    setJumpError("");
    setJumpOpen(open => !open);
  }

  function jumpToPage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const destination = jumpField.current?.valueAsNumber ?? NaN;
    if (!Number.isSafeInteger(destination) || destination < 1 || destination > lastPage) {
      setJumpError(`Masukkan nomor halaman dari 1 sampai ${lastPage}.`);
      jumpField.current?.focus({ preventScroll: true });
      return;
    }
    setJumpOpen(false);
    if (destination === page) {
      const visibleToggle = jumpToggle.current?.getClientRects().length ? jumpToggle.current : mobileJumpToggle.current;
      visibleToggle?.focus();
      return;
    }
    router.push(pageUrl(destination));
  }

  return (
    <nav aria-label={label} className="grid min-w-0 gap-asah-8 min-[810px]:px-asah-10">
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-asah-6">
        <PageDirection direction="previous" href={page > 1 ? pageUrl(page - 1) : undefined} />
        <ol ref={numberRow} className="hidden min-w-0 items-center justify-center gap-asah-6 min-[810px]:flex">
          {pageItems(page, lastPage, slots).map(item => (
            <li key={item} className="shrink-0">
              {typeof item !== "number" ? (
                <span aria-hidden="true" className="grid size-asah-44 place-items-center text-asah-text-secondary">…</span>
              ) : (
                <Link
                  href={pageUrl(item)}
                  prefetch={false}
                  aria-label={`Halaman ${item}`}
                  aria-current={item === page ? "page" : undefined}
                  className={buttonClassName({
                    variant: item === page ? "primary" : "secondary",
                    size: "sm",
                    className: `${numberClass} ${item === page ? "" : variantClass}`,
                  })}
                >
                  {item}
                </Link>
              )}
            </li>
          ))}
        </ol>
        <Button
          ref={mobileJumpToggle}
          aria-label={`Ke halaman. Halaman ${page} dari ${lastPage}`}
          aria-expanded={jumpOpen}
          aria-controls={formId}
          variant="secondary"
          size="sm"
          onClick={toggleJump}
          className={`${variantClass} justify-self-center min-[810px]:hidden!`}
        >
          Halaman {page} dari {lastPage}
          <ChevronDown aria-hidden="true" size={14} className={jumpOpen ? "shrink-0 rotate-180" : "shrink-0"} />
        </Button>
        <PageDirection direction="next" href={page < lastPage ? pageUrl(page + 1) : undefined} />
      </div>
      <Button
        ref={jumpToggle}
        aria-expanded={jumpOpen}
        aria-controls={formId}
        variant="secondary"
        size="sm"
        onClick={toggleJump}
        className={`${variantClass} hidden! justify-self-center min-[810px]:inline-flex!`}
      >
        Ke halaman
        <ChevronDown aria-hidden="true" size={14} className={jumpOpen ? "rotate-180" : undefined} />
      </Button>
      <div id={formId} hidden={!jumpOpen} className="w-full min-w-0 justify-self-center rounded-lg border border-asah-line bg-asah-surface p-asah-8 min-[810px]:max-w-[280px]">
        {jumpOpen && (
          <form onSubmit={jumpToPage} noValidate className="scroll-mb-asah-96 min-[810px]:scroll-mb-0">
            <Field
              label={`Ke halaman (1–${lastPage})`}
              error={jumpError}
              fieldClassName="border-0! bg-transparent p-0!"
            >
              {attributes => (
                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-asah-6">
                  <input
                    {...attributes}
                    ref={jumpField}
                    name="destination"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={lastPage}
                    step={1}
                    onChange={() => setJumpError("")}
                    className="min-h-11 min-w-0 rounded-lg border border-asah-muted bg-asah-white px-asah-12 text-sm font-medium text-asah-ink [appearance:textfield] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-asah-blue aria-invalid:border-asah-error [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  />
                  <Button type="submit" size="sm">Buka</Button>
                </div>
              )}
            </Field>
          </form>
        )}
      </div>
    </nav>
  );
}
