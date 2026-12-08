"use client";

import { ArrowDown, ArrowUp, ArrowUpDown, Download, Printer, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { parseAsString, useQueryState } from "nuqs";
import { useMemo, type ReactNode } from "react";
import { toCsv, downloadText } from "@/components/data-table/csv";
import { PageHeader, type HeaderAction } from "@/components/page-header";
import { PrintRoot } from "@/components/print-root";
import { EmptyState, ErrorState } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/misc";
import { useOptionalSession } from "@/features/auth/session";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/cn";

/**
 * The report layout (4.13, RPT-07): title and period, filters, summary figures, a sortable table
 * with a totals row, CSV export and an A4 print. On a phone the summary stacks two to a row and
 * the table scrolls sideways with its first column held in place. The layout only lays out what
 * a report gives it; the figures come from the server (D-099).
 */

export interface ReportColumn<T> {
  readonly id: string;
  readonly header: string;
  readonly align?: "left" | "right";
  readonly cell: (row: T) => ReactNode;
  /** The value written to the CSV file (plain taka for money, no ৳ or grouping). */
  readonly csv: (row: T) => string | number | null;
  /** Sorts the report's rows by this column; absent: the column does not sort. */
  readonly compare?: (a: T, b: T) => number;
  /** The totals row: shown on screen and in print, written as the last CSV line. */
  readonly total?: { readonly display: ReactNode; readonly csv: string | number };
}

export interface ReportFigure {
  readonly label: string;
  readonly value: ReactNode;
  readonly hint?: ReactNode;
  readonly tone?: "default" | "positive" | "negative";
}

export type ReportSort = { readonly id: string; readonly direction: "asc" | "desc" } | null;

/** `"-variance"` ⇄ `{ id: "variance", direction: "desc" }` (kept in the address). */
export function parseSort(value: string): ReportSort {
  if (!value) return null;
  return value.startsWith("-")
    ? { id: value.slice(1), direction: "desc" }
    : { id: value, direction: "asc" };
}

export function nextSort(current: ReportSort, id: string): string {
  if (!current || current.id !== id) return id;
  return current.direction === "asc" ? `-${id}` : "";
}

/** The rows in the chosen order; ties keep the server's order. */
export function sortRows<T>(
  rows: readonly T[],
  columns: readonly ReportColumn<T>[],
  sort: ReportSort,
): readonly T[] {
  const column = sort ? columns.find((entry) => entry.id === sort.id) : undefined;
  if (!sort || !column?.compare) return rows;
  const factor = sort.direction === "asc" ? 1 : -1;
  const compare = column.compare;
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => compare(a.row, b.row) * factor || a.index - b.index)
    .map((entry) => entry.row);
}

/** The report as CSV: the columns, every row, and the totals row when there is one. */
export function reportCsv<T>(rows: readonly T[], columns: readonly ReportColumn<T>[]): string {
  const hasTotals = columns.some((column) => column.total);
  type Line = { readonly row: T } | { readonly totals: true };
  const lines: Line[] = [
    ...rows.map((row) => ({ row })),
    ...(hasTotals ? [{ totals: true } as const] : []),
  ];
  return toCsv(
    lines,
    columns.map((column, index) => ({
      header: column.header,
      value: (line: Line) =>
        "row" in line ? column.csv(line.row) : (column.total?.csv ?? (index === 0 ? "Total" : "")),
    })),
  );
}

function SortButton({
  column,
  sort,
  onSort,
}: {
  column: { id: string; header: string; align?: "left" | "right" };
  sort: ReportSort;
  onSort: (id: string) => void;
}) {
  const active = sort?.id === column.id;
  const Icon: LucideIcon = !active ? ArrowUpDown : sort.direction === "asc" ? ArrowUp : ArrowDown;
  return (
    <button
      type="button"
      onClick={() => onSort(column.id)}
      className={cn(
        "inline-flex items-center gap-1 rounded-sm hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring",
        column.align === "right" && "flex-row-reverse",
      )}
    >
      {column.header}
      <Icon className={cn("size-3.5", !active && "opacity-50")} aria-hidden />
      <span className="sr-only">
        {active
          ? sort.direction === "asc"
            ? ", sorted ascending"
            : ", sorted descending"
          : ", sort"}
      </span>
    </button>
  );
}

