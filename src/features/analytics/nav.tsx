"use client";

import type { Permission } from "@supershop/shared";
import {
  CalendarClock,
  CalendarRange,
  ClipboardCheck,
  Compass,
  Gauge,
  Layers,
  Lightbulb,
  LineChart,
  ShoppingBasket,
  Target,
} from "lucide-react";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";
import { useSession } from "@/features/auth/session";

export const ANALYTICS_ROOT = "/analytics";

const TABS: readonly { readonly tab: SectionTab; readonly anyOf: readonly Permission[] }[] = [
  {
    tab: { href: `${ANALYTICS_ROOT}/executive`, label: "Executive", icon: Gauge },
    anyOf: ["analytics.view"],
  },
  {
    tab: {
      href: ANALYTICS_ROOT,
      label: "Explore",
      icon: Compass,
      match: (pathname) => pathname === ANALYTICS_ROOT,
    },
    anyOf: ["analytics.view"],
  },
  {
    tab: { href: `${ANALYTICS_ROOT}/schedules`, label: "Scheduled emails", icon: CalendarClock },
    anyOf: ["analytics.manage"],
  },
  {
    tab: { href: `${ANALYTICS_ROOT}/insights`, label: "Insights", icon: Lightbulb },
    anyOf: ["analytics.view", "loss_prevention.view"],
  },
  {
    tab: { href: `${ANALYTICS_ROOT}/kpis`, label: "KPI targets", icon: Target },
    anyOf: ["kpi.view"],
  },
  {
    tab: { href: `${ANALYTICS_ROOT}/scorecards`, label: "Scorecards", icon: ClipboardCheck },
    anyOf: ["kpi.view"],
  },
  {
    tab: { href: `${ANALYTICS_ROOT}/forecasts`, label: "Forecast", icon: LineChart },
    anyOf: ["forecast.view"],
  },
  {
    tab: { href: `${ANALYTICS_ROOT}/events`, label: "Events", icon: CalendarRange },
    anyOf: ["forecast.view"],
  },
  {
    tab: { href: `${ANALYTICS_ROOT}/assortment`, label: "Assortment", icon: Layers },
    anyOf: ["forecast.view"],
  },
  {
    tab: { href: `${ANALYTICS_ROOT}/affinity`, label: "Bought together", icon: ShoppingBasket },
    anyOf: ["forecast.view"],
  },
];

/** BIZ-01…12: the analytics section's tabs, as far as the person may open them. */
export function AnalyticsNav() {
  const { can } = useSession();
  return (
    <SectionTabs
      label="Analytics"
      tabs={TABS.filter((entry) => entry.anyOf.some((permission) => can(permission))).map(
        (entry) => entry.tab,
      )}
    />
  );
}
