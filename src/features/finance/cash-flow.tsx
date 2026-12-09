"use client";

import {
  CASH_FLOW_ACTIVITY_LABELS,
  formatTakaPlain,
  paisa,
  type CashFlowStatementDto,
  type CashForecastBucketDto,
  type CashForecastDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { parseAsString, useQueryStates } from "nuqs";
import { FilterBar } from "@/components/filter-bar";
import { Money } from "@/components/money";
import { ReportLayout, type ReportColumn } from "@/components/report/report-layout";
import { ALL_BRANCHES } from "@/features/analytics/api";
import {
  insightQuery,
  PeriodFilters,
  periodText,
  Tone,
  usePeriodState,
  useScopeText,
} from "@/features/analytics/insight-parts";
import { periodQuery } from "@/features/analytics/insights-model";
import { useSession } from "@/features/auth/session";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import {
  bucketTotals,
  FORECAST_BUCKET_LABELS,
  FORECAST_BUCKETS,
  FORECAST_DAY_CHOICES,
  forecastBucketOf,
  forecastDaysOf,
  sectionNet,
  sourceAmounts,
  statementRows,
  type CashFlowRow,
  type SourceAmount,
} from "./cash-flow-model";

/**
 * FIN-07 (D-180): where the cash came from and went (direct method, from the journal), and the
 * cash expected in the coming days from what is due. Every figure comes from the server.
 */

const BREADCRUMBS = [{ label: "Reports", href: "/reports" }];
const money = (value: number) => <Money value={paisa(value)} />;
const plain = (value: number) => formatTakaPlain(paisa(value));
const signTone = (value: number) => {
  if (value < 0) return "destructive";
  return value > 0 ? "success" : "neutral";
};
const figureTone = (value: number) => (value < 0 ? ("negative" as const) : ("default" as const));

// Statement --------------------------------------------------------------------------------------

const statementColumns: ReportColumn<CashFlowRow>[] = [
  {
    id: "activity",
    header: "Activity",
    cell: (row) => row.activityLabel,
    csv: (row) => row.activityLabel,
    compare: (a, b) => a.activityLabel.localeCompare(b.activityLabel),
  },
  {
    id: "account",
    header: "Account",
    cell: (row) => (
      <span className="flex flex-col">
        <span className="font-medium">{row.account.name}</span>
        <span className="font-mono text-xs text-muted-foreground">{row.account.code}</span>
      </span>
    ),
    csv: (row) => `${row.account.code} ${row.account.name}`,
    compare: (a, b) => a.account.code.localeCompare(b.account.code),
  },
  {
    id: "in",
    header: "Cash in",
    align: "right",
    cell: (row) => money(row.inflowPaisa),
    csv: (row) => plain(row.inflowPaisa),
    compare: (a, b) => a.inflowPaisa - b.inflowPaisa,
  },
  {
    id: "out",
    header: "Cash out",
    align: "right",
    cell: (row) => money(row.outflowPaisa),
    csv: (row) => plain(row.outflowPaisa),
    compare: (a, b) => a.outflowPaisa - b.outflowPaisa,
  },
  {
    id: "net",
    header: "Net",
    align: "right",
    cell: (row) => <Tone tone={signTone(row.netPaisa)}>{money(row.netPaisa)}</Tone>,
    csv: (row) => plain(row.netPaisa),
    compare: (a, b) => a.netPaisa - b.netPaisa,
  },
];

export function CashFlowStatement() {
  const { period, set } = usePeriodState({});
  const report = useQuery(
    insightQuery<CashFlowStatementDto>("cash-flow", "/cash-flow/statement", periodQuery(period)),
  );
  const scope = useScopeText(period.branchId);
  const data = report.data;
  return (
    <ReportLayout<CashFlowRow>
      title="Cash-flow statement"
      description="Where the cash came from and where it went, by operating, investing and financing activities, worked out from the journal's cash and bank accounts."
      breadcrumbs={[...BREADCRUMBS, { label: "Cash-flow statement" }]}
      filters={<PeriodFilters period={period} set={set} />}
      figures={
        data
          ? [
              { label: "Cash at the start", value: money(data.openingPaisa) },
              ...(["operating", "investing", "financing"] as const).map((activity) => {
                const net = sectionNet(data, activity);
                return {
                  label: CASH_FLOW_ACTIVITY_LABELS[activity],
                  value: money(net),
                  tone: figureTone(net),
                };
              }),
              {
                label: "Net change",
                value: money(data.netChangePaisa),
                tone: figureTone(data.netChangePaisa),
              },
              { label: "Cash at the end", value: money(data.closingPaisa) },
            ]
          : []
      }
      notice={
        data && !data.reconciled
          ? {
              title: "The statement does not tie to the cash accounts",
              body: "The opening balance plus the net change differs from the cash and bank accounts' closing balance. Check for journals posted straight between cash accounts and other accounts not set up as cash.",
            }
          : undefined
      }
      columns={statementColumns}
      rows={data ? statementRows(data) : undefined}
      rowKey={(row) => `${row.activity}:${row.account.id}`}
      loading={report.isPending}
      error={report.error}
      onRetry={() => void report.refetch()}
      empty={{
        title: "No cash moved in these days",
        description: "Choose other days or another branch.",
      }}
      exportName="cash-flow-statement"
      period={periodText(period.from, period.to)}
      scope={scope}
    />
  );
}

// Forecast ---------------------------------------------------------------------------------------

function Sources({ lines }: { lines: readonly SourceAmount[] }) {
  if (lines.length === 0) return null;
  return (
    <span className="flex flex-col items-end text-xs text-muted-foreground">
      {lines.map((line) => (
        <span key={line.source}>
          {line.label} <Money value={line.amountPaisa} />
        </span>
      ))}
    </span>
  );
}

function bucketText(bucket: CashForecastBucketDto): string {
  return bucket.from === bucket.to
    ? formatDate(bucket.from)
    : `${formatDate(bucket.from)} – ${formatDate(bucket.to)}`;
}

const forecastColumns: ReportColumn<CashForecastBucketDto>[] = [
  {
    id: "period",
    header: "Days",
    cell: (row) => <span className="font-medium">{bucketText(row)}</span>,
    csv: (row) => `${row.from} ${row.to}`,
    compare: (a, b) => a.from.localeCompare(b.from),
  },
  {
    id: "in",
    header: "Coming in",
    align: "right",
    cell: (row) => (
      <span className="flex flex-col items-end">
        {money(bucketTotals(row).inPaisa)}
        <Sources lines={sourceAmounts(row.inflows)} />
      </span>
    ),
    csv: (row) => plain(bucketTotals(row).inPaisa),
    compare: (a, b) => bucketTotals(a).inPaisa - bucketTotals(b).inPaisa,
  },
  {
    id: "out",
    header: "Going out",
    align: "right",
    cell: (row) => (
      <span className="flex flex-col items-end">
        {money(bucketTotals(row).outPaisa)}
        <Sources lines={sourceAmounts(row.outflows)} />
      </span>
    ),
    csv: (row) => plain(bucketTotals(row).outPaisa),
    compare: (a, b) => bucketTotals(a).outPaisa - bucketTotals(b).outPaisa,
  },
  {
    id: "net",
    header: "Net",
    align: "right",
    cell: (row) => <Tone tone={signTone(row.netPaisa)}>{money(row.netPaisa)}</Tone>,
    csv: (row) => plain(row.netPaisa),
    compare: (a, b) => a.netPaisa - b.netPaisa,
  },
  {
    id: "closing",
    header: "Cash after",
    align: "right",
    cell: (row) => (
      <Tone tone={row.closingPaisa < 0 ? "destructive" : "neutral"}>{money(row.closingPaisa)}</Tone>
    ),
    csv: (row) => plain(row.closingPaisa),
    compare: (a, b) => a.closingPaisa - b.closingPaisa,
  },
];

export function CashForecast() {
  const { me } = useSession();
  const [raw, setRaw] = useQueryStates(
    { days: parseAsString, bucket: parseAsString, branch: parseAsString },
    { history: "replace" },
  );
  const days = forecastDaysOf(raw.days);
  const bucket = forecastBucketOf(raw.bucket);
  const branchId = raw.branch ?? "";
  const query = { days, bucket, ...(branchId ? { branchId } : {}) };
  const report = useQuery({
    queryKey: ["finance", "cash-forecast", query] as const,
    queryFn: () => api.get<CashForecastDto>("/cash-flow/forecast", { ...ALL_BRANCHES, query }),
  });
  const scope = useScopeText(branchId);
  const data = report.data;
  return (
    <ReportLayout<CashForecastBucketDto>
      title="Cash forecast"
      description="The cash expected over the coming days: customer credit and cheques coming in; supplier bills, cheques, loan instalments, recurring expenses and payroll going out. What is already overdue counts on the first day."
      breadcrumbs={[...BREADCRUMBS, { label: "Cash forecast" }]}
      filters={
        <FilterBar
          filters={[
            {
              key: "days",
              label: "Looking ahead",
              value: days,
              options: FORECAST_DAY_CHOICES.map((choice) => ({
                value: choice,
                label: `Next ${choice} days`,
              })),
              onChange: (next) => void setRaw({ days: next }),
            },
            {
              key: "bucket",
              label: "Grouped",
              value: bucket,
              options: FORECAST_BUCKETS.map((choice) => ({
                value: choice,
                label: FORECAST_BUCKET_LABELS[choice],
              })),
              onChange: (next) => void setRaw({ bucket: next }),
            },
            {
              key: "branch",
              label: "Branch",
              value: branchId || "any",
              options: [
                { value: "any", label: "Every branch" },
                ...me.branches.map((one) => ({ value: one.id, label: one.name })),
              ],
              onChange: (next) => void setRaw({ branch: next === "any" ? null : next }),
            },
          ]}
        />
      }
      figures={
        data
          ? [
              { label: "Cash now", value: money(data.openingPaisa), hint: formatDate(data.asOf) },
              {
                label: `In ${data.days} days`,
                value: money(data.closingPaisa),
                tone: figureTone(data.closingPaisa),
              },
              {
                label: "Lowest point",
                value: money(data.lowest.balancePaisa),
                hint: formatDate(data.lowest.date),
                tone: figureTone(data.lowest.balancePaisa),
              },
              {
                label: "Already overdue",
                value: money(data.overdueReceivablesPaisa),
                hint: (
                  <>
                    to collect · <Money value={paisa(data.overduePayablesPaisa)} /> to pay
                  </>
                ),
              },
            ]
          : []
      }
      notice={
        data && data.lowest.balancePaisa < 0
          ? {
              title: "Cash runs short",
              body: `On these figures the cash falls below nothing by ${formatDate(data.lowest.date)}. Collect overdue credit, move supplier payments or arrange funds before then.`,
            }
          : undefined
      }
      columns={forecastColumns}
      rows={data?.buckets}
      rowKey={(row) => row.from}
      loading={report.isPending}
      error={report.error}
      onRetry={() => void report.refetch()}
      empty={{
        title: "Nothing is due in these days",
        description: "Look further ahead or choose another branch.",
      }}
      exportName="cash-forecast"
      period={`Next ${days} days`}
      scope={scope}
    />
  );
}
