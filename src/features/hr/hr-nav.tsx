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
    {
      href: "/hr/employees",
      group: "People",
      label: "Employees",
      icon: Users,
      show: can("employee.view"),
    },
    {
      href: "/hr/attendance",
      group: "Time and leave",
      label: "Attendance",
      icon: ClipboardCheck,
      show: can("attendance.view"),
    },
    {
      href: "/hr/leave",
      group: "Time and leave",
      label: "Leave",
      icon: CalendarHeart,
      show: can("leave.view"),
      match: (pathname) => pathname === "/hr/leave",
    },
    {
      href: "/hr/payroll",
      group: "Pay",
      label: "Payroll",
      icon: Banknote,
      show: can("payroll.view"),
    },
    {
      href: "/hr/rosters",
      group: "Time and leave",
      label: "Rosters",
      icon: CalendarDays,
      show: can("roster.view"),
    },
    {
      href: "/hr/commissions",
      group: "Pay",
      label: "Commissions",
      icon: Percent,
      show: can("commission.view"),
    },
    {
      href: "/hr/advances",
      group: "Pay",
      label: "Advances",
      icon: HandCoins,
      show: can("payroll.view"),
    },
    {
      href: "/hr/salary-tax",
      group: "Pay",
      label: "Tax on salaries",
      icon: ReceiptText,
      show: can("payroll.view"),
    },
    {
      href: "/hr/settlements",
      group: "Pay",
      label: "Final settlements",
      icon: DoorOpen,
      show: can("payroll.view"),
    },
    {
      href: "/hr/maternity",
      group: "Time and leave",
      label: "Maternity",
      icon: Baby,
      show: can("leave.view"),
    },
    {
      href: "/hr/holidays",
      group: "Time and leave",
      label: "Holidays",
      icon: PartyPopper,
      show: can("leave.view") || can("roster.view"),
    },
    {
      href: "/hr/committee",
      group: "Workplace",
      label: "Complaints committee",
      icon: Scale,
      show: can("employee.view") || can("hr.case.manage"),
    },
    {
      href: "/hr/cases",
      group: "Workplace",
      label: "Complaints",
      icon: ShieldAlert,
      show: can("hr.case.manage"),
    },
    {
      href: "/hr/leave/types",
      group: "Set-up",
      label: "Kinds of leave",
      icon: ListChecks,
      show: can("leave.view"),
    },
    {
      href: "/hr/departments",
      group: "Set-up",
      label: "Departments",
      icon: Building,
      show: can("employee.view"),
    },
    {
      href: "/hr/designations",
      group: "Set-up",
      label: "Designations",
      icon: Briefcase,
      show: can("employee.view"),
    },
  ];
  return <SectionTabs label="People" tabs={tabs.filter((tab) => tab.show)} />;
}
