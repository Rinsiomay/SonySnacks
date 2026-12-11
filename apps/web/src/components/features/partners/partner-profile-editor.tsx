"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { PageHeader } from "@/components/shared/page-header";
import type { Partner, PartnerInput } from "@/lib/partners";

import { submitPartner, submitPartnerEdit } from "./partner-actions";
import { PartnerBackLink } from "./partner-back-link";
import { PartnerForm, type PartnerFormValues } from "./partner-form";
import { partnerUrl, type PartnerView } from "./partner-url";

export function PartnerProfileEditor({ partner, query }: { partner?: Partner; query: PartnerView }) {
  const router = useRouter();
  const [values, setValues] = useState<PartnerFormValues>({
    name: partner?.name ?? "",
    type: partner?.type ?? "",
    contact: partner?.contact ?? "",
    termsNote: partner?.terms_note ?? "",
  });
  const [errors, setErrors] = useState<Partial<Record<keyof PartnerFormValues, string>>>({});
  const [problem, setProblem] = useState("");
  const [pending, startTransition] = useTransition();
  const fields = useRef<HTMLDivElement>(null);
  const focusError = useRef(false);
  const backHref = partnerUrl({ ...query, partner: partner?.id });

  useEffect(() => {
    if (!focusError.current || pending) return;
    focusError.current = false;
    fields.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors, pending]);

  function save(next: PartnerFormValues & { type: Partner["type"] }) {
    const input: PartnerInput = {
      name: next.name,
      type: next.type,
      contact: next.contact.trim() || null,
      terms_note: next.termsNote.trim() || null,
    };
    const changes: Partial<PartnerInput> = {};
    if (partner) {
      if (partner.name !== input.name) changes.name = input.name;
      if (partner.type !== input.type) changes.type = input.type;
      if (partner.contact !== input.contact) changes.contact = input.contact;
      if (partner.terms_note !== input.terms_note) changes.terms_note = input.terms_note;
      if (!Object.keys(changes).length) {
        router.push(backHref);
        return;
      }
    }
    startTransition(async () => {
      setProblem("");
      const result = partner ? await submitPartnerEdit(partner.id, changes) : await submitPartner(input, query.demo);
      if (!("status" in result)) {
        router.push(partnerUrl({ ...query, partner: result.id }));
        return;
      }
      const messages: typeof errors = {};
      for (const { path, message } of result.errors ?? []) {
        if (path === "/name") messages.name = message;
        if (path === "/type") messages.type = message;
        if (path === "/contact") messages.contact = message;
        if (path === "/terms_note") messages.termsNote = message;
      }
      focusError.current = Boolean(Object.keys(messages).length);
      setErrors(messages);
      if (!Object.keys(messages).length) setProblem(result.detail);
    });
  }

  return (
    <>
      <PartnerBackLink href={backHref} label={partner ? `Mitra / ${partner.name}` : "Mitra"} />
      <PageHeader variant="plain" breadcrumb={<span className="font-bold uppercase">Kelola mitra</span>}
        title={partner ? "Edit Mitra" : "Tambah Mitra"}
        description={partner ? `${partner.name} · ${partner.type === "toko" ? "Toko" : "Sales"} · ${partner.code}` : "Simpan mitra agar bisa dipilih saat mencatat penjualan."} />
      <div ref={fields} className="min-w-0 max-w-[650px]">
        {problem && <p className="mb-asah-8 text-sm text-asah-error" role="alert">{problem}</p>}
        <PartnerForm
          mode={partner ? "edit" : "tambah"}
          values={values}
          errors={errors}
          disabled={pending}
          onChange={(next) => {
            setErrors((previous) => ({
              name: next.name === values.name ? previous.name : undefined,
              type: next.type === values.type ? previous.type : undefined,
              contact: next.contact === values.contact ? previous.contact : undefined,
              termsNote: next.termsNote === values.termsNote ? previous.termsNote : undefined,
            }));
            setValues(next);
          }}
          onSubmit={save}
          onCancel={() => router.push(backHref)}
        />
      </div>
    </>
  );
}
