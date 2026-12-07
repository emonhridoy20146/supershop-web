"use client";

import type { Permission } from "@supershop/shared";
import { Building2, FileText, Tags } from "lucide-react";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";
import { useSession } from "@/features/auth/session";

export const B2B_ROOT = "/business-sales";

const TABS: readonly { readonly tab: SectionTab; readonly permission: Permission }[] = [
  {
    tab: { href: `${B2B_ROOT}/customers`, label: "Companies", icon: Building2 },
    permission: "business_customer.view",
  },
  {
    tab: { href: `${B2B_ROOT}/price-lists`, label: "Price lists", icon: Tags },
    permission: "business_customer.view",
  },
  {
    tab: { href: `${B2B_ROOT}/quotes`, label: "Quotes", icon: FileText },
    permission: "business_customer.view",
  },
];

/**
 * B2B-01…08: the business sales section's tabs, as far as the person may open them. Orders,
 * challans and beats join with their screens (7.21 slices D–E).
 */
export function BusinessSalesNav() {
  const { can } = useSession();
  return (
    <SectionTabs
      label="Business sales"
      tabs={TABS.filter((entry) => can(entry.permission)).map((entry) => entry.tab)}
    />
  );
}
