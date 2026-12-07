"use client";

import type { Permission } from "@supershop/shared";
import {
  CalendarClock,
  CalendarRange,
  Compass,
  Gauge,
  Layers,
  LineChart,
  ShoppingBasket,
} from "lucide-react";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";
import { useSession } from "@/features/auth/session";

export const ANALYTICS_ROOT = "/analytics";

const TABS: readonly { readonly tab: SectionTab; readonly permission: Permission }[] = [
  {
    tab: { href: `${ANALYTICS_ROOT}/executive`, label: "Executive", icon: Gauge },
    permission: "analytics.view",
  },
  {
    tab: {
      href: ANALYTICS_ROOT,
      label: "Explore",
      icon: Compass,
      match: (pathname) => pathname === ANALYTICS_ROOT,
    },
    permission: "analytics.view",
  },
  {
    tab: { href: `${ANALYTICS_ROOT}/schedules`, label: "Scheduled emails", icon: CalendarClock },
    permission: "analytics.manage",
  },
  {
    tab: { href: `${ANALYTICS_ROOT}/forecasts`, label: "Forecast", icon: LineChart },
    permission: "forecast.view",
  },
  {
    tab: { href: `${ANALYTICS_ROOT}/events`, label: "Events", icon: CalendarRange },
    permission: "forecast.view",
  },
  {
    tab: { href: `${ANALYTICS_ROOT}/assortment`, label: "Assortment", icon: Layers },
    permission: "forecast.view",
  },
  {
    tab: { href: `${ANALYTICS_ROOT}/affinity`, label: "Bought together", icon: ShoppingBasket },
    permission: "forecast.view",
  },
];

/** BIZ-01…12: the analytics section's tabs, as far as the person may open them. */
export function AnalyticsNav() {
  const { can } = useSession();
  return (
    <SectionTabs
      label="Analytics"
      tabs={TABS.filter((entry) => can(entry.permission)).map((entry) => entry.tab)}
    />
  );
}
