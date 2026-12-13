import { Suspense, type ReactNode } from "react";

import { FeedbackState } from "./feedback-state";
import { PreviousPageData } from "./page-data-cache";

export function CenteredLoading({ title, className = "" }: { title: string; className?: string }) {
  return (
    <div className={`grid min-h-56 place-items-center ${className}`}>
      <div className="w-full max-w-[440px]">
        <FeedbackState state="loading" title={title} />
      </div>
    </div>
  );
}

export function PageData({ cacheKey, heading, loading, readOnlyWhileRefreshing = false, children }: {
  cacheKey: string;
  heading: ReactNode;
  loading: string;
  readOnlyWhileRefreshing?: boolean;
  children: ReactNode;
}) {
  return (
    <Suspense key={cacheKey} fallback={
      <PreviousPageData cacheKey={cacheKey} readOnly={readOnlyWhileRefreshing}>
        <div data-page-loading className="flex min-w-0 flex-col gap-asah-16">
          {heading}
          <CenteredLoading title={loading} className="flex-1" />
        </div>
      </PreviousPageData>
    }>
      {children}
    </Suspense>
  );
}
