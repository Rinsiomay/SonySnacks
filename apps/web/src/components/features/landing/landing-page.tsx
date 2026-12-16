import { Clock, LogIn, MapPin, MessageCircle, Search, Store, Truck, UserRound } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import { buttonClassName } from "@/components/shared/button";
import { SonySnackMark } from "@/components/shared/sony-snack-mark";
import { PublicHeader } from "@/components/features/navigation/public-header";
import type { PublicBusinessProfile, PublicProduct } from "@/lib/public-catalog";
import { generalInquiryMessage, whatsappHref } from "@/lib/whatsapp-link";

import { ContactAction } from "./contact-action";
import styles from "./landing.module.css";
import { LandingMotion } from "./landing-motion";
import { demoNotice, ProductCatalog } from "./product-catalog";

const HERO_ID = "landing-hero";
const CLOSING_ID = "landing-penutup";
// Reff pertama mulai sekitar 1:17.
const SONG_REFF_AT = 77;

const publicLinks = [
  { href: "#katalog", label: "Katalog" },
  { href: "#cara-pesan", label: "Cara pesan" },
  { href: "#kontak", label: "Lokasi & Kontak" },
] as const;

const orderSteps = [
  { icon: Search, title: "Lihat katalog", body: "Pilih camilan yang mau kamu stok. Semua produk aktif Sony Snack ada di sini." },
  {
    icon: MessageCircle,
    title: "Tanya via WhatsApp",
    body: "Ketuk tombol di detail produk, nama produknya sudah otomatis tertulis di pesan.",
  },
  {
    icon: Truck,
    title: "Sepakati & ambil",
    body: "Harga dan ketentuan dibicarakan langsung, lalu barang diambil di gudang atau diatur bersama.",
  },
];

interface LandingPageProps {
  products: PublicProduct[] | null;
  contact: PublicBusinessProfile | null;
  demo: boolean;
  audioSrc?: string;
}

