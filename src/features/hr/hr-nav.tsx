"use client";

import {
  Baby,
  Banknote,
  Briefcase,
  Building,
  CalendarDays,
  CalendarHeart,
  ClipboardCheck,
  DoorOpen,
  HandCoins,
  ListChecks,
  PartyPopper,
  Percent,
  ReceiptText,
  Scale,
  ShieldAlert,
  Users,
} from "lucide-react";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";
import { useSession } from "@/features/auth/session";

/** HRM-01…05: people, their time and their leave; each tab for those who may see it. */
export function HrNav() {
  const { can } = useSession();
  const tabs: (SectionTab & { readonly show: boolean })[] = [
    { href: "/hr/employees", label: "Employees", icon: Users, show: can("employee.view") },
    { href: "/hr/rosters", label: "Rosters", icon: CalendarDays, show: can("roster.view") },
    {
      href: "/hr/attendance",
      label: "Attendance",
      icon: ClipboardCheck,
      show: can("attendance.view"),
    },
    {
      href: "/hr/leave",
      label: "Leave",
      icon: CalendarHeart,
      show: can("leave.view"),
      match: (pathname) => pathname === "/hr/leave",
    },
    { href: "/hr/leave/types", label: "Kinds of leave", icon: ListChecks, show: can("leave.view") },
    { href: "/hr/maternity", label: "Maternity", icon: Baby, show: can("leave.view") },
    {
      href: "/hr/holidays",
      label: "Holidays",
      icon: PartyPopper,
      show: can("leave.view") || can("roster.view"),
    },
    { href: "/hr/payroll", label: "Payroll", icon: Banknote, show: can("payroll.view") },
    { href: "/hr/advances", label: "Advances", icon: HandCoins, show: can("payroll.view") },
    {
      href: "/hr/commissions",
      label: "Commissions",
      icon: Percent,
      show: can("commission.view"),
    },
    {
      href: "/hr/salary-tax",
      label: "Tax on salaries",
      icon: ReceiptText,
      show: can("payroll.view"),
    },
    {
      href: "/hr/settlements",
      label: "Final settlements",
      icon: DoorOpen,
      show: can("payroll.view"),
    },
    {
      href: "/hr/committee",
      label: "Complaints committee",
      icon: Scale,
      show: can("employee.view") || can("hr.case.manage"),
    },
    { href: "/hr/cases", label: "Complaints", icon: ShieldAlert, show: can("hr.case.manage") },
    { href: "/hr/departments", label: "Departments", icon: Building, show: can("employee.view") },
    {
      href: "/hr/designations",
      label: "Designations",
      icon: Briefcase,
      show: can("employee.view"),
    },
  ];
  return <SectionTabs label="People" tabs={tabs.filter((tab) => tab.show)} />;
}
