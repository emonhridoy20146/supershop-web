"use client";

import type { Permission } from "@supershop/shared";
import { Gavel, LifeBuoy, ShieldAlert, Wrench } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { PageSkeleton } from "@/components/states";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";
import { useSession } from "@/features/auth/session";

export const SERVICE_ROOT = "/service";
export const TICKETS = `${SERVICE_ROOT}/tickets`;
export const WARRANTY = `${SERVICE_ROOT}/warranty`;
export const RECALLS = `${SERVICE_ROOT}/recalls`;
export const CONSUMER_CASES = `${SERVICE_ROOT}/consumer-cases`;

const TABS: readonly { readonly tab: SectionTab; readonly permission: Permission }[] = [
  { tab: { href: TICKETS, label: "Tickets", icon: LifeBuoy }, permission: "ticket.view" },
  { tab: { href: WARRANTY, label: "Warranty service", icon: Wrench }, permission: "ticket.view" },
  { tab: { href: RECALLS, label: "Recalls", icon: ShieldAlert }, permission: "product.view" },
  {
    tab: { href: CONSUMER_CASES, label: "Consumer cases", icon: Gavel },
    permission: "consumer_case.view",
  },
];

/** The first service tab the person may open (for /service). */
export function useFirstServiceTab(): string | null {
  const { can } = useSession();
  return TABS.find((entry) => can(entry.permission))?.tab.href ?? null;
}

/** SVC-01…08: the customer service section's tabs, as far as the person may open them. */
export function ServiceNav() {
  const { can } = useSession();
  return (
    <SectionTabs
      label="Customer service"
      tabs={TABS.filter((entry) => can(entry.permission)).map((entry) => entry.tab)}
    />
  );
}

/** /service: opens the first section the person may use (tickets for most, cases for compliance). */
export function ServiceHome() {
  const router = useRouter();
  const first = useFirstServiceTab();
  useEffect(() => {
    if (first) router.replace(first);
  }, [first, router]);
  return <PageSkeleton />;
}
