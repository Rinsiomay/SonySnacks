import { ArrowLeft } from "lucide-react";
import Link from "next/link";

export function PartnerBackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="inline-flex min-h-asah-44 w-fit items-center gap-asah-6 rounded-lg text-[13px] font-semibold text-asah-action-strong hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-asah-blue">
      <ArrowLeft size={16} aria-hidden="true" />{label}
    </Link>
  );
}
