"use client";

import {
  BarChart3,
  BadgeDollarSign,
  Gift,
  Megaphone,
  MessageSquareHeart,
  MonitorPlay,
  Tv,
  Workflow,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";
import { EmptyState } from "@/components/states";
import { useSession } from "@/features/auth/session";

export const MARKETING_TABS: readonly (SectionTab & { anyOf: readonly string[] })[] = [
  {
    href: "/marketing/campaigns",
    group: "Customers",
    label: "Campaigns",
    icon: Megaphone,
    anyOf: ["campaign.view"],
  },
  {
    href: "/marketing/automations",
    group: "Customers",
    label: "Automations",
    icon: Workflow,
    anyOf: ["campaign.view"],
  },
  {
    href: "/marketing/referrals",
    group: "Customers",
    label: "Referrals",
    icon: Gift,
    anyOf: ["referral.manage"],
  },
  {
    href: "/marketing/feedback",
    group: "Customers",
    label: "Feedback",
    icon: MessageSquareHeart,
    anyOf: ["feedback.view"],
  },
  {
    href: "/marketing/ad-bookings",
    group: "In-store screens",
    label: "Ad bookings",
    icon: BadgeDollarSign,
    anyOf: ["ad_booking.view"],
  },
  {
    href: "/marketing/display-ads",
    group: "In-store screens",
    label: "Screen ads",
    icon: MonitorPlay,
    anyOf: ["display.manage"],
  },
  {
    href: "/marketing/display-plays",
    group: "In-store screens",
    label: "Proof of play",
    icon: BarChart3,
    anyOf: ["display.manage", "report.sales"],
  },
  {
    href: "/marketing/screens",
    group: "In-store screens",
    label: "Screens",
    icon: Tv,
    anyOf: ["display.manage"],
  },
];

/** The tabs this person may open, in order. */
export function marketingTabsFor(has: (permission: string) => boolean) {
  return MARKETING_TABS.filter((tab) => tab.anyOf.some((permission) => has(permission)));
}

/** Marketing's sections (MKT-03…10, CFD-09 screen ads, ADS-01 in-store screens and ad bookings). */
export function MarketingNav() {
  const { permissions } = useSession();
  return (
    <SectionTabs
      label="Marketing"
      tabs={marketingTabsFor((permission) => permissions.has(permission))}
    />
  );
}

/** `/marketing`: opens the first section this person may use. */
export function MarketingIndex() {
  const { permissions } = useSession();
  const router = useRouter();
  const first = marketingTabsFor((permission) => permissions.has(permission))[0];
  useEffect(() => {
    if (first) router.replace(first.href);
  }, [first, router]);
  return first ? null : (
    <EmptyState
      icon={Megaphone}
      title="No marketing work for you"
      description="Your roles have no marketing sections. Ask the owner if you should."
      as="h1"
    />
  );
}
