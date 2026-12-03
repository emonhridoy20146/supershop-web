"use client";

import { HandCoins, Scale, Sprout, Users } from "lucide-react";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";
import { useSession } from "@/features/auth/session";

const TABS: readonly (SectionTab & { anyOf: readonly string[] })[] = [
  {
    href: "/purchasing/farm",
    label: "Collections",
    icon: Sprout,
    anyOf: ["farm.collect", "farm.payout"],
    match: (pathname) =>
      pathname === "/purchasing/farm" || pathname.startsWith("/purchasing/farm/collections"),
  },
  {
    href: "/purchasing/farm/payouts",
    label: "Payouts",
    icon: HandCoins,
    anyOf: ["farm.payout"],
  },
  {
    href: "/purchasing/farm/farmers",
    label: "Farmers",
    icon: Users,
    anyOf: ["farm.manage", "farm.collect"],
  },
  {
    href: "/purchasing/farm/prices",
    label: "Benchmark prices",
    icon: Scale,
    anyOf: ["farm.manage", "farm.collect"],
  },
];

/** PUR-13: the parts of farm buying the user may see. */
export function FarmNav() {
  const { permissions } = useSession();
  const tabs = TABS.filter((tab) => tab.anyOf.some((permission) => permissions.has(permission)));
  return <SectionTabs label="Farm produce" tabs={tabs} />;
}
