"use client";

import { HandCoins, WalletCards } from "lucide-react";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";

const TABS: readonly SectionTab[] = [
  {
    href: "/credit",
    label: "Accounts",
    icon: WalletCards,
    match: (pathname) =>
      pathname === "/credit" ||
      (pathname.startsWith("/credit/") && !pathname.startsWith("/credit/collections")),
  },
  { href: "/credit/collections", label: "Collections", icon: HandCoins },
];

export function CreditNav() {
  return <SectionTabs label="Credit" tabs={TABS} />;
}
