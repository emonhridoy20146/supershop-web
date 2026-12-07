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
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";
import { useSession } from "@/features/auth/session";
import { useFeature } from "@/features/platform/api";
import { FeatureGate } from "@/features/platform/feature-gate";

export const ANALYTICS_ROOT = "/analytics";

const SCHEDULES = `${ANALYTICS_ROOT}/schedules`;

/** The self-service workspace (OPS-05 flag `web.analyticsWorkspace`): the explorer and its emails. */
const inWorkspace = (pathname: string) =>
  pathname === ANALYTICS_ROOT || pathname.startsWith(SCHEDULES);

const TABS: readonly {
  readonly tab: SectionTab;
  readonly anyOf: readonly Permission[];
  readonly workspace?: true;
}[] = [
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
    workspace: true,
  },
  {
    tab: { href: SCHEDULES, label: "Scheduled emails", icon: CalendarClock },
    anyOf: ["analytics.manage"],
    workspace: true,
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
  const workspace = useFeature("web.analyticsWorkspace");
  return (
    <SectionTabs
      label="Analytics"
      tabs={TABS.filter(
        (entry) =>
          entry.anyOf.some((permission) => can(permission)) && (workspace || !entry.workspace),
      ).map((entry) => entry.tab)}
    />
  );
}

/** The workspace's screens say so when the business switched it off for the branch. */
export function AnalyticsGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (!inWorkspace(pathname)) return <>{children}</>;
  return (
    <FeatureGate
      feature="web.analyticsWorkspace"
      fallback={{ href: `${ANALYTICS_ROOT}/executive`, label: "Open the executive dashboard" }}
    >
      {children}
    </FeatureGate>
  );
}
