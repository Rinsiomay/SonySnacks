import { ProductDetail, ProductDetailPage } from "@/components/features/landing/product-detail";

export const dynamic = "force-dynamic";

export default async function CatalogProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProductDetailPage><ProductDetail id={id} /></ProductDetailPage>;
}
