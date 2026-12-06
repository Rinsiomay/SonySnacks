import { ArrowRight, Package } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

export interface PublicProductCardProps {
  name: string;
  description?: string | null;
  photoUrl?: string | null;
  photoAlt?: string;
  href?: string;
}

export function PublicProductCard({ name, description, photoUrl, photoAlt, href }: PublicProductCardProps) {
  return (
    <article className="flex flex-col gap-asah-12 rounded-2xl border border-asah-line bg-asah-white p-asah-16 font-asah-sans text-asah-ink">
      <div className="relative flex h-[126px] items-center justify-center overflow-hidden rounded-[10px] bg-asah-cream">
        {photoUrl ? (
          <Image
            src={photoUrl}
            alt={photoAlt ?? name}
            fill
            unoptimized
            sizes="(min-width: 810px) 33vw, 100vw"
            className="object-cover"
          />
        ) : (
          <span aria-hidden="true" className="flex size-[76px] items-center justify-center rounded-2xl bg-asah-white text-asah-action-strong">
            <Package size={36} />
          </span>
        )}
      </div>
      <h3 className="text-[21px] font-bold [overflow-wrap:anywhere]">{name}</h3>
      {description && <p className="text-[13px] text-asah-text-secondary [overflow-wrap:anywhere]">{description}</p>}
      {href && (
        <Link
          href={href}
          aria-label={`Lihat produk ${name}`}
          className="mt-auto inline-flex min-h-[44px] items-center gap-asah-8 self-end rounded-lg bg-asah-surface px-asah-16 py-asah-8 text-[13px] font-semibold hover:bg-asah-cream focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-asah-action-strong"
        >
          <ArrowRight aria-hidden="true" size={16} className="shrink-0" />
          Lihat produk
        </Link>
      )}
    </article>
  );
}
