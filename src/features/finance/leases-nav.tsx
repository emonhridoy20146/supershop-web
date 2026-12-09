"use client";

import { Scale, Store } from "lucide-react";
import { SectionTabs } from "@/components/section-tabs";

export function LeasesNav() {
  return (
    <SectionTabs
      label="Leases"
      tabs={[
        {
          href: "/accounting/leases",
          label: "Leases",
          icon: Store,
          match: (pathname) => !pathname.startsWith("/accounting/leases/tax"),
        },
        { href: "/accounting/leases/tax", label: "Tax reconciliation", icon: Scale },
      ]}
    />
  );
}
