"use client";

import { ArrowDownToLine, Grid3x3, ShieldCheck } from "lucide-react";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";
import { useSession } from "@/features/auth/session";

const TABS: readonly (SectionTab & { anyOf: readonly string[] })[] = [
  { href: "/warehouse/bins", label: "Bins", icon: Grid3x3, anyOf: ["warehouse.view"] },
  {
    href: "/warehouse/putaway",
    label: "Put-away",
    icon: ArrowDownToLine,
    anyOf: ["warehouse.view"],
  },
  { href: "/warehouse/quality", label: "Quality", icon: ShieldCheck, anyOf: ["warehouse.view"] },
];

/** The warehouse's sections (WMS-01…03, 09); more join as the phase-6 warehouse API lands. */
export function WarehouseNav() {
  const { permissions } = useSession();
  const tabs = TABS.filter((tab) => tab.anyOf.some((permission) => permissions.has(permission)));
  return <SectionTabs label="Warehouse" tabs={tabs} />;
}
