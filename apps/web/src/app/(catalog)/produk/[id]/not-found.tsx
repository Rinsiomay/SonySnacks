import { ProductDetailPage, ProductStatus } from "@/components/features/landing/product-detail";

export default function ProductNotFound() {
  return <ProductDetailPage><ProductStatus status="missing" /></ProductDetailPage>;
}
