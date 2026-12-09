"use client";

import { BookOpen, CalendarClock, ChartNoAxesColumn, ClipboardList, Factory } from "lucide-react";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";

/** PRD-01/02: the production module's sections. */
export function ProductionNav() {
  const tabs: SectionTab[] = [
    {
      href: "/production",
      label: "Today",
      icon: ClipboardList,
      match: (pathname) => pathname === "/production",
    },
    { href: "/production/plan", label: "Plan", icon: CalendarClock },
    { href: "/production/orders", label: "Orders", icon: Factory },
    { href: "/production/recipes", label: "Recipes", icon: BookOpen },
    { href: "/production/variance", label: "Variance", icon: ChartNoAxesColumn },
  ];
  return <SectionTabs label="Production" tabs={tabs} />;
}
