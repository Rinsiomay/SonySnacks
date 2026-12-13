"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

import type { SaleProductOption } from "@/lib/sales";

const PageCache = createContext<{
  pages: Map<string, ReactNode>;
  saleProducts: Map<string, SaleProductOption[]>;
} | null>(null);

export function PageDataCache({ children }: { children: ReactNode }) {
  const [snapshots] = useState(() => ({
    pages: new Map<string, ReactNode>(),
    saleProducts: new Map<string, SaleProductOption[]>(),
  }));
  return <PageCache.Provider value={snapshots}>{children}</PageCache.Provider>;
}

export function PreviousPageData({ cacheKey, readOnly, children }: {
  cacheKey: string;
  readOnly: boolean;
  children: ReactNode;
}) {
  const snapshots = useContext(PageCache)?.pages;
  const snapshot = snapshots?.get(cacheKey);
  if (!snapshot) return children;
  return readOnly ? <fieldset disabled className="contents">{snapshot}</fieldset> : snapshot;
}

export function PageDataSnapshot({ cacheKey, children }: { cacheKey: string; children: ReactNode }) {
  const snapshots = useContext(PageCache)?.pages;
  useEffect(() => {
    snapshots?.set(cacheKey, children);
  }, [cacheKey, children, snapshots]);
  return children;
}

export function useSaleProductSnapshots() {
  return useContext(PageCache)?.saleProducts;
}
