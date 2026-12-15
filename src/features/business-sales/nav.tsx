"use client";

import type { Permission } from "@supershop/shared";
import { Building2, ClipboardList, FileText, MapPinned, Route, Tags, Truck } from "lucide-react";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";
import { useSession } from "@/features/auth/session";

export const B2B_ROOT = "/business-sales";
/** The B2B sales orders list (B2B-05). */
export const ORDERS = `${B2B_ROOT}/orders`;

const TABS: readonly { readonly tab: SectionTab; readonly permission: Permission }[] = [
  {
    tab: { href: `${B2B_ROOT}/customers`, group: "Selling", label: "Companies", icon: Building2 },
    permission: "business_customer.view",
  },
  {
    tab: { href: `${B2B_ROOT}/orders`, group: "Selling", label: "Orders", icon: ClipboardList },
    permission: "business_customer.view",
  },
  {
    tab: { href: `${B2B_ROOT}/quotes`, group: "Selling", label: "Quotes", icon: FileText },
    permission: "business_customer.view",
  },
  {
    tab: { href: `${B2B_ROOT}/challans`, group: "Selling", label: "Challans", icon: Truck },
    permission: "business_customer.view",
  },
  {
    tab: { href: `${B2B_ROOT}/price-lists`, group: "Prices", label: "Price lists", icon: Tags },
    permission: "business_customer.view",
  },
  {
    tab: { href: `${B2B_ROOT}/beats`, group: "Field sales", label: "Beats", icon: Route },
    permission: "beat.manage",
  },
  {
    tab: { href: `${B2B_ROOT}/visits`, group: "Field sales", label: "Visits", icon: MapPinned },
    permission: "beat.manage",
  },
];

/**
 * B2B-01…08: the business sales section's tabs, as far as the person may open them.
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
