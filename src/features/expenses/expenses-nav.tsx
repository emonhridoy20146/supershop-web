"use client";

import { ReceiptText, Repeat, Tags } from "lucide-react";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";

const TABS: readonly SectionTab[] = [
  {
    href: "/expenses",
    label: "Expenses",
    icon: ReceiptText,
    match: (pathname) =>
      pathname === "/expenses" ||
      (pathname.startsWith("/expenses/") &&
        !pathname.startsWith("/expenses/recurring") &&
        !pathname.startsWith("/expenses/categories")),
  },
  { href: "/expenses/recurring", label: "Recurring", icon: Repeat },
  { href: "/expenses/categories", label: "Categories", icon: Tags },
];

export function ExpensesNav() {
  return <SectionTabs label="Expenses" tabs={TABS} />;
}
