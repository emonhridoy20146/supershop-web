"use client";

import type { Permission } from "@supershop/shared";
import { LifeBuoy, ShieldAlert, Wrench } from "lucide-react";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";
import { useSession } from "@/features/auth/session";

export const SERVICE_ROOT = "/service";
export const TICKETS = `${SERVICE_ROOT}/tickets`;
export const WARRANTY = `${SERVICE_ROOT}/warranty`;
export const RECALLS = `${SERVICE_ROOT}/recalls`;

const TABS: readonly { readonly tab: SectionTab; readonly permission: Permission }[] = [
  { tab: { href: TICKETS, label: "Tickets", icon: LifeBuoy }, permission: "ticket.view" },
  { tab: { href: WARRANTY, label: "Warranty service", icon: Wrench }, permission: "ticket.view" },
  { tab: { href: RECALLS, label: "Recalls", icon: ShieldAlert }, permission: "product.view" },
];

/** SVC-01…05: the customer service section's tabs, as far as the person may open them. */
export function ServiceNav() {
  const { can } = useSession();
  return (
    <SectionTabs
      label="Customer service"
      tabs={TABS.filter((entry) => can(entry.permission)).map((entry) => entry.tab)}
    />
  );
}
