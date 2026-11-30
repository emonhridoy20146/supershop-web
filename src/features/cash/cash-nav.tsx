"use client";

import { ArrowLeftRight, Landmark, Smartphone, Wallet } from "lucide-react";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";

const TABS: readonly SectionTab[] = [
  {
    href: "/cash",
    label: "Cash position",
    icon: Wallet,
    match: (pathname) => pathname === "/cash",
  },
  { href: "/cash/accounts", label: "Accounts", icon: Landmark },
  { href: "/cash/transfers", label: "Transfers and deposits", icon: ArrowLeftRight },
  { href: "/cash/wallet", label: "Wallet takings", icon: Smartphone },
];

export function CashNav() {
  return <SectionTabs label="Cash and bank" tabs={TABS} />;
}
