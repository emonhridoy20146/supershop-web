"use client";

import { BookText, Calculator, FileText, Scale, ShieldCheck, ShoppingBag } from "lucide-react";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";

const TABS: readonly SectionTab[] = [
  {
    href: "/vat",
    label: "Monthly summary",
    icon: Calculator,
    match: (pathname) => pathname === "/vat",
  },
  { href: "/vat/sales", label: "Sales register", icon: BookText },
  { href: "/vat/purchases", label: "Purchase register", icon: ShoppingBag },
  { href: "/vat/input-credit", label: "Input credit", icon: ShieldCheck },
  { href: "/vat/adjustments", label: "Adjustments", icon: Scale },
  { href: "/vat/notes", label: "Credit and debit notes", icon: FileText },
];

export function VatNav() {
  return <SectionTabs label="VAT" tabs={TABS} />;
}
