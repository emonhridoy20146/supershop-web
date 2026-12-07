"use client";

import { Crown, Merge, UserRound, UsersRound } from "lucide-react";
import { useSession } from "@/features/auth/session";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";

const TABS: readonly SectionTab[] = [
  {
    href: "/customers",
    label: "Customers",
    icon: UserRound,
    match: (pathname) =>
      pathname === "/customers" ||
      (pathname.startsWith("/customers/") &&
        !pathname.startsWith("/customers/groups") &&
        !pathname.startsWith("/customers/tiers") &&
        !pathname.startsWith("/customers/duplicates")),
  },
  { href: "/customers/groups", label: "Groups", icon: UsersRound },
  { href: "/customers/tiers", label: "Tiers", icon: Crown },
];

export function CustomersNav() {
  const { can } = useSession();
  const tabs = can("customer.merge")
    ? [...TABS, { href: "/customers/duplicates", label: "Possible duplicates", icon: Merge }]
    : TABS;
  return <SectionTabs label="Customers" tabs={tabs} />;
}
