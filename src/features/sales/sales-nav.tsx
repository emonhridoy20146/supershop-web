"use client";

import { ReceiptText, Undo2 } from "lucide-react";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";

const TABS: readonly SectionTab[] = [
  {
    href: "/sales",
    label: "Sales",
    icon: ReceiptText,
    match: (pathname) =>
      pathname === "/sales" ||
      (pathname.startsWith("/sales/") && !pathname.startsWith("/sales/returns")),
  },
  { href: "/sales/returns", label: "Returns", icon: Undo2 },
];

export function SalesNav() {
  return <SectionTabs label="Sales" tabs={TABS} />;
}
