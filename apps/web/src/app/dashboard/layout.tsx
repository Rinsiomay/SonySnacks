import type { ReactNode } from "react";

import { PageDataCache } from "@/components/shared/page-data-cache";

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return <PageDataCache>{children}</PageDataCache>;
}
