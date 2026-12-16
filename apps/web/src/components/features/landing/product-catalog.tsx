import { ArrowRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import type { PublicProduct } from "@/lib/public-catalog";

import styles from "./landing.module.css";
import { ProductIllustration } from "./product-illustration";

export const emptyDescription = "Tanyakan detail produk ini ke Sony Snack.";
export const demoNotice = "Ini contoh produk. Daftar resmi Sony Snack segera menyusul.";

// Foto produk, atau ilustrasi pengganti sesuai jenis camilannya.
export function ProductPhoto({ product, large = false }: { product: PublicProduct; large?: boolean }) {
  const className = [styles.photo, large ? styles.photoLarge : ""].join(" ");
  if (product.photo_url) {
    return (
      <span className={className}>
        <Image
          src={product.photo_url}
          alt={`Foto ${product.name}`}
          fill
          sizes={large ? "(max-width: 560px) 100vw, 520px" : "(max-width: 900px) 50vw, 400px"}
        />
      </span>
    );
  }
  return (
    <span className={className} role="img" aria-label={`Ilustrasi ${product.name}, foto belum tersedia`}>
      <ProductIllustration name={product.name} />
    </span>
  );
}

export function ProductCatalog({ products }: { products: PublicProduct[] | null }) {
  if (!products?.length) {
    return <p className={styles.note}>{products ? "Belum ada produk di katalog." : "Katalog belum bisa dimuat. Coba lagi nanti."}</p>;
  }
  return (
    <div className={styles.productGrid}>
      {products.map((product, i) => (
        <Link
          key={product.id}
          href={`/produk/${product.id}`}
          scroll={false}
          prefetch={false}
          className={styles.productCard}
          data-reveal=""
          style={{ transitionDelay: `${(i % 3) * 70}ms` }}
        >
          <ProductPhoto product={product} />
          <span className={styles.productBody}>
            <span className={styles.productName}>{product.name}</span>
            <span className={styles.productDescription}>{product.description || emptyDescription}</span>
            <span className={styles.productLink}>
              Lihat detail <ArrowRight size={16} aria-hidden="true" />
            </span>
          </span>
        </Link>
      ))}
    </div>
  );
}
