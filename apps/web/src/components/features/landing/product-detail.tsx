import { ArrowLeft, MessageCircle } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { buttonClassName } from "@/components/shared/button";
import { getPublicBusinessProfile, getPublicProduct, isCatalogDemo } from "@/lib/public-catalog";
import { productInquiryMessage, whatsappHref } from "@/lib/whatsapp-link";

import { ContactAction } from "./contact-action";
import styles from "./landing.module.css";
import { demoNotice, emptyDescription, ProductPhoto } from "./product-catalog";

export function ProductDetailPage({ children }: { children: ReactNode }) {
  return (
    <main className={`${styles.landing} ${styles.detailPage}`}>
      <div className={`${styles.detail} ${styles.detailInner}`}>
        <Link href="/#katalog" className={styles.backButton}>
          <ArrowLeft size={18} aria-hidden="true" /> Kembali ke katalog
        </Link>
        {children}
      </div>
    </main>
  );
}

export function ProductStatus({ status, inDialog = false }: { status: "missing" | "unavailable"; inDialog?: boolean }) {
  const Heading = inDialog ? "h2" : "h1";
  return (
    <>
      <Heading id="detail-produk-judul" className={styles.detailTitle}>
        {status === "missing" ? "Produk tidak ditemukan" : "Detail produk belum bisa dimuat"}
      </Heading>
      <p className={styles.detailDescription}>Kembali ke katalog untuk melihat produk lain.</p>
    </>
  );
}

export async function ProductDetail({ id, inDialog = false }: { id: string; inDialog?: boolean }) {
  const result = await getPublicProduct(id);
  if (result.status === "missing" && !inDialog) notFound();
  if (result.status !== "found") return <ProductStatus status={result.status} inDialog={inDialog} />;

  const { product } = result;
  const contact = await getPublicBusinessProfile();
  const href = contact ? whatsappHref(contact.whatsapp_number, productInquiryMessage(product.name)) : null;
  const Heading = inDialog ? "h2" : "h1";

  return (
    <>
      <ProductPhoto product={product} large />
      <p className={styles.kicker}>Katalog Sony Snack</p>
      <Heading id="detail-produk-judul" className={styles.detailTitle}>{product.name}</Heading>
      <p className={styles.detailDescription}>{product.description || emptyDescription}</p>
      {isCatalogDemo() && <p className={styles.note}>{demoNotice}</p>}
      <p className={styles.note}>
        {contact ? "Harga dan ketentuan pemesanan dibicarakan langsung, karena bisa berbeda untuk tiap pembeli." : "Nomor WhatsApp Sony Snack belum tersedia."}
      </p>
      <ContactAction href={href} className={buttonClassName({ className: `w-full text-[15px] ${styles.ctaButton}` })}>
        <MessageCircle size={18} aria-hidden="true" /> Tanya {product.name} via WhatsApp
      </ContactAction>
    </>
  );
}
