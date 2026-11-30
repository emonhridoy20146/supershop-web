"use client";

import {
  addBusinessDays,
  addPaisa,
  businessDateOf,
  formatBDT,
  formatTakaPlain,
  paisa,
  type Paisa,
  type ShiftDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { parseAsString, useQueryStates } from "nuqs";
import { SavedViewsMenu } from "@/components/data-table/saved-views";
import { FilterBar } from "@/components/filter-bar";
import { Money } from "@/components/money";
import { ReportLayout, type ReportColumn } from "@/components/report/report-layout";
import { Alert } from "@/components/ui/alert";
import { useSession } from "@/features/auth/session";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";

/** Closed shifts in a period: what the drawer should have held, what was counted, the difference. */
export type ClosedShift = ShiftDto & {
  readonly expectedCashPaisa: number;
  readonly countedCashPaisa: number;
  readonly variancePaisa: number;
};

const MAX_ROWS = 2000;

export function isClosedWithCount(shift: ShiftDto): shift is ClosedShift {
  return (
    shift.status === "closed" &&
    shift.expectedCashPaisa !== null &&
    shift.countedCashPaisa !== null &&
    shift.variancePaisa !== null
  );
}

/** Totals of the shifts the server sent (each figure is the server's own; only summed here). */
export function varianceSummary(shifts: readonly ClosedShift[]) {
  const sum = (pick: (shift: ClosedShift) => number): Paisa =>
    addPaisa(...shifts.map((shift) => paisa(pick(shift))));
  const short = shifts.filter((shift) => shift.variancePaisa < 0);
  const over = shifts.filter((shift) => shift.variancePaisa > 0);
  const worst = short.reduce<ClosedShift | null>(
    (lowest, shift) => (!lowest || shift.variancePaisa < lowest.variancePaisa ? shift : lowest),
    null,
  );
  return {
    count: shifts.length,
    expected: sum((shift) => shift.expectedCashPaisa),
    counted: sum((shift) => shift.countedCashPaisa),
    floats: sum((shift) => shift.openingFloatPaisa),
    variance: sum((shift) => shift.variancePaisa),
    shortCount: short.length,
    overCount: over.length,
    worst,
  };
}

const byText = (a: string, b: string) => a.localeCompare(b, "en");

const columns = (summary: ReturnType<typeof varianceSummary>): ReportColumn<ClosedShift>[] => [
  {
    id: "shift",
    header: "Shift",
    cell: (shift) => <span className="font-mono whitespace-nowrap">{shift.number}</span>,
    csv: (shift) => shift.number,
    compare: (a, b) => byText(a.number, b.number),
  },
  {
    id: "date",
    header: "Business day",
    cell: (shift) => <span className="whitespace-nowrap">{formatDate(shift.businessDate)}</span>,
    csv: (shift) => shift.businessDate,
    compare: (a, b) => byText(a.businessDate, b.businessDate),
  },
  {
    id: "counter",
    header: "Counter",
    cell: (shift) => (
      <span className="whitespace-nowrap">
        {shift.branch.code} · {shift.terminal.code}
      </span>
    ),
    csv: (shift) => `${shift.branch.code} ${shift.terminal.code}`,
    compare: (a, b) =>
      byText(`${a.branch.code} ${a.terminal.code}`, `${b.branch.code} ${b.terminal.code}`),
  },
  {
    id: "cashier",
    header: "Cashier",
    cell: (shift) => shift.cashier.name,
    csv: (shift) => shift.cashier.name,
    compare: (a, b) => byText(a.cashier.name, b.cashier.name),
  },
  {
    id: "float",
    header: "Opening float",
    align: "right",
    cell: (shift) => <Money value={paisa(shift.openingFloatPaisa)} />,
    csv: (shift) => formatTakaPlain(paisa(shift.openingFloatPaisa)),
    compare: (a, b) => a.openingFloatPaisa - b.openingFloatPaisa,
    total: {
      display: <Money value={summary.floats} />,
      csv: formatTakaPlain(summary.floats),
    },
  },
  {
    id: "expected",
    header: "Expected",
    align: "right",
    cell: (shift) => <Money value={paisa(shift.expectedCashPaisa)} />,
    csv: (shift) => formatTakaPlain(paisa(shift.expectedCashPaisa)),
    compare: (a, b) => a.expectedCashPaisa - b.expectedCashPaisa,
    total: {
      display: <Money value={summary.expected} />,
      csv: formatTakaPlain(summary.expected),
    },
  },
  {
    id: "counted",
    header: "Counted",
    align: "right",
    cell: (shift) => <Money value={paisa(shift.countedCashPaisa)} />,
    csv: (shift) => formatTakaPlain(paisa(shift.countedCashPaisa)),
    compare: (a, b) => a.countedCashPaisa - b.countedCashPaisa,
    total: {
      display: <Money value={summary.counted} />,
      csv: formatTakaPlain(summary.counted),
    },
  },
  {
    id: "variance",
    header: "Over / short",
    align: "right",
    cell: (shift) => <Money value={paisa(shift.variancePaisa)} />,
    csv: (shift) => formatTakaPlain(paisa(shift.variancePaisa)),
    compare: (a, b) => a.variancePaisa - b.variancePaisa,
    total: {
      display: <Money value={summary.variance} />,
      csv: formatTakaPlain(summary.variance),
    },
  },
];

/** RPT-06: cash over and short by shift, counter and cashier, for a period and branch. */
export function CashVarianceReport() {
  const { can, me } = useSession();
  const today = businessDateOf(new Date());
  const [filters, setFilters] = useQueryStates(
    {
      from: parseAsString.withDefault(addBusinessDays(today, -6)),
      to: parseAsString.withDefault(today),
      branch: parseAsString.withDefault(""),
    },
    { history: "replace" },
  );
  const allowed = can("shift.view");
  const shifts = useQuery({
    queryKey: ["reports", "cash-variance", filters.from, filters.to, filters.branch],
    enabled: allowed,
    queryFn: async () => {
      const rows: ShiftDto[] = [];
      let total = 0;
      for (let page = 1; page <= MAX_ROWS / 100; page += 1) {
        const result = await api.list<ShiftDto>("/shifts", {
          query: {
            status: "closed",
            from: filters.from || undefined,
            to: filters.to || undefined,
            sort: "-openedAt",
            page,
            pageSize: 100,
          },
          branchId: filters.branch || null,
        });
        rows.push(...result.data);
        total = result.meta.total;
        if (rows.length >= total || result.data.length === 0) break;
      }
      return { rows: rows.filter(isClosedWithCount), total };
    },
  });
  const branchName = me.branches.find((branch) => branch.id === filters.branch);
  const summary = varianceSummary(shifts.data?.rows ?? []);
  const period =
    filters.from === filters.to
      ? formatDate(filters.from)
      : `${formatDate(filters.from)} – ${formatDate(filters.to)}`;

  if (!allowed)
    return (
      <Alert tone="warning" title="You cannot see shifts">
        This report reads closed shifts; ask for the “See shifts” permission.
      </Alert>
    );

  return (
    <ReportLayout<ClosedShift>
      title="Cash over and short"
      description="Every closed shift: what the drawer should have held, what the cashier counted, and the difference."
      filters={
        <FilterBar
          dateRange={{
            from: filters.from,
            to: filters.to,
            onChange: ({ from, to }) => void setFilters({ from, to }),
          }}
          filters={[
            {
              key: "branch",
              label: "Branch",
              value: filters.branch || "all",
              options: [
                { value: "all", label: "Every branch" },
                ...me.branches.map((branch) => ({
                  value: branch.id,
                  label: `${branch.code} · ${branch.name}`,
                })),
              ],
              onChange: (value) => void setFilters({ branch: value === "all" ? "" : value }),
            },
          ]}
          extra={
            <SavedViewsMenu
              screen="reports.cash-variance"
              current={{ query: filters, hiddenColumns: {} }}
              onApply={(view) =>
                void setFilters({
                  from: String(view.query.from ?? ""),
                  to: String(view.query.to ?? ""),
                  branch: String(view.query.branch ?? ""),
                })
              }
            />
          }
        />
      }
      figures={[
        { label: "Shifts closed", value: summary.count.toLocaleString("en-US") },
        { label: "Expected in drawers", value: <Money value={summary.expected} /> },
        { label: "Counted", value: <Money value={summary.counted} /> },
        {
          label: "Net over / short",
          value: <Money value={summary.variance} />,
          tone: summary.variance < 0 ? "negative" : summary.variance > 0 ? "positive" : "default",
          hint:
            summary.shortCount + summary.overCount === 0
              ? "Every drawer matched"
              : `${summary.shortCount} short · ${summary.overCount} over${
                  summary.worst
                    ? ` · worst ${formatBDT(paisa(summary.worst.variancePaisa))} (${summary.worst.cashier.name})`
                    : ""
                }`,
        },
      ]}
      columns={columns(summary)}
      rows={shifts.data?.rows}
      rowKey={(shift) => shift.id}
      rowHref={(shift) => `/shifts/${shift.id}`}
      loading={shifts.isPending}
      error={shifts.error}
      onRetry={() => void shifts.refetch()}
      empty={{
        title: "No closed shifts",
        description: "No shift was closed in this period at the chosen branch.",
      }}
      exportName={`cash-over-short-${filters.from}-${filters.to}`}
      period={period}
      scope={branchName ? `${branchName.code} · ${branchName.name}` : "Every branch"}
      notice={
        shifts.data && shifts.data.total > shifts.data.rows.length && shifts.data.total > MAX_ROWS
          ? {
              title: `Showing the latest ${MAX_ROWS.toLocaleString("en-US")} of ${shifts.data.total.toLocaleString("en-US")} shifts`,
              body: "Choose a shorter period to see them all.",
            }
          : null
      }
    />
  );
}
