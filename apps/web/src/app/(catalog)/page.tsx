import type { Metadata } from "next";

import { LandingPage } from "@/components/features/landing/landing-page";
import { getPublicBusinessProfile, getPublicProducts, isCatalogDemo } from "@/lib/public-catalog";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Sony Snack · Distributor makanan ringan",
  description: "Katalog Sony Snack, distributor makanan ringan: basreng, kerupuk, keripik, dan kacang. Tanya harga langsung via WhatsApp.",
};

export default async function Home() {
  const [products, contact] = await Promise.all([getPublicProducts(), getPublicBusinessProfile()]);
  return (
    <LandingPage products={products} contact={contact} demo={isCatalogDemo()} audioSrc={process.env.SONY_SNACK_LANDING_AUDIO_SRC} />
  );
}
