"use client";

import { Truck, UserCheck, Warehouse } from "lucide-react";
import { SectionTabs } from "@/components/section-tabs";

export const SCORECARDS = "/analytics/scorecards";

/** The scorecards' own tabs. */
export function ScorecardsNav() {
  return (
    <SectionTabs
      label="Scorecards"
      tabs={[
        { href: `${SCORECARDS}/suppliers`, label: "Suppliers", icon: Truck },
        { href: `${SCORECARDS}/warehouses`, label: "Warehouses", icon: Warehouse },
        { href: `${SCORECARDS}/staff`, label: "Staff", icon: UserCheck },
      ]}
    />
  );
}
