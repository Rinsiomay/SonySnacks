import { ProductDetail } from "@/components/features/landing/product-detail";
import { ProductDialog } from "@/components/features/landing/product-dialog";

export const dynamic = "force-dynamic";

export default async function ProductModalPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProductDialog><ProductDetail id={id} inDialog /></ProductDialog>;
}