export function LandingPage({ products, contact, demo, audioSrc }: LandingPageProps) {
  const chatHref = contact ? whatsappHref(contact.whatsapp_number, generalInquiryMessage) : null;
  const hours = process.env.SONY_SNACK_PUBLIC_HOURS?.trim();
  const primary = buttonClassName({ className: `text-[15px] ${styles.ctaButton}` });
  const secondary = buttonClassName({ variant: "secondary", className: `text-[15px] ${styles.ctaButton}` });

  return (
    <div className={styles.landing} data-landing="">
      <div className={styles.heroWord} aria-hidden="true">
        BASRENG
      </div>
      <div className={styles.headerWrap} data-landing-header="">
        <PublicHeader homeHref="/" links={publicLinks} contactHref={chatHref ?? "#kontak"} />
      </div>
      <LandingMotion heroId={HERO_ID} closingId={CLOSING_ID} audioSrc={audioSrc} audioStartAt={SONG_REFF_AT} />

      <main className={styles.main}>
        {/* Hero tinggi + sticky. Progres scroll di sini yang memecahkan basreng. */}
        <section id={HERO_ID} className={styles.hero} aria-labelledby="landing-judul">
          <div className={styles.heroSticky}>
            <div className={styles.heroStill} aria-hidden="true" />
            <div className={styles.heroIntro}>
              <p className={styles.kicker}>Distributor makanan ringan</p>
              <h1 id="landing-judul">
                Stok camilan warungmu,
                <br />
                <em>langsung dari gudang.</em>
              </h1>
              <p className={styles.lead}>
                Basreng, kerupuk, keripik, sampai kacang. Lihat katalognya, lalu tanya harga langsung ke Sony Snack lewat
                WhatsApp.
              </p>
              <div className={styles.actions}>
                <a href="#katalog" className={primary}>
                  Lihat katalog
                </a>
                <a href="#kontak" className={secondary}>
                  <MapPin size={16} aria-hidden="true" /> Lokasi gudang
                </a>
              </div>
            </div>

            <div className={styles.krakLayer} aria-hidden="true">
              <div className={styles.krak}>krak!</div>
            </div>

            <div className={styles.heroOutro}>
              <h2>
                Satu gigitan,
                <br />
                <em>banyak pilihan.</em>
              </h2>
              <p>Semua camilan di katalog bisa kamu tanyakan langsung. Harga dan ketentuan menyesuaikan pembeli.</p>
            </div>

            <div className={styles.scrollHint} aria-hidden="true">
              <span>scroll buat gigit</span>
              <i />
            </div>
          </div>
        </section>

        {Boolean(products?.length) && <div className={styles.marquee} aria-hidden="true">
          <div className={styles.marqueeTrack}>
            {[0, 1, 2].map((copy) => (
              <span key={copy}>
                {products?.map((product) => (
                  <span key={product.id}>
                    {product.name} <b>✦</b>{" "}
                  </span>
                ))}
              </span>
            ))}
          </div>
        </div>}

        <section id="katalog" className={styles.section} aria-labelledby="katalog-judul">
          <div className={styles.sectionHead} data-reveal="">
            <p className={styles.kicker}>Katalog</p>
            <h2 id="katalog-judul">
              Camilan yang <em>siap kamu stok.</em>
            </h2>
            <p>{demo ? demoNotice : "Ketuk produk untuk lihat detail dan tanya langsung via WhatsApp."}</p>
          </div>
          <ProductCatalog products={products} />
        </section>

        <section id="cara-pesan" className={styles.section} aria-labelledby="cara-pesan-judul">
          <div className={styles.sectionHead} data-reveal="">
            <p className={styles.kicker}>Cara pesan</p>
            <h2 id="cara-pesan-judul">
              Tiga langkah, <em>tanpa ribet.</em>
            </h2>
          </div>
          <ol className={styles.steps}>
            {orderSteps.map(({ icon: Icon, title, body }, i) => (
              <li key={title} className={styles.step} data-reveal="" style={{ transitionDelay: `${i * 80}ms` }}>
                <span className={styles.stepNumber}>0{i + 1}</span>
                <span className={styles.stepIcon}>
                  <Icon size={22} aria-hidden="true" />
                </span>
                <h3>{title}</h3>
                <p>{body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="kontak" className={`${styles.section} ${styles.contact}`} aria-labelledby="kontak-judul">
          <div className={styles.contactPhoto} data-reveal="">
            <div className={styles.contactImage}>
              <Image
                src="/landing/basreng-gudang.jpeg"
                alt="Basreng dalam kemasan plastik di gudang Sony Snack"
                fill
                sizes="(max-width: 900px) 100vw, 560px"
              />
            </div>
            <span className={`${styles.tag} ${styles.tagTop}`}>Dari gudang</span>
            <span className={`${styles.tag} ${styles.tagBottom}`}>Basreng</span>
          </div>
          <div className={styles.contactCard} data-reveal="">
            <p className={styles.kicker}>Lokasi & Kontak</p>
            <h2 id="kontak-judul">
              Mampir ke gudang, <em>atau chat dulu.</em>
            </h2>
            <ul className={styles.contactList}>
              <li>
                <MapPin size={20} aria-hidden="true" />
                <span>
                  <b>{contact?.address ?? "Alamat gudang belum tersedia"}</b>
                  <small>{process.env.SONY_SNACK_PUBLIC_CITY || "Alamat gudang"}</small>
                </span>
              </li>
              <li>
                <UserRound size={20} aria-hidden="true" />
                <span>
                  <b>{contact?.contact_name ?? "Kontak belum tersedia"}</b>
                  <small>Kontak pemesanan</small>
                </span>
              </li>
              {hours && (
                <li>
                  <Clock size={20} aria-hidden="true" />
                  <span>
                    <b>{hours}</b>
                    <small>Jam operasional gudang</small>
                  </span>
                </li>
              )}
            </ul>
            <div className={styles.actions}>
              <ContactAction href={contact?.maps_url} className={primary}>
                <MapPin size={16} aria-hidden="true" /> Buka Google Maps
              </ContactAction>
              <ContactAction href={chatHref} className={secondary}>
                <MessageCircle size={16} aria-hidden="true" /> Chat WhatsApp
              </ContactAction>
            </div>
          </div>
        </section>

        {/* Penutup: saat masuk ke sini, pecahan basreng menyatu lagi. */}
        <section id={CLOSING_ID} className={`${styles.section} ${styles.closing}`} aria-labelledby="penutup-judul">
          <div>
            <p className={styles.kicker}>Siap stok?</p>
            <h2 id="penutup-judul">
              Tanya dulu,
              <br />
              <em>harga menyesuaikan.</em>
            </h2>
          </div>
          <div className={styles.closingBottom}>
            <ContactAction href={chatHref} className={buttonClassName({ className: "min-h-14 px-asah-32 text-[17px]" })}>
              <MessageCircle size={18} aria-hidden="true" /> Chat Sony Snack
            </ContactAction>
            <p>Calon mitra toko atau sales juga bisa langsung menghubungi kami.</p>
          </div>
        </section>
      </main>

      <footer className={styles.footer}>
        <SonySnackMark size={36} />
        <span className={styles.footerMuted}>
          <Store size={16} aria-hidden="true" /> Distributor makanan ringan
        </span>
        <Link href="/login" className={styles.footerMuted}>
          <LogIn size={16} aria-hidden="true" /> Masuk pengelola
        </Link>
      </footer>
    </div>
  );
}
