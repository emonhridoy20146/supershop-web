"use client";

import {
  CalendarClock,
  ClipboardList,
  Gavel,
  LayoutDashboard,
  Lock,
  ScrollText,
  Weight,
} from "lucide-react";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";
import { useSession } from "@/features/auth/session";

/** CMP-01…05 and VAT-21: the compliance module's sections, as far as the caller may open them. */
export function ComplianceNav() {
  const { can } = useSession();
  const registers: SectionTab[] = [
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
  const tabs = [
    ...(can("compliance.view") ? registers : []),
    ...(can("legal_hold.view")
      ? [{ href: "/compliance/legal-holds", label: "Legal holds", icon: Lock }]
      : []),
  ];
  if (tabs.length < 2) return null;
  return <SectionTabs label="Compliance" tabs={tabs} />;
}
