"use client";

import type { Permission } from "@supershop/shared";
import {
  AlarmClock,
  Calculator,
  ChartNoAxesColumn,
  ChevronRight,
  Scale,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { useSession } from "@/features/auth/session";

interface ReportLink {
  readonly href: string;
  readonly title: string;
  readonly description: string;
  readonly icon: LucideIcon;
  readonly allOf: readonly Permission[];
}

/** The reports this build has, by area (RPT-02…07). More join each area as they are built. */
const AREAS: readonly { readonly title: string; readonly reports: readonly ReportLink[] }[] = [
  {
    title: "Accounts",
    reports: [
      {
        href: "/reports/trial-balance",
        title: "Trial balance",
        description: "Debits, credits and balance of every account for a period and branch.",
        icon: Scale,
        allOf: ["account.view"],
      },
    ],
  },
  {
    title: "Customer credit",
    reports: [
      {
        href: "/credit/ageing",
        title: "Credit ageing",
        description: "What each customer owes, by how many days old the bills are.",
        icon: ChartNoAxesColumn,
        allOf: ["credit.view"],
      },
      {
        href: "/credit/overdue",
        title: "Overdue bills",
        description: "Credit bills past their due date, oldest first.",
        icon: AlarmClock,
        allOf: ["credit.view"],
      },
    ],
  },
  {
    title: "VAT",
    reports: [
      {
        href: "/vat",
        title: "Monthly VAT summary",
        description: "Output and input VAT by rate and the net payable for the 9.1 return.",
        icon: Calculator,
        allOf: ["vat.view"],
      },
      {
        href: "/vat/sales",
        title: "Sales register",
        description: "Every sale and return by VAT rate (Mushak 6.2 style), to Excel or CSV.",
        icon: Calculator,
        allOf: ["vat.view"],
      },
      {
        href: "/vat/purchases",
        title: "Purchase register",
        description: "Every goods receipt and purchase return (Mushak 6.1 style), to Excel or CSV.",
        icon: Calculator,
        allOf: ["vat.view"],
      },
    ],
  },
  {
    title: "Cashiers and shifts",
    reports: [
      {
        href: "/reports/cash-variance",
        title: "Cash over and short",
        description: "Expected and counted cash of every closed shift, by counter and cashier.",
        icon: Wallet,
        allOf: ["report.cashier", "shift.view"],
      },
    ],
  },
];

/** The report centre (4.13): every report the user may open, grouped by area. */
export function ReportsHome() {
  const { can } = useSession();
  const areas = AREAS.map((area) => ({
    ...area,
    reports: area.reports.filter((report) => report.allOf.every((permission) => can(permission))),
  })).filter((area) => area.reports.length > 0);
  return (
    <>
      <PageHeader
        title="Reports"
        description="Figures for a period and branch, to read on screen, print or export."
      />
      {areas.length === 0 ? (
        <EmptyState
          title="No reports for you yet"
          description="Your role does not include any report. Ask the owner for the report permissions you need."
        />
      ) : (
        <div className="flex flex-col gap-6">
          {areas.map((area) => (
            <section key={area.title} aria-labelledby={`area-${area.title}`}>
              <h2
                id={`area-${area.title}`}
                className="mb-2 text-sm font-medium text-muted-foreground"
              >
                {area.title}
              </h2>
              <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {area.reports.map((report) => (
                  <li key={report.href}>
                    <Link
                      href={report.href}
                      className="flex h-full items-start gap-3 rounded-lg border bg-card p-4 transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <report.icon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
                      <span className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="font-medium">{report.title}</span>
                        <span className="text-sm text-muted-foreground">{report.description}</span>
                      </span>
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
