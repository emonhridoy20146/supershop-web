"use client";

import {
  BadgeCheck,
  CalendarClock,
  ClipboardList,
  FileText,
  Gavel,
  LayoutDashboard,
  Lock,
  Map as MapIcon,
  ScrollText,
  TriangleAlert,
  Weight,
} from "lucide-react";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";
import { useSession } from "@/features/auth/session";

/** CUS-09, 11, 14: the privacy sections (D-243), with icons the compliance pages already load. */
const PRIVACY_TABS: SectionTab[] = [
  { href: "/compliance/privacy/requests", label: "Data requests", icon: FileText },
  { href: "/compliance/privacy/breaches", label: "Data breaches", icon: TriangleAlert },
  { href: "/compliance/privacy/register", label: "Processing register", icon: BadgeCheck },
  { href: "/compliance/privacy/data-map", label: "Data map", icon: MapIcon },
];

/** CMP-01…05, VAT-21 and CUS-09…14: the compliance module's sections, as far as the caller may open them. */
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
    ...(can("privacy.view") ? PRIVACY_TABS : []),
  ];
  if (tabs.length < 2) return null;
  return <SectionTabs label="Compliance" tabs={tabs} />;
}
