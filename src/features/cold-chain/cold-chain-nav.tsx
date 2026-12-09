"use client";

import { AlertTriangle, LayoutDashboard, Refrigerator, Thermometer, Truck } from "lucide-react";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";

/** CLD-01…03: the cold chain's sections. */
export function ColdChainNav() {
  const tabs: SectionTab[] = [
    {
      href: "/cold-chain",
      label: "Overview",
      icon: LayoutDashboard,
      match: (pathname) => pathname === "/cold-chain",
    },
    { href: "/cold-chain/units", label: "Units", icon: Refrigerator },
    { href: "/cold-chain/readings", label: "Readings", icon: Thermometer },
    { href: "/cold-chain/deviations", label: "Deviations", icon: AlertTriangle },
    { href: "/cold-chain/dispatch-checks", label: "Cool-box checks", icon: Truck },
  ];
  return <SectionTabs label="Cold chain" tabs={tabs} />;
}