export function ReportLayout<T>({
  title,
  description,
  breadcrumbs,
  filters,
  figures,
  columns,
  rows,
  rowKey,
  rowHref,
  loading,
  error,
  onRetry,
  empty,
  exportName,
  period,
  scope,
  notice,
  actions = [],
  viewer,
}: {
  title: string;
  description: string;
  breadcrumbs?: readonly { label: string; href?: string }[];
  filters: ReactNode;
  figures: readonly ReportFigure[];
  columns: readonly ReportColumn<T>[];
  rows: readonly T[] | undefined;
  rowKey: (row: T) => string;
  /** Drill-down (05 §6a): the first column links to the rows behind it. */
  rowHref?: (row: T) => string;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  empty: { title: string; description: string };
  exportName: string;
  /** "1 Nov 2026 – 30 Nov 2026", printed under the title. */
  period: string;
  /** "Every branch" or the branch's name, printed under the title. */
  scope: string;
  /** A note above the table, e.g. that the list was cut at a limit. */
  notice?: { readonly title: string; readonly body?: ReactNode } | null;
  /** More header actions (e.g. a link to a related report). */
  actions?: readonly HeaderAction[];
  /**
   * Who reads it, outside the back office (a portal has no staff session): their name on the
   * print, and whether they may download the CSV of their own figures.
   */
  viewer?: { readonly name: string; readonly mayExport: boolean };
}) {
  const session = useOptionalSession();
  const [sortText, setSortText] = useQueryState("sort", parseAsString.withDefault(""));
  const sort = parseSort(sortText);
  const sorted = useMemo(() => sortRows(rows ?? [], columns, sort), [columns, rows, sort]);
  const hasTotals = columns.some((column) => column.total);
  const mayExport = viewer?.mayExport ?? session?.can("report.export") ?? false;
  const printedBy = viewer?.name ?? session?.me.user.name ?? "";
  const ready = !loading && !error && rows !== undefined && rows.length > 0;
  const onSort = (id: string) => void setSortText(nextSort(sort, id) || null);

  const table = (printing: boolean) => (
    <table className={cn("w-full border-collapse text-sm", printing && "text-[8.5pt]")}>
      <caption className="sr-only">{title}</caption>
      <thead className={printing ? "[display:table-header-group]" : "sticky top-0 z-10"}>
        <tr className={cn("border-b text-left", printing ? "border-ink" : "bg-muted")}>
          {columns.map((column, index) => (
            <th
              key={column.id}
              scope="col"
              aria-sort={
                !printing && sort?.id === column.id
                  ? sort.direction === "asc"
                    ? "ascending"
                    : "descending"
                  : undefined
              }
              className={cn(
                "px-3 py-2 font-medium whitespace-nowrap",
                printing ? "px-1.5 py-1" : "text-muted-foreground",
                column.align === "right" && "text-right",
                !printing && index === 0 && "sticky left-0 z-10 bg-muted",
              )}
            >
              {!printing && column.compare ? (
                <SortButton column={column} sort={sort} onSort={onSort} />
              ) : (
                column.header
              )}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {sorted.map((row) => (
          <tr
            key={rowKey(row)}
            className={cn(
              "border-b",
              printing ? "break-inside-avoid border-ink/30" : "hover:bg-accent/40",
            )}
          >
            {columns.map((column, index) => (
              <td
                key={column.id}
                className={cn(
                  "px-3 py-2 align-top",
                  printing && "px-1.5 py-0.5",
                  column.align === "right" && "text-right tabular-nums",
                  !printing && index === 0 && "sticky left-0 bg-card",
                )}
              >
                {index === 0 && rowHref && !printing ? (
                  <Link href={rowHref(row)} className="font-medium hover:underline">
                    {column.cell(row)}
                  </Link>
                ) : (
                  column.cell(row)
                )}
              </td>
            ))}
          </tr>
        ))}
        {hasTotals ? (
          <tr
            className={cn(
              "font-semibold",
              printing ? "border-t-2 border-ink" : "border-t-2 bg-muted/60",
            )}
          >
            {columns.map((column, index) => (
              <td
                key={column.id}
                className={cn(
                  "px-3 py-2",
                  printing && "px-1.5 py-1",
                  column.align === "right" && "text-right tabular-nums",
                  !printing && index === 0 && "sticky left-0 bg-muted",
                )}
              >
                {column.total?.display ?? (index === 0 ? "Total" : null)}
              </td>
            ))}
          </tr>
        ) : null}
      </tbody>
    </table>
  );

  return (
    <>
      <PageHeader
        title={title}
        description={description}
        breadcrumbs={breadcrumbs ?? [{ label: "Reports", href: "/reports" }, { label: title }]}
        primaryAction={
          mayExport && ready ? (
            <Button variant="outline" onClick={() => window.print()}>
              <Printer aria-hidden />
              Print
            </Button>
          ) : undefined
        }
        actions={[
          ...actions,
          ...(mayExport && ready
            ? [
                {
                  label: "Export CSV",
                  icon: Download,
                  onSelect: () => downloadText(`${exportName}.csv`, reportCsv(sorted, columns)),
                },
              ]
            : []),
        ]}
      />
      <div className="flex flex-col gap-4">
        {filters}
        <p className="text-sm text-muted-foreground">
          {period} · {scope}
        </p>
        {loading ? (
          <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading the report">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {[0, 1, 2, 3].map((key) => (
                <Skeleton key={key} className="h-24" />
              ))}
            </div>
            <Skeleton className="h-72" />
          </div>
        ) : error ? (
          <ErrorState error={error} onRetry={onRetry} />
        ) : !rows || rows.length === 0 ? (
          <EmptyState title={empty.title} description={empty.description} />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {figures.map((figure) => (
                <Card key={figure.label}>
                  <CardContent className="flex flex-col gap-1 p-4">
                    <span className="text-sm text-muted-foreground">{figure.label}</span>
                    <span
                      className={cn(
                        "text-xl font-semibold tabular-nums sm:text-2xl",
                        figure.tone === "positive" && "text-success-strong",
                        figure.tone === "negative" && "text-destructive-strong",
                      )}
                    >
                      {figure.value}
                    </span>
                    {figure.hint ? (
                      <span className="text-xs text-muted-foreground">{figure.hint}</span>
                    ) : null}
                  </CardContent>
                </Card>
              ))}
            </div>
            {notice ? (
              <Alert tone="info" title={notice.title}>
                {notice.body}
              </Alert>
            ) : null}
            <div className="max-h-[70dvh] overflow-auto rounded-lg border bg-card">
              {table(false)}
            </div>
            <PrintRoot page="A4 landscape" margin="10mm">
              <div className="bg-paper text-ink">
                <h1 className="text-[14pt] font-bold">{title}</h1>
                <p className="mb-2 text-[9pt]">
                  {period} · {scope} · printed {formatDateTime(new Date().toISOString())} by{" "}
                  {printedBy}
                </p>
                <dl className="mb-3 flex flex-wrap gap-x-6 gap-y-1 text-[9pt]">
                  {figures.map((figure) => (
                    <div key={figure.label} className="flex gap-1">
                      <dt>{figure.label}:</dt>
                      <dd className="font-semibold">{figure.value}</dd>
                    </div>
                  ))}
                </dl>
                {table(true)}
              </div>
            </PrintRoot>
          </>
        )}
      </div>
    </>
  );
}
