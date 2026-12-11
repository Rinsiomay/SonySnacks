import type { ProductOptionKind } from "./product-types";

export const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const saveKeyPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function productPath(id: string) {
  return `/products/${encodeURIComponent(id)}`;
}

export function optionPath(kind: ProductOptionKind, name?: string) {
  const base = kind === "category" ? "/product-categories" : "/product-units";
  return name === undefined ? base : `${base}/${encodeURIComponent(name)}`;
}
