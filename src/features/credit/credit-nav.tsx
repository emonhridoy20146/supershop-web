"use client";

import { AlarmClock, ChartNoAxesColumn, HandCoins, WalletCards } from "lucide-react";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";

const TABS: readonly SectionTab[] = [
  {
    href: "/credit",
    label: "Accounts",
    icon: WalletCards,
    match: (pathname) =>
      pathname === "/credit" ||
      (pathname.startsWith("/credit/") &&
        !["/credit/collections", "/credit/ageing", "/credit/overdue"].some((path) =>
          pathname.startsWith(path),
        )),
  },
  { href: "/credit/collections", label: "Collections", icon: HandCoins },
  { href: "/credit/overdue", label: "Overdue", icon: AlarmClock },
  { href: "/credit/ageing", label: "Ageing", icon: ChartNoAxesColumn },
];

export function CreditNav() {
  return <SectionTabs label="Credit" tabs={TABS} />;
}
