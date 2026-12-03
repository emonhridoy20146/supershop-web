"use client";

import { ArrowLeftRight, Coins, FileSpreadsheet, Landmark, Smartphone, Wallet } from "lucide-react";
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

/** FIN-11: shown to those who keep the petty cash floats. */
const PETTY_TAB: SectionTab = { href: "/cash/petty-cash", label: "Petty cash", icon: Coins };

export function CashNav() {
  const { can } = useSession();
  const tabs = [
    ...TABS,
    ...(can("petty_cash.manage") ? [PETTY_TAB] : []),
    ...(can("bank_rec.manage") ? [BANK_TAB] : []),
  ];
  return <SectionTabs label="Cash and bank" tabs={tabs} />;
}
