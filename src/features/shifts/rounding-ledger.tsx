"use client";

import {
  businessDateOf,
  paisa,
  ROUNDING_ENTRY_KIND_LABELS,
  ROUNDING_ENTRY_KINDS,
  type RoundingEntryDto,
  type RoundingSummaryDto,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { Coins } from "lucide-react";
import Link from "next/link";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { useSession } from "@/features/auth/session";
import { useListScreen } from "@/features/settings/list-screen";
import { formatDate, formatDateTime } from "@/lib/format";

/** POS-27 (D-195): cash rounding on sales and returns, and change kept for customers. */

function isSummary(value: unknown): value is RoundingSummaryDto[] {
  return Array.isArray(value);
}

/** The per-kind totals the API sends beside the page (`meta.summary`). */
function summaryOf(meta: unknown): RoundingSummaryDto[] {
  if (typeof meta !== "object" || meta === null || !("summary" in meta)) return [];
  return isSummary(meta.summary) ? meta.summary : [];
}

function pointsText(points: number | null): string {
  return points === null ? "" : `${points} points`;
}

const columns: ColumnDef<RoundingEntryDto>[] = [
  {
    id: "createdAt",
    header: "When",
    cell: ({ row }) => formatDateTime(row.original.createdAt),
    meta: { label: "When", sortField: "createdAt", csv: (entry) => entry.createdAt },
  },
  {
    id: "kind",
    header: "Kind",
    cell: ({ row }) => ROUNDING_ENTRY_KIND_LABELS[row.original.kind],
    meta: { label: "Kind", csv: (entry) => ROUNDING_ENTRY_KIND_LABELS[entry.kind] },
  },
  {
    id: "sale",
    header: "Bill",
    cell: ({ row }) =>
      row.original.sale ? (
        <Link href={`/sales/${row.original.sale.id}`} className="font-mono underline">
          {row.original.sale.invoiceNo}
        </Link>
      ) : (
        <span className="text-muted-foreground">{row.original.saleReturnId ? "Return" : "–"}</span>
      ),
    meta: { label: "Bill", csv: (entry) => entry.sale?.invoiceNo ?? "" },
  },
  {
    id: "customer",
    header: "Customer",
    cell: ({ row }) =>
      row.original.customer ? (
        <Link href={`/customers/${row.original.customer.id}`} className="underline">
          {row.original.customer.name}
        </Link>
      ) : (
        <span className="text-muted-foreground">–</span>
      ),
    meta: { label: "Customer", lowPriority: true, csv: (entry) => entry.customer?.name ?? "" },
  },
  {
    id: "branch",
    header: "Branch",
    cell: ({ row }) => row.original.branch.name,
    meta: { label: "Branch", lowPriority: true, csv: (entry) => entry.branch.name },
  },
  {
    id: "amount",
    header: "Amount",
    cell: ({ row }) => (
      <span className="flex flex-col items-end">
        <Money value={paisa(row.original.amountPaisa)} />
        {row.original.points !== null ? (
          <span className="text-xs text-muted-foreground">{pointsText(row.original.points)}</span>
        ) : null}
      </span>
    ),
    meta: { label: "Amount", align: "right", csv: (entry) => String(entry.amountPaisa) },
  },
];

function SummaryCards({ summary }: { summary: readonly RoundingSummaryDto[] }) {
  if (summary.length === 0) return null;
  return (
    <ul className="grid gap-3 pb-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Totals by kind">
      {summary.map((entry) => (
        <li key={entry.kind} className="flex flex-col gap-1 rounded-lg border bg-card p-4">
          <span className="text-sm text-muted-foreground">
            {ROUNDING_ENTRY_KIND_LABELS[entry.kind]}
          </span>
          <Money value={paisa(entry.amountPaisa)} className="text-xl font-semibold" />
          <span className="text-xs text-muted-foreground">
            {entry.count} {entry.count === 1 ? "entry" : "entries"}
            {entry.points > 0 ? ` · ${entry.points} points` : ""}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function RoundingLedger() {
  const { me } = useSession();
  const today = businessDateOf(new Date());
  const screen = useListScreen<RoundingEntryDto>({
    screen: "shifts.rounding",
    path: "/pos/rounding-ledger",
    queryKey: (query) => ["shifts", "rounding", query],
    sort: "-createdAt",
    filters: { from: today, to: today, kind: "", branchId: "" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Rounding and change kept"
        description="Every cash rounding on a sale or return, and the change kept for customers in their wallet or as points. Rounding shows plus when the shop gained, minus when it gave."
        breadcrumbs={[{ label: "Shifts", href: "/shifts" }, { label: "Rounding and change kept" }]}
      />
      <SummaryCards summary={summaryOf(screen.result.data?.meta)} />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(entry) => entry.id}
        caption="Rounding ledger"
        exportName="rounding-ledger"
        toolbar={
          <FilterBar
            dateRange={{
              from: state.filters.from ?? "",
              to: state.filters.to ?? "",
              onChange: ({ from, to }) => update({ from, to }),
            }}
            filters={[
              {
                key: "kind",
                label: "Kind",
                value: state.filters.kind ?? "",
                options: [
                  ...ROUNDING_ENTRY_KINDS.map((kind) => ({
                    value: kind,
                    label: ROUNDING_ENTRY_KIND_LABELS[kind],
                  })),
                  { value: "", label: "Every kind" },
                ],
                onChange: (kind) => update({ kind }),
              },
              {
                key: "branchId",
                label: "Branch",
                value: state.filters.branchId ?? "",
                options: [
                  ...me.branches.map((branch) => ({ value: branch.id, label: branch.name })),
                  { value: "", label: "Every branch" },
                ],
                onChange: (branchId) => update({ branchId }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(entry) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 font-medium">{ROUNDING_ENTRY_KIND_LABELS[entry.kind]}</span>
              <Money value={paisa(entry.amountPaisa)} />
            </div>
            <span className="text-sm text-muted-foreground">
              {formatDate(entry.businessDate)} · {entry.branch.name}
              {entry.sale ? ` · ${entry.sale.invoiceNo}` : ""}
              {entry.customer ? ` · ${entry.customer.name}` : ""}
              {entry.points !== null ? ` · ${pointsText(entry.points)}` : ""}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Coins}
            title="Nothing rounded or kept"
            description={
              screen.filtered
                ? "No entries for these dates and filters. Try a wider date range."
                : "Cash rounding and change kept for customers appear here as bills are paid."
            }
          />
        }
      />
    </>
  );
}
