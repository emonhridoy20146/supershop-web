"use client";

import {
  AlarmClock,
  ChartNoAxesColumn,
  HandCoins,
  Repeat,
  Landmark,
  ReceiptText,
  ScanSearch,
  ShieldHalf,
  WalletCards,
} from "lucide-react";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";
import { useSession } from "@/features/auth/session";

const OTHER = [
  "/credit/collections",
  "/credit/ageing",
  "/credit/overdue",
  "/credit/provisions",
  "/credit/limit-review",
  "/credit/month-invoices",
  "/credit/transfer-claims",
  "/credit/auto-debit",
];

const TABS: readonly SectionTab[] = [
  {
    href: "/credit",
    label: "Accounts",
    icon: WalletCards,
    match: (pathname) =>
      pathname === "/credit" ||
      (pathname.startsWith("/credit/") && !OTHER.some((path) => pathname.startsWith(path))),
  },
  { href: "/credit/collections", label: "Collections", icon: HandCoins },
  { href: "/credit/overdue", label: "Overdue", icon: AlarmClock },
  { href: "/credit/ageing", label: "Ageing", icon: ChartNoAxesColumn },
  { href: "/credit/limit-review", label: "Limit review", icon: ScanSearch },
  { href: "/credit/month-invoices", label: "Monthly invoices", icon: ReceiptText },
  { href: "/credit/transfer-claims", label: "Transfer claims", icon: Landmark },
  { href: "/credit/auto-debit", label: "Auto-debit", icon: Repeat },
];

export function CreditNav() {
  const { can } = useSession();
  const tabs = can("credit.write_off")
    ? [...TABS, { href: "/credit/provisions", label: "Doubtful-debt provision", icon: ShieldHalf }]
    : TABS;
  return <SectionTabs label="Credit" tabs={tabs} />;
}
