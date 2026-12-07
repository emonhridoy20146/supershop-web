"use client";

import {
  CHURN_RISK_LABELS,
  CHURN_RISKS,
  COMPARE_WITH,
  ELASTICITY_HINT_LABELS,
  formatTakaPlain,
  formatQty,
  LOSS_INDICATOR_BASES,
  LOSS_INDICATOR_LABELS,
  LOSS_INDICATORS,
  LOSS_SUBJECTS,
  milliQty,
  paisa,
  businessDateOf,
  type CategoryContributionRowDto,
  type ChurnRowDto,
  type CohortRowDto,
  type LikeForLikeDto,
  type LikeForLikeRowDto,
  type LossPreventionDto,
  type LossPreventionRowDto,
  type LossSubject,
  type Permission,
  type PriceElasticityRowDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  BadgePercent,
  BarChart3,
  Grid3x3,
  Megaphone,
  PieChart,
  ShieldAlert,
  Tags,
  UserMinus,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { parseAsString, useQueryStates } from "nuqs";
import { useState, type ReactNode } from "react";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { ReportLayout, type ReportColumn } from "@/components/report/report-layout";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useSession } from "@/features/auth/session";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDate, formatPercent } from "@/lib/format";
import { ALL_BRANCHES } from "./api";
import {
  changeText,
  changeTone,
  COHORT_MONTH_CHOICES,
  cohortOffsets,
  COMPARE_LABELS,
  compareOf,
  ELASTICITY_DAY_CHOICES,
  elasticityText,
  lossSubjectOf,
  monthLabel,
  parsePeriod,
  periodQuery,
  ratioHigh,
  ratioText,
  retentionLevel,
  RISK_BADGES,
  scoreBand,
  type InsightPeriod,
  type RetentionLevel,
} from "./insights-model";
import { PeriodFields } from "./period-fields";

export const INSIGHTS = "/analytics/insights";

const money = (value: number) => <Money value={paisa(value)} />;
const plain = (value: number) => formatTakaPlain(paisa(value));
const qty = (value: number) => formatQty(milliQty(value));
const count = (value: number) => value.toLocaleString("en-US");
const percentOrDash = (bp: number | null) => (bp === null ? "—" : formatPercent(bp));
const byNumber = (a: number | null, b: number | null) => (a ?? -Infinity) - (b ?? -Infinity);

interface InsightPage {
  readonly href: string;
  readonly label: string;
  readonly icon: LucideIcon;
  readonly description: string;
  readonly permissions: readonly Permission[];
}

const PAGES: readonly InsightPage[] = [
  {
    href: `${INSIGHTS}/loss-prevention`,
    label: "Loss prevention",
    icon: ShieldAlert,
    description:
      "Voids, cancelled bills, drawer openings, overrides, returns and cash short per cashier, till or branch, against everyone else.",
    permissions: ["loss_prevention.view"],
  },
  {
    href: `${INSIGHTS}/like-for-like`,
    label: "Like-for-like",
    icon: BarChart3,
    description:
      "Each branch's sales against the same days a year earlier or just before; only branches open on every day count in the total.",
    permissions: ["analytics.view"],
  },
  {
    href: `${INSIGHTS}/categories`,
    label: "Category contribution",
    icon: PieChart,
    description: "Each department's or category's share of sales and of margin.",
    permissions: ["analytics.view"],
  },
  {
    href: `${INSIGHTS}/price-elasticity`,
    label: "Price changes",
    icon: Tags,
    description:
      "What happened to sales after each price change: how price-sensitive a product is.",
    permissions: ["analytics.view"],
  },
  {
    href: `${INSIGHTS}/cohorts`,
    label: "Customer cohorts",
    icon: Grid3x3,
    description:
      "Customers grouped by the month of their first purchase: how many come back each month after, and what they spend.",
    permissions: ["analytics.view"],
  },
  {
    href: `${INSIGHTS}/churn`,
    label: "Customers at risk",
    icon: UserMinus,
    description: "Regular customers who have not come back when they usually would.",
    permissions: ["analytics.view", "customer.view"],
  },
  {
    href: `${INSIGHTS}/promotions`,
    label: "Promotion results",
    icon: BadgePercent,
    description:
      "What each promotion cost, what it sold, the lift over its products' usual sales and the extra margin it earned.",
    permissions: ["analytics.view"],
  },
  {
    href: `${INSIGHTS}/campaigns`,
    label: "Campaign results",
    icon: Megaphone,
    description:
      "How many who got each message bought within the window, what they spent, and the return on its cost.",
    permissions: ["analytics.view"],
  },
];

function usePages(): readonly InsightPage[] {
  const { can } = useSession();
  return PAGES.filter((page) => page.permissions.every((permission) => can(permission)));
}

