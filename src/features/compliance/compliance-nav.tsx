"use client";

import {
  CalendarClock,
  ClipboardList,
  Gavel,
  LayoutDashboard,
  ScrollText,
  Weight,
} from "lucide-react";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";

/** CMP-01…05: the compliance module's sections. */
export function ComplianceNav() {
  const tabs: SectionTab[] = [
    {
      href: "/compliance",
      label: "Overview",
      icon: LayoutDashboard,
      match: (pathname) => pathname === "/compliance",
    },
    { href: "/compliance/licences", label: "Licences", icon: ScrollText },
    { href: "/compliance/scales", label: "Scales", icon: Weight },
    { href: "/compliance/tasks", label: "Renewals", icon: ClipboardList },
    { href: "/compliance/inspections", label: "Inspections", icon: Gavel },
    { href: "/compliance/calendar", label: "Filing calendar", icon: CalendarClock },
  ];
  return <SectionTabs label="Compliance" tabs={tabs} />;
}
