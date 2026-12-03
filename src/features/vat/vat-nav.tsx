"use client";

import {
  BookText,
  Calculator,
  Factory,
  FileBadge,
  FileStack,
  FileText,
  ListChecks,
  Scale,
  ShieldCheck,
  ShoppingBag,
} from "lucide-react";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";

const TABS: readonly SectionTab[] = [
  {
    href: "/vat",
    label: "Monthly summary",
    icon: Calculator,
    match: (pathname) => pathname === "/vat",
  },
  { href: "/vat/return", label: "Return (9.1)", icon: FileBadge },
  { href: "/vat/sales", label: "Sales register", icon: BookText },
  { href: "/vat/purchases", label: "Purchase register", icon: ShoppingBag },
  { href: "/vat/register-6-2-1", label: "Register 6.2.1", icon: ListChecks },
  { href: "/vat/mushak-6-10", label: "Above the limit (6.10)", icon: FileStack },
  { href: "/vat/input-credit", label: "Input credit", icon: ShieldCheck },
  { href: "/vat/adjustments", label: "Adjustments", icon: Scale },
  { href: "/vat/notes", label: "Credit and debit notes", icon: FileText },
  { href: "/vat/coefficients", label: "Mushak 4.3", icon: Factory },
];

export function VatNav() {
  return <SectionTabs label="VAT" tabs={TABS} />;
}