/** The insights' own tabs, under the analytics tabs. */
export function InsightsNav() {
  const pages = usePages();
  const tabs: SectionTab[] = pages.map((page) => ({
    href: page.href,
    label: page.label,
    icon: page.icon,
  }));
  return <SectionTabs label="Insights" tabs={tabs} />;
}

/** BIZ-06, 07, 09: the insight reports, as far as the person may open them. */
export function InsightsIndex() {
  const pages = usePages();
  return (
    <>
      <PageHeader
        title="Insights"
        description="Ready-made analyses of sales, staff and customers, worked out from the posted bills."
      />
      {pages.length === 0 ? (
        <EmptyState
          icon={BarChart3}
          title="No insights for you"
          description="Ask an administrator for the analytics or loss-prevention permission."
        />
      ) : (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {pages.map((page) => (
            <li key={page.href}>
              <Link
                href={page.href}
                className="flex h-full flex-col gap-2 rounded-lg border bg-card p-5 transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <span className="flex items-center gap-2 font-medium">
                  <page.icon className="size-4 text-primary" aria-hidden />
                  {page.label}
                </span>
                <span className="text-sm text-muted-foreground">{page.description}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

// Shared filters ----------------------------------------------------------------------------------

export function usePeriodState(extra: Record<string, string>) {
  const [raw, setRaw] = useQueryStates(
    {
      from: parseAsString,
      to: parseAsString,
      branch: parseAsString,
      ...Object.fromEntries(
        Object.entries(extra).map(([key, fallback]) => [key, parseAsString.withDefault(fallback)]),
      ),
    },
    { history: "replace" },
  );
  const values = raw as Record<string, string | null>;
  const period = parsePeriod(
    { from: values.from, to: values.to, branch: values.branch },
    businessDateOf(new Date()),
  );
  const set = (patch: Record<string, string | null>) => void setRaw(patch as never);
  return { period, values, set };
}

function useBranchFilter({
  value,
  onChange,
}: {
  value: string;
  onChange: (branchId: string) => void;
}): {
  key: string;
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
} {
  const { me } = useSession();
  return {
    key: "branch",
    label: "Branch",
    value: value || "any",
    options: [
      { value: "any", label: "Every branch" },
      ...me.branches.map((branch) => ({ value: branch.id, label: branch.name })),
    ],
    onChange: (next) => onChange(next === "any" ? "" : next),
  };
}

export function useScopeText(branchId: string): string {
  const { me } = useSession();
  return branchId
    ? (me.branches.find((branch) => branch.id === branchId)?.name ?? "One branch")
    : "Every branch";
}

export function periodText(from: string, to: string): string {
  return from === to ? formatDate(from) : `${formatDate(from)} – ${formatDate(to)}`;
}

export function PeriodFilters({
  period,
  set,
  selects = [],
  branch = true,
}: {
  period: InsightPeriod;
  set: (patch: Record<string, string | null>) => void;
  selects?: readonly {
    key: string;
    label: string;
    value: string;
    options: readonly { value: string; label: string }[];
    onChange: (value: string) => void;
  }[];
  branch?: boolean;
}) {
  const branchFilter = useBranchFilter({
    value: period.branchId,
    onChange: (next) => set({ branch: next || null }),
  });
  return (
    <div className="flex flex-col gap-3">
      <PeriodFields
        from={period.from}
        to={period.to}
        stock={false}
        onChange={(range) => set({ from: range.from, to: range.to })}
      />
      <FilterBar filters={[...(branch ? [branchFilter] : []), ...selects]} />
    </div>
  );
}

export function insightQuery<T>(name: string, path: string, query: Record<string, string>) {
  return {
    queryKey: ["analytics", "insights", name, query] as const,
    queryFn: () => api.get<T>(path, { ...ALL_BRANCHES, query }),
  };
}

export function Tone({ tone, children }: { tone: string; children: ReactNode }) {
  return (
    <span
      className={cn(
        tone === "success" && "text-success-strong",
        tone === "destructive" && "text-destructive-strong",
      )}
    >
      {children}
    </span>
  );
}

// Loss prevention (BIZ-06) -----------------------------------------------------------------------

const SUBJECT_LABELS: Readonly<Record<LossSubject, { one: string; header: string }>> = {
  cashier: { one: "Cashier", header: "Cashier" },
  terminal: { one: "Till", header: "Till" },
  branch: { one: "Branch", header: "Branch" },
};

function indicatorValue(indicator: (typeof LOSS_INDICATORS)[number], value: number): ReactNode {
  return LOSS_INDICATOR_BASES[indicator] === "sales" ? money(value) : count(value);
}

function LossDetail({ row, onClose }: { row: LossPreventionRowDto | null; onClose: () => void }) {
  return (
    <Dialog open={row !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="max-w-2xl">
        {row ? (
          <>
            <DialogHeader>
              <DialogTitle>{row.subject.name}</DialogTitle>
              <DialogDescription>
                {count(row.bills)} bills · score {row.score} ({scoreBand(row.score).label})
                {row.lowVolume ? " · fewer than 20 bills, so single events swing the rates" : ""}
              </DialogDescription>
            </DialogHeader>
            <div className="max-h-[60vh] overflow-auto">
              <table className="w-full text-sm">
                <caption className="sr-only">Indicators for {row.subject.name}</caption>
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th scope="col" className="py-1.5 pr-2 font-medium">
                      Indicator
                    </th>
                    <th scope="col" className="py-1.5 pr-2 text-right font-medium">
                      Count or amount
                    </th>
                    <th scope="col" className="py-1.5 pr-2 text-right font-medium">
                      Rate
                    </th>
                    <th scope="col" className="py-1.5 text-right font-medium">
                      Against everyone
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {LOSS_INDICATORS.map((indicator) => (
                    <tr key={indicator} className="border-b last:border-0">
                      <th scope="row" className="py-1.5 pr-2 text-left font-normal">
                        {LOSS_INDICATOR_LABELS[indicator]}
                      </th>
                      <td className="py-1.5 pr-2 text-right tabular-nums">
                        {indicatorValue(indicator, row.values[indicator])}
                      </td>
                      <td className="py-1.5 pr-2 text-right tabular-nums">
                        {percentOrDash(row.ratesBp[indicator])}
                      </td>
                      <td
                        className={cn(
                          "py-1.5 text-right tabular-nums",
                          ratioHigh(row.ratiosBp[indicator]) &&
                            "font-medium text-destructive-strong",
                        )}
                      >
                        {ratioText(row.ratiosBp[indicator]) ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

export function LossPrevention() {
  const { period, values, set } = usePeriodState({ by: "cashier" });
  const by = lossSubjectOf(values.by ?? null);
  const [open, setOpen] = useState<LossPreventionRowDto | null>(null);
  const query = { ...periodQuery(period), by };
  const report = useQuery(
    insightQuery<LossPreventionDto>("loss", "/analytics/loss-prevention", query),
  );
  const scope = useScopeText(period.branchId);
  const rows = report.data?.rows;
  const flagged = (rows ?? []).filter((row) => scoreBand(row.score).tone !== "neutral").length;
  const columns: ReportColumn<LossPreventionRowDto>[] = [
    {
      id: "subject",
      header: SUBJECT_LABELS[by].header,
      cell: (row) => (
        <Button
          variant="link"
          className="h-auto p-0 text-left font-medium"
          onClick={() => setOpen(row)}
        >
          {row.subject.name}
        </Button>
      ),
      csv: (row) => row.subject.name,
      compare: (a, b) => a.subject.name.localeCompare(b.subject.name),
    },
    {
      id: "bills",
      header: "Bills",
      align: "right",
      cell: (row) => (
        <span className="flex items-center justify-end gap-2">
          {row.lowVolume ? <Badge tone="info">Few bills</Badge> : null}
          {count(row.bills)}
        </span>
      ),
      csv: (row) => row.bills,
      compare: (a, b) => a.bills - b.bills,
    },
    {
      id: "sales",
      header: "Sales",
      align: "right",
      cell: (row) => money(row.salesPaisa),
      csv: (row) => plain(row.salesPaisa),
      compare: (a, b) => a.salesPaisa - b.salesPaisa,
    },
    {
      id: "score",
      header: "Score",
      align: "right",
      cell: (row) => {
        const band = scoreBand(row.score);
        return (
          <span className="flex items-center justify-end gap-2">
            <Badge tone={band.tone}>{band.label}</Badge>
            <span className="tabular-nums">{row.score}</span>
          </span>
        );
      },
      csv: (row) => row.score,
      compare: (a, b) => a.score - b.score,
    },
    {
      id: "flags",
      header: "What stands out",
      cell: (row) =>
        row.flags.length === 0 ? (
          <span className="text-muted-foreground">Nothing</span>
        ) : (
          <ul className="flex flex-col gap-0.5 text-xs">
            {row.flags.map((flag) => (
              <li key={flag.indicator}>{flag.message}</li>
            ))}
          </ul>
        ),
      csv: (row) => row.flags.map((flag) => flag.message).join("; "),
    },
  ];
  return (
    <>
      <ReportLayout<LossPreventionRowDto>
        title="Loss prevention"
        description="Each rate against everyone in view: 20 is a typical score, higher needs a look. Open a name for every indicator. A high score is a reason to look, not proof of wrongdoing."
        breadcrumbs={[
          { label: "Analytics", href: "/analytics" },
          { label: "Insights", href: INSIGHTS },
          { label: "Loss prevention" },
        ]}
        filters={
          <PeriodFilters
            period={period}
            set={set}
            selects={[
              {
                key: "by",
                label: "Per",
                value: by,
                options: LOSS_SUBJECTS.map((subject) => ({
                  value: subject,
                  label: `Per ${SUBJECT_LABELS[subject].one.toLowerCase()}`,
                })),
                onChange: (next) => set({ by: next }),
              },
            ]}
          />
        }
        figures={
          rows
            ? [
                { label: `${SUBJECT_LABELS[by].one}s`, value: count(rows.length) },
                {
                  label: "Above usual or worse",
                  value: count(flagged),
                  tone: flagged > 0 ? "negative" : "default",
                },
                {
                  label: "Voids, everyone",
                  value: percentOrDash(report.data?.overallRatesBp.voids ?? null),
                  hint: "Of bills",
                },
                {
                  label: "Returns, everyone",
                  value: percentOrDash(report.data?.overallRatesBp.returns ?? null),
                  hint: "Of sales",
                },
              ]
            : []
        }
        columns={columns}
        rows={rows ? [...rows].sort((a, b) => b.score - a.score) : undefined}
        rowKey={(row) => row.subject.id}
        loading={report.isPending}
        error={report.error}
        onRetry={() => void report.refetch()}
        empty={{
          title: "No bills in this period",
          description: "Choose other days or another branch.",
        }}
        exportName="loss-prevention"
        period={periodText(period.from, period.to)}
        scope={scope}
      />
      <LossDetail row={open} onClose={() => setOpen(null)} />
    </>
  );
}

const FIGURE_TONES: Readonly<Record<string, "positive" | "negative" | "default">> = {
  success: "positive",
  destructive: "negative",
};

// Like-for-like (BIZ-07) -------------------------------------------------------------------------

export function LikeForLike() {
  const { period, values, set } = usePeriodState({ compare: "previous_year" });
  const compare = compareOf(values.compare ?? null);
  const query = { from: period.from, to: period.to, compare };
  const report = useQuery(insightQuery<LikeForLikeDto>("lfl", "/analytics/like-for-like", query));
  const data = report.data;
  const columns: ReportColumn<LikeForLikeRowDto>[] = [
    {
      id: "branch",
      header: "Branch",
      cell: (row) => <span className="font-medium">{row.branch.name}</span>,
      csv: (row) => row.branch.name,
      compare: (a, b) => a.branch.name.localeCompare(b.branch.name),
    },
    {
      id: "sales",
      header: "Sales",
      align: "right",
      cell: (row) => money(row.salesPaisa),
      csv: (row) => plain(row.salesPaisa),
      compare: (a, b) => a.salesPaisa - b.salesPaisa,
      total: data
        ? { display: money(data.comparable.salesPaisa), csv: plain(data.comparable.salesPaisa) }
        : undefined,
    },
    {
      id: "prior",
      header: "Before",
      align: "right",
      cell: (row) => money(row.priorSalesPaisa),
      csv: (row) => plain(row.priorSalesPaisa),
      compare: (a, b) => a.priorSalesPaisa - b.priorSalesPaisa,
      total: data
        ? {
            display: money(data.comparable.priorSalesPaisa),
            csv: plain(data.comparable.priorSalesPaisa),
          }
        : undefined,
    },
    {
      id: "change",
      header: "Change",
      align: "right",
      cell: (row) => <Tone tone={changeTone(row.changeBp)}>{changeText(row.changeBp)}</Tone>,
      csv: (row) => changeText(row.changeBp),
      compare: (a, b) => byNumber(a.changeBp, b.changeBp),
      total: data
        ? {
            display: (
              <Tone tone={changeTone(data.comparable.changeBp)}>
                {changeText(data.comparable.changeBp)}
              </Tone>
            ),
            csv: changeText(data.comparable.changeBp),
          }
        : undefined,
    },
    {
      id: "bills",
      header: "Bills",
      align: "right",
      cell: (row) => `${count(row.bills)} (before ${count(row.priorBills)})`,
      csv: (row) => row.bills,
      compare: (a, b) => a.bills - b.bills,
    },
    {
      id: "comparable",
      header: "Counted",
      cell: (row) =>
        row.comparable ? (
          <Badge tone="success">Like-for-like</Badge>
        ) : (
          <Badge tone="neutral">Not open every day</Badge>
        ),
      csv: (row) => (row.comparable ? "yes" : "no"),
    },
  ];
  return (
    <ReportLayout<LikeForLikeRowDto>
      title="Like-for-like sales"
      description="Net sales (after returns) per branch against an earlier period. The total counts only branches that traded on every day of both, so new and closed branches do not distort it."
      breadcrumbs={[
        { label: "Analytics", href: "/analytics" },
        { label: "Insights", href: INSIGHTS },
        { label: "Like-for-like" },
      ]}
      filters={
        <PeriodFilters
          period={period}
          set={set}
          branch={false}
          selects={[
            {
              key: "compare",
              label: "Against",
              value: compare,
              options: COMPARE_WITH.map((value) => ({ value, label: COMPARE_LABELS[value] })),
              onChange: (next) => set({ compare: next }),
            },
          ]}
        />
      }
      figures={
        data
          ? [
              { label: "Like-for-like sales", value: money(data.comparable.salesPaisa) },
              {
                label: "Before",
                value: money(data.comparable.priorSalesPaisa),
                hint: periodText(data.priorFrom, data.priorTo),
              },
              {
                label: "Change",
                value: changeText(data.comparable.changeBp),
                tone: FIGURE_TONES[changeTone(data.comparable.changeBp)] ?? "default",
              },
              {
                label: "Branches counted",
                value: `${count(data.rows.filter((row) => row.comparable).length)} of ${count(data.rows.length)}`,
              },
            ]
          : []
      }
      columns={columns}
      rows={data?.rows}
      rowKey={(row) => row.branch.id}
      loading={report.isPending}
      error={report.error}
      onRetry={() => void report.refetch()}
      empty={{ title: "No sales in these days", description: "Choose other days." }}
      exportName="like-for-like"
      period={periodText(period.from, period.to)}
      scope="Every branch"
    />
  );
}

// Category contribution ---------------------------------------------------------------------------

const PERCENT_BP = 100;
const FULL_WIDTH = 100;

function ShareBar({ bp }: { bp: number | null }) {
  return (
    <span className="flex items-center justify-end gap-2">
      <span className="hidden h-2 w-20 rounded-sm bg-muted sm:block" aria-hidden>
        <span
          className="block h-full rounded-sm bg-chart-1"
          // A dynamic chart size: the one place an inline style is allowed (05 §1).
          style={{ width: `${Math.min(FULL_WIDTH, (bp ?? 0) / PERCENT_BP)}%` }}
        />
      </span>
      <span className="tabular-nums">{percentOrDash(bp)}</span>
    </span>
  );
}

export function CategoryContribution() {
  const { can } = useSession();
  const { period, values, set } = usePeriodState({ level: "department" });
  const level = values.level === "category" ? "category" : "department";
  const query = { ...periodQuery(period), level };
  const report = useQuery(
    insightQuery<CategoryContributionRowDto[]>(
      "categories",
      "/analytics/category-contribution",
      query,
    ),
  );
  const scope = useScopeText(period.branchId);
  const seesCost = can("report.profit");
  const rows = report.data;
  const columns: ReportColumn<CategoryContributionRowDto>[] = [
    {
      id: "category",
      header: level === "department" ? "Department" : "Category",
      cell: (row) => <span className="font-medium">{row.category.name}</span>,
      csv: (row) => row.category.name,
      compare: (a, b) => a.category.name.localeCompare(b.category.name),
    },
    {
      id: "sales",
      header: "Sales",
      align: "right",
      cell: (row) => money(row.salesPaisa),
      csv: (row) => plain(row.salesPaisa),
      compare: (a, b) => a.salesPaisa - b.salesPaisa,
    },
    {
      id: "share",
      header: "Share of sales",
      align: "right",
      cell: (row) => <ShareBar bp={row.shareBp} />,
      csv: (row) => percentOrDash(row.shareBp),
      compare: (a, b) => byNumber(a.shareBp, b.shareBp),
    },
    {
      id: "qty",
      header: "Sold",
      align: "right",
      cell: (row) => qty(row.qtyMilli),
      csv: (row) => qty(row.qtyMilli),
      compare: (a, b) => a.qtyMilli - b.qtyMilli,
    },
    ...(seesCost
      ? ([
          {
            id: "margin",
            header: "Margin",
            align: "right",
            cell: (row) => (row.marginPaisa === null ? "—" : money(row.marginPaisa)),
            csv: (row) => (row.marginPaisa === null ? "" : plain(row.marginPaisa)),
            compare: (a, b) => byNumber(a.marginPaisa, b.marginPaisa),
          },
          {
            id: "marginShare",
            header: "Share of margin",
            align: "right",
            cell: (row) => <ShareBar bp={row.marginShareBp} />,
            csv: (row) => percentOrDash(row.marginShareBp),
            compare: (a, b) => byNumber(a.marginShareBp, b.marginShareBp),
          },
          {
            id: "marginBp",
            header: "Margin %",
            align: "right",
            cell: (row) => percentOrDash(row.marginBp),
            csv: (row) => percentOrDash(row.marginBp),
            compare: (a, b) => byNumber(a.marginBp, b.marginBp),
          },
        ] satisfies ReportColumn<CategoryContributionRowDto>[])
      : []),
  ];
  return (
    <ReportLayout<CategoryContributionRowDto>
      title="Category contribution"
      description="Net sales (after returns) by department or category, with each one's share of sales and, if you may see cost, of margin."
      breadcrumbs={[
        { label: "Analytics", href: "/analytics" },
        { label: "Insights", href: INSIGHTS },
        { label: "Category contribution" },
      ]}
      filters={
        <PeriodFilters
          period={period}
          set={set}
          selects={[
            {
              key: "level",
              label: "By",
              value: level,
              options: [
                { value: "department", label: "By department" },
                { value: "category", label: "By category" },
              ],
              onChange: (next) => set({ level: next }),
            },
          ]}
        />
      }
      figures={
        rows
          ? [
              {
                label: level === "department" ? "Departments" : "Categories",
                value: count(rows.length),
              },
            ]
          : []
      }
      columns={columns}
      rows={rows}
      rowKey={(row) => row.category.id}
      loading={report.isPending}
      error={report.error}
      onRetry={() => void report.refetch()}
      empty={{
        title: "No sales in these days",
        description: "Choose other days or another branch.",
      }}
      exportName="category-contribution"
      period={periodText(period.from, period.to)}
      scope={scope}
    />
  );
}

// Price elasticity ---------------------------------------------------------------------------------

export function PriceElasticity() {
  const { period, values, set } = usePeriodState({ days: "90" });
  const days = ELASTICITY_DAY_CHOICES.find((choice) => choice === values.days) ?? "90";
  const query = { days, ...(period.branchId ? { branchId: period.branchId } : {}) };
  const report = useQuery(
    insightQuery<PriceElasticityRowDto[]>("elasticity", "/analytics/price-elasticity", query),
  );
  const scope = useScopeText(period.branchId);
  const branchFilter = useBranchFilter({
    value: period.branchId,
    onChange: (next) => set({ branch: next || null }),
  });
  const columns: ReportColumn<PriceElasticityRowDto>[] = [
    {
      id: "product",
      header: "Product",
      cell: (row) => (
        <span className="flex flex-col">
          <Link
            href={`/inventory/stock/${row.variant.id}`}
            className="font-medium underline-offset-2 hover:underline"
          >
            {row.variant.name}
          </Link>
          <span className="font-mono text-xs text-muted-foreground">{row.variant.sku}</span>
        </span>
      ),
      csv: (row) => row.variant.name,
      compare: (a, b) => a.variant.name.localeCompare(b.variant.name),
    },
    {
      id: "changedOn",
      header: "Changed",
      cell: (row) => formatDate(row.changedOn),
      csv: (row) => row.changedOn,
      compare: (a, b) => a.changedOn.localeCompare(b.changedOn),
    },
    {
      id: "price",
      header: "Price",
      align: "right",
      cell: (row) => (
        <span className="whitespace-nowrap">
          {money(row.oldPricePaisa)} → {money(row.newPricePaisa)}
        </span>
      ),
      csv: (row) => `${plain(row.oldPricePaisa)} → ${plain(row.newPricePaisa)}`,
    },
    {
      id: "daily",
      header: "Sold a day",
      align: "right",
      cell: (row) => `${qty(row.dailyBeforeMilli)} → ${qty(row.dailyAfterMilli)}`,
      csv: (row) => `${qty(row.dailyBeforeMilli)} → ${qty(row.dailyAfterMilli)}`,
    },
    {
      id: "days",
      header: "Days compared",
      align: "right",
      cell: (row) => count(row.days),
      csv: (row) => row.days,
      compare: (a, b) => a.days - b.days,
    },
    {
      id: "elasticity",
      header: "Elasticity",
      align: "right",
      cell: (row) => <span className="tabular-nums">{elasticityText(row.elasticityCenti)}</span>,
      csv: (row) => elasticityText(row.elasticityCenti),
      compare: (a, b) => byNumber(a.elasticityCenti, b.elasticityCenti),
    },
    {
      id: "hint",
      header: "Reading",
      cell: (row) => (
        <span className="text-sm text-muted-foreground">{ELASTICITY_HINT_LABELS[row.hint]}</span>
      ),
      csv: (row) => ELASTICITY_HINT_LABELS[row.hint],
    },
  ];
  return (
    <ReportLayout<PriceElasticityRowDto>
      title="Price changes and sales"
      description="Each price change, with the average sold a day in equal windows before and after it (up to 28 days each). Elasticity is the change in quantity for each 1 % change in price: −1.50 means sales fell 1.5 % for every 1 % rise."
      breadcrumbs={[
        { label: "Analytics", href: "/analytics" },
        { label: "Insights", href: INSIGHTS },
        { label: "Price changes" },
      ]}
      filters={
        <FilterBar
          filters={[
            branchFilter,
            {
              key: "days",
              label: "Changes in",
              value: days,
              options: ELASTICITY_DAY_CHOICES.map((choice) => ({
                value: choice,
                label: `The last ${choice} days`,
              })),
              onChange: (next) => set({ days: next }),
            },
          ]}
        />
      }
      figures={report.data ? [{ label: "Price changes", value: count(report.data.length) }] : []}
      columns={columns}
      rows={report.data}
      rowKey={(row) => `${row.variant.id}:${row.changedOn}`}
      loading={report.isPending}
      error={report.error}
      onRetry={() => void report.refetch()}
      empty={{
        title: "No price changes in these days",
        description: "Choose a longer window or another branch.",
      }}
      exportName="price-changes"
      period={`The last ${days} days`}
      scope={scope}
    />
  );
}

// Cohorts (BIZ-09) -------------------------------------------------------------------------------

const LEVEL_CLASSES: Readonly<Record<RetentionLevel, string>> = {
  none: "text-muted-foreground",
  any: "bg-chart-1/10",
  tenth: "bg-chart-1/25",
  quarter: "bg-chart-1/40",
  half: "bg-chart-1/60 font-medium",
};

export function Cohorts() {
  const { period, values, set } = usePeriodState({ months: "12" });
  const months = COHORT_MONTH_CHOICES.find((choice) => choice === values.months) ?? "12";
  const query = { months, ...(period.branchId ? { branchId: period.branchId } : {}) };
  const report = useQuery(insightQuery<CohortRowDto[]>("cohorts", "/analytics/cohorts", query));
  const branchFilter = useBranchFilter({
    value: period.branchId,
    onChange: (next) => set({ branch: next || null }),
  });
  const rows = report.data;
  const offsets = cohortOffsets(rows ?? []);
  return (
    <>
      <PageHeader
        title="Customer cohorts"
        description="Customers grouped by the month of their first purchase. Each cell is the share of them who bought again that many months later; the shading darkens as more came back."
        breadcrumbs={[
          { label: "Analytics", href: "/analytics" },
          { label: "Insights", href: INSIGHTS },
          { label: "Customer cohorts" },
        ]}
      />
      <div className="mb-4">
        <FilterBar
          filters={[
            branchFilter,
            {
              key: "months",
              label: "Cohorts",
              value: months,
              options: COHORT_MONTH_CHOICES.map((choice) => ({
                value: choice,
                label: `The last ${choice} months`,
              })),
              onChange: (next) => set({ months: next }),
            },
          ]}
        />
      </div>
      <CohortBody report={report} offsets={offsets} />
    </>
  );
}

function CohortBody({
  report,
  offsets,
}: {
  report: {
    isPending: boolean;
    isError: boolean;
    error: unknown;
    data?: CohortRowDto[];
    refetch: () => unknown;
  };
  offsets: readonly number[];
}) {
  if (report.isPending) return <PageSkeleton rows={8} />;
  if (report.isError)
    return <ErrorState error={report.error} onRetry={() => void report.refetch()} />;
  const rows = report.data ?? [];
  if (rows.length === 0)
    return (
      <EmptyState
        icon={Grid3x3}
        title="No customers yet"
        description="Cohorts start when customers named on bills make their first purchase."
      />
    );
  return (
    <Card>
      <CardContent className="overflow-x-auto pt-6">
        <table className="w-auto border-separate border-spacing-0.5 text-sm">
          <caption className="sr-only">Share of each cohort buying again, by month</caption>
          <thead>
            <tr className="text-muted-foreground">
              <th scope="col" className="sticky left-0 bg-card px-2 py-1 text-left font-medium">
                First bought
              </th>
              <th scope="col" className="px-2 py-1 text-right font-medium">
                Customers
              </th>
              <th scope="col" className="px-2 py-1 text-right font-medium">
                Spend each
              </th>
              {offsets.map((offset) => (
                <th key={offset} scope="col" className="px-2 py-1 text-right font-medium">
                  {offset === 0 ? "Month 0" : `+${offset}`}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.cohort}>
                <th
                  scope="row"
                  className="sticky left-0 bg-card px-2 py-1 text-left font-medium whitespace-nowrap"
                >
                  {monthLabel(row.cohort)}
                </th>
                <td className="px-2 py-1 text-right tabular-nums">{count(row.customers)}</td>
                <td className="px-2 py-1 text-right whitespace-nowrap">
                  {money(row.lifetimeValuePaisa)}
                </td>
                {offsets.map((offset) => {
                  const month = row.months.find((entry) => entry.offset === offset);
                  return (
                    <td
                      key={offset}
                      className={cn(
                        "rounded-sm px-2 py-1 text-right tabular-nums",
                        month ? LEVEL_CLASSES[retentionLevel(month.retentionBp)] : "",
                      )}
                      title={month ? `${count(month.active)} customers` : undefined}
                    >
                      {month ? formatPercent(month.retentionBp) : ""}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}

// Churn -------------------------------------------------------------------------------------------

function RiskBadge({ risk }: { risk: ChurnRowDto["risk"] }) {
  const badge = RISK_BADGES[risk];
  return <Badge tone={badge.tone}>{badge.label}</Badge>;
}

const churnColumns: ColumnDef<ChurnRowDto>[] = [
  {
    id: "customer",
    header: "Customer",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <Link
          href={`/customers/${row.original.customer.id}`}
          className="font-medium underline-offset-2 hover:underline"
        >
          {row.original.customer.name}
        </Link>
        <span className="text-xs text-muted-foreground">{row.original.customer.phone ?? ""}</span>
      </span>
    ),
    meta: { label: "Customer", csv: (row) => row.customer.name },
  },
  {
    id: "risk",
    header: "Risk",
    cell: ({ row }) => <RiskBadge risk={row.original.risk} />,
    meta: { label: "Risk", sortField: "risk", csv: (row) => RISK_BADGES[row.risk].label },
  },
  {
    id: "lastPurchase",
    header: "Last bought",
    cell: ({ row }) =>
      `${formatDate(row.original.lastPurchaseOn)} (${count(row.original.daysSinceLast)} days)`,
    meta: { label: "Last bought", sortField: "lastPurchase", csv: (row) => row.lastPurchaseOn },
  },
  {
    id: "gap",
    header: "Usually every",
    cell: ({ row }) =>
      row.original.usualGapDays === null ? "—" : `${count(row.original.usualGapDays)} days`,
    meta: {
      label: "Usually every",
      lowPriority: true,
      csv: (row) => (row.usualGapDays === null ? "" : String(row.usualGapDays)),
    },
  },
  {
    id: "purchases",
    header: "Purchases",
    cell: ({ row }) => count(row.original.purchases),
    meta: {
      label: "Purchases",
      align: "right",
      lowPriority: true,
      csv: (row) => String(row.purchases),
    },
  },
  {
    id: "last12",
    header: "Last 12 months",
    cell: ({ row }) => money(row.original.last12MonthsPaisa),
    meta: {
      label: "Last 12 months",
      align: "right",
      lowPriority: true,
      csv: (row) => plain(row.last12MonthsPaisa),
    },
  },
  {
    id: "value",
    header: "Spent in all",
    cell: ({ row }) => money(row.original.lifetimeValuePaisa),
    meta: {
      label: "Spent in all",
      sortField: "value",
      align: "right",
      csv: (row) => plain(row.lifetimeValuePaisa),
    },
  },
];

export function Churn() {
  const { me } = useSession();
  const screen = useListScreen<ChurnRowDto>({
    screen: "analytics.churn",
    path: "/analytics/churn",
    queryKey: (query) => ["analytics", "insights", "churn", query],
    sort: "-value",
    filters: { risk: "", branchId: "" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Customers at risk"
        description="Customers who have bought more than once, by how overdue their next purchase is against their own usual gap. Reach the valuable ones first."
        breadcrumbs={[
          { label: "Analytics", href: "/analytics" },
          { label: "Insights", href: INSIGHTS },
          { label: "Customers at risk" },
        ]}
      />
      <DataTable
        {...screen.tableProps}
        columns={churnColumns}
        getRowId={(row) => row.customer.id}
        caption="Customers at risk"
        exportName="customers-at-risk"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search customers",
            }}
            filters={[
              {
                key: "risk",
                label: "Risk",
                value: state.filters.risk ?? "",
                options: [
                  { value: "", label: "Every risk" },
                  ...CHURN_RISKS.map((risk) => ({ value: risk, label: CHURN_RISK_LABELS[risk] })),
                ],
                onChange: (risk) => update({ risk }),
              },
              {
                key: "branchId",
                label: "Branch",
                value: state.filters.branchId ?? "",
                options: [
                  { value: "", label: "Every branch" },
                  ...me.branches.map((branch) => ({ value: branch.id, label: branch.name })),
                ],
                onChange: (branchId) => update({ branchId }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(row) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <Link
                href={`/customers/${row.customer.id}`}
                className="font-medium underline-offset-2 hover:underline"
              >
                {row.customer.name}
              </Link>
              <RiskBadge risk={row.risk} />
            </div>
            <span className="text-sm text-muted-foreground">
              Last bought {formatDate(row.lastPurchaseOn)} · spent {money(row.lifetimeValuePaisa)}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={UserMinus}
            title={screen.filtered ? "No customers match" : "No repeat customers yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Customers appear here once they have bought more than once."
            }
          />
        }
      />
    </>
  );
}

/** Insight pages share the analytics tabs plus their own. */
export function InsightsFrame({ children }: { children: ReactNode }) {
  return (
    <>
      <InsightsNav />
      {children}
    </>
  );
}
