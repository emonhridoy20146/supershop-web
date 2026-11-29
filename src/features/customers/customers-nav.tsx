"use client";

import { UserRound, UsersRound } from "lucide-react";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";

const TABS: readonly SectionTab[] = [
  {
    href: "/customers",
    label: "Customers",
    icon: UserRound,
    match: (pathname) =>
      pathname === "/customers" ||
      (pathname.startsWith("/customers/") && !pathname.startsWith("/customers/groups")),
  },
  { href: "/customers/groups", label: "Groups", icon: UsersRound },
];

export function CustomersNav() {
  return <SectionTabs label="Customers" tabs={TABS} />;
}
