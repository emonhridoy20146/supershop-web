"use client";

import { ArrowLeftRight, FileSpreadsheet, Landmark, Smartphone, Wallet } from "lucide-react";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";
import { useSession } from "@/features/auth/session";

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

/** FIN-03: shown to those who reconcile the bank. */
const BANK_TAB: SectionTab = {
  href: "/cash/bank-statements",
  label: "Bank statements",
  icon: FileSpreadsheet,
};

export function CashNav() {
  const { can } = useSession();
  return (
    <SectionTabs label="Cash and bank" tabs={can("bank_rec.manage") ? [...TABS, BANK_TAB] : TABS} />
  );
}
