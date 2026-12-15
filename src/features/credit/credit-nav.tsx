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
    group: "Daily work",
    label: "Accounts",
    icon: WalletCards,
    match: (pathname) =>
      pathname === "/credit" ||
      (pathname.startsWith("/credit/") && !OTHER.some((path) => pathname.startsWith(path))),
  },
  { href: "/credit/collections", group: "Daily work", label: "Collections", icon: HandCoins },
  { href: "/credit/overdue", group: "Daily work", label: "Overdue", icon: AlarmClock },
  {
    href: "/credit/month-invoices",
    group: "Daily work",
    label: "Monthly invoices",
    icon: ReceiptText,
  },
  { href: "/credit/ageing", group: "Review", label: "Ageing", icon: ChartNoAxesColumn },
  { href: "/credit/limit-review", group: "Review", label: "Limit review", icon: ScanSearch },
  { href: "/credit/transfer-claims", group: "Money in", label: "Transfer claims", icon: Landmark },
  { href: "/credit/auto-debit", group: "Money in", label: "Auto-debit", icon: Repeat },
];

export function CreditNav() {
  const { can } = useSession();
  const tabs = can("credit.write_off")
    ? [
        ...TABS,
        {
          href: "/credit/provisions",
          label: "Doubtful-debt provision",
          icon: ShieldHalf,
          group: "Review",
        },
      ]
    : TABS;
  return <SectionTabs label="Credit" tabs={tabs} />;
}
