import type { ReactNode } from "react";
import "@fontsource/eb-garamond/500-italic.css";
import "@fontsource/eb-garamond/600-italic.css";

export default function CatalogLayout({ children, product }: { children: ReactNode; product: ReactNode }) {
  return <>{children}{product}</>;
}
