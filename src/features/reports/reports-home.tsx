"use client";

import {
  REPORT_GROUP_LABELS,
  REPORT_GROUP_PERMISSIONS,
  REPORT_GROUPS,
  REPORTS,
  type Permission,
  type ReportGroup,
} from "@supershop/shared";
import {
  AlarmClock,
  BarChart3,
  Boxes,
  Calculator,
  ChartNoAxesColumn,
  ChevronRight,
  Coins,
  Landmark,
  MonitorPlay,
  Search,
  ShoppingCart,
  Timer,
  TrendingUp,
  Truck,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Input } from "@/components/ui/input";
import { useSession } from "@/features/auth/session";

export interface ReportLink {
  readonly href: string;
  readonly title: string;
  readonly description: string;
  readonly icon: LucideIcon;
  readonly allOf: readonly Permission[];
}

const GROUP_ICONS: Readonly<Record<ReportGroup, LucideIcon>> = {
  sales: ShoppingCart,
  profit: TrendingUp,
  stock: Boxes,
  purchase: Truck,
  cashier: Timer,
  accounting: Landmark,
};

/** Screen-built reports that sit with a server-run group. */
const GROUP_EXTRAS: Readonly<Partial<Record<ReportGroup, readonly ReportLink[]>>> = {
  accounting: [
    {
      href: "/accounting/loyalty-liability",
      title: "Loyalty points liability",
      description:
        "Revenue deferred for points (IFRS 15), released on redemption and as breakage, measured each day.",
      icon: Landmark,
      allOf: ["report.accounting"],
    },
  ],
  sales: [
    {
      href: "/marketing/display-plays",
      title: "Proof of play",
      description:
        "How often each screen ad was shown on the customer displays and in-store screens, by picture, branch, day or screen.",
      icon: MonitorPlay,
      allOf: ["report.sales"],
    },
  ],
};

/** The report centre's areas: the server-run reports by group, then credit and VAT. */
export const REPORT_AREAS: readonly {
  readonly title: string;
  readonly reports: readonly ReportLink[];
}[] = [
  ...REPORT_GROUPS.map((group) => ({
    title: REPORT_GROUP_LABELS[group],
    reports: [
      ...REPORTS.filter((report) => report.group === group).map((report) => ({
        href: `/reports/${report.key}`,
        title: report.title,
        description: report.description,
        icon: GROUP_ICONS[group],
        // A report may need more than its group's permission (consolidation, FIN-06).
        allOf: [
          REPORT_GROUP_PERMISSIONS[group],
          ...("permission" in report && report.permission ? [report.permission] : []),
        ],
      })),
      ...(GROUP_EXTRAS[group] ?? []),
    ],
  })),
  {
    title: "Cash",
    reports: [
      {
        href: "/accounting/cash-flow",
        title: "Cash-flow statement",
        description:
          "Cash in and out by operating, investing and financing activities, from the journal.",
        icon: Landmark,
        allOf: ["report.accounting"],
      },
      {
        href: "/accounting/cash-forecast",
        title: "Cash forecast",
        description:
          "Cash expected over the coming days from credit, cheques, bills, loans, expenses and payroll due.",
        icon: Landmark,
        allOf: ["report.accounting"],
      },
    ],
  },
  {
    title: "Alerts and suggestions",
    reports: [
      {
        href: "/purchasing/reorder",
        title: "Reorder suggestions",
        description: "What to order now, by supplier, from sales, stock, minimums and lead times.",
        icon: Truck,
        allOf: ["po.view"],
      },
      {
        href: "/products/markdowns",
        title: "Near-expiry markdowns",
        description: "Batches that expire soon with a suggested lower price.",
        icon: Boxes,
        allOf: ["product.view"],
      },
      {
        href: "/shifts/signals",
        title: "Counter signals",
        description: "Voids, removed lines, no-sale drawer openings and discounts per cashier.",
        icon: Timer,
        allOf: ["report.cashier"],
      },
      {
        href: "/shifts/rounding",
        title: "Rounding and change kept",
        description: "Cash rounding on bills and returns, and change kept in wallets or as points.",
        icon: Coins,
        allOf: ["report.cashier"],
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
        href: "/vat/return",
        title: "VAT return (Mushak 9.1)",
        description: "The month's return with its adjustments, for eVAT (JSON) or Excel.",
        icon: Calculator,
        allOf: ["vat.view"],
      },
      {
        href: "/vat/register-6-2-1",
        title: "Purchase–sales register (6.2.1)",
        description: "Each product's purchases and sales with party, VAT and stock balance.",
        icon: Calculator,
        allOf: ["vat.view"],
      },
      {
        href: "/vat/mushak-6-10",
        title: "Invoices above the limit (6.10)",
        description: "The month's purchase and sales invoices above the statutory value.",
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
];

/** The areas and reports a user may open whose title or description has the search words. */
export function visibleAreas(
  areas: typeof REPORT_AREAS,
  can: (permission: Permission) => boolean,
  search: string,
) {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  return areas
    .map((area) => ({
      ...area,
      reports: area.reports.filter(
        (report) =>
          report.allOf.every((permission) => can(permission)) &&
          words.every((word) =>
            `${area.title} ${report.title} ${report.description}`.toLowerCase().includes(word),
          ),
      ),
    }))
    .filter((area) => area.reports.length > 0);
}

/** The report centre (4.13): every report the user may open, grouped by area. */
export function ReportsHome() {
  const { can } = useSession();
  const [search, setSearch] = useState("");
  const allowed = visibleAreas(REPORT_AREAS, can, "");
  const areas = visibleAreas(REPORT_AREAS, can, search);
  return (
    <>
      <PageHeader
        title="Reports"
        description="Figures for a period and branch, to read on screen, print, or download as Excel or PDF."
      />
      {allowed.length === 0 ? (
        <EmptyState
          icon={BarChart3}
          title="No reports for you yet"
          description="Your role does not include any report. Ask the owner for the report permissions you need."
        />
      ) : (
        <div className="flex flex-col gap-6">
          <div className="relative w-full sm:w-96">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              aria-label="Find a report"
              placeholder="Find a report"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="pl-9"
            />
          </div>
          {areas.length === 0 ? (
            <EmptyState
              icon={Search}
              title="No report matches"
              description="Try other words, such as sales, stock or profit."
            />
          ) : (
            areas.map((area) => (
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
                          <span className="text-sm text-muted-foreground">
                            {report.description}
                          </span>
                        </span>
                        <ChevronRight
                          className="size-4 shrink-0 text-muted-foreground"
                          aria-hidden
                        />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </div>
      )}
    </>
  );
}
