"use client";

import { formatQty, milliQty, paisa, type PosEventDto, type PosEventType } from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { Activity } from "lucide-react";
import Link from "next/link";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/session";
import { useListScreen } from "@/features/settings/list-screen";
import { formatDateTime } from "@/lib/format";

const TYPE_LABELS: Readonly<Record<PosEventType, string>> = {
  line_removed: "Line removed",
  bill_cancelled: "Bill cancelled",
  drawer_opened: "Drawer opened, no sale",
};

function linesText(event: PosEventDto): string {
  return event.lines
    .map((line) => `${line.variant.name} × ${formatQty(milliQty(line.qtyMilli))}`)
    .join(", ");
}

const columns: ColumnDef<PosEventDto>[] = [
  {
    id: "occurredAt",
    header: "When",
    cell: ({ row }) => (
      <span className="whitespace-nowrap">{formatDateTime(row.original.occurredAt)}</span>
    ),
    meta: { label: "When", sortField: "occurredAt", csv: (event) => event.occurredAt },
  },
  {
    id: "type",
    header: "What",
    cell: ({ row }) => (
      <Badge tone={row.original.type === "line_removed" ? "neutral" : "warning"}>
        {TYPE_LABELS[row.original.type]}
      </Badge>
    ),
    meta: { label: "What", csv: (event) => event.type },
  },
  {
    id: "counter",
    header: "Counter",
    cell: ({ row }) => (
      <span className="flex flex-col whitespace-nowrap">
        <span>
          {row.original.branch.code} · {row.original.terminal?.code ?? "—"} ·{" "}
          {row.original.cashier.name}
        </span>
        {row.original.shift ? (
          <Link
            href={`/shifts/${row.original.shift.id}`}
            className="font-mono text-xs text-muted-foreground hover:underline"
          >
            {row.original.shift.number}
          </Link>
        ) : null}
      </span>
    ),
    meta: {
      label: "Counter",
      csv: (event) => `${event.branch.code} ${event.terminal?.code ?? ""} ${event.cashier.name}`,
    },
  },
  {
    id: "lines",
    header: "Items",
    cell: ({ row }) => <span className="line-clamp-2 min-w-48">{linesText(row.original)}</span>,
    meta: { label: "Items", lowPriority: true, csv: linesText },
  },
  {
    id: "reason",
    header: "Reason",
    cell: ({ row }) => (
      <span className="flex min-w-40 flex-col">
        {row.original.reason}
        {row.original.approvalId ? (
          <span className="text-xs text-muted-foreground">Manager approved</span>
        ) : null}
      </span>
    ),
    meta: { label: "Reason", csv: (event) => event.reason },
  },
  {
    id: "amount",
    header: "Value",
    cell: ({ row }) => <Money value={paisa(row.original.amountPaisa)} className="font-medium" />,
    meta: {
      label: "Value",
      align: "right",
      sortField: "amountPaisa",
      csv: (event) => event.amountPaisa,
    },
  },
];

/** POS-02, POS-21: what left the counters without a sale — removed lines and cancelled bills. */
export function CounterActivity() {
  const { activeBranch } = useSession();
  const screen = useListScreen<PosEventDto>({
    screen: "sales.activity",
    path: "/pos/events",
    queryKey: (query) => ["sales", "activity", { ...query, branch: activeBranch?.id ?? null }],
    sort: "-occurredAt",
    filters: { type: "", from: "", to: "" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Counter activity"
        description="Lines taken off bills and bills cancelled before payment, with who did it and why."
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(event) => event.id}
        caption="Counter activity"
        exportName="counter-activity"
        toolbar={
          <FilterBar
            dateRange={{
              from: state.filters.from ?? "",
              to: state.filters.to ?? "",
              onChange: ({ from, to }) => update({ from, to }),
            }}
            filters={[
              {
                key: "type",
                label: "What",
                value: state.filters.type || "any",
                options: [
                  { value: "any", label: "Every kind" },
                  { value: "line_removed", label: "Lines removed" },
                  { value: "bill_cancelled", label: "Bills cancelled" },
                  { value: "drawer_opened", label: "Drawer opened, no sale" },
                ],
                onChange: (value) => update({ type: value === "any" ? "" : value }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(event) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <Badge tone={event.type === "line_removed" ? "neutral" : "warning"}>
                {TYPE_LABELS[event.type]}
              </Badge>
              <Money value={paisa(event.amountPaisa)} className="font-medium" />
            </div>
            <span className="text-sm">{linesText(event)}</span>
            <span className="text-sm text-muted-foreground">
              {formatDateTime(event.occurredAt)} · {event.cashier.name} · {event.reason}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Activity}
            title={screen.filtered ? "Nothing matches" : "Nothing taken off yet"}
            description={
              screen.filtered
                ? "Try other dates or clear the filters."
                : "When a cashier removes a line or cancels a bill before payment, it is listed here."
            }
            action={
              screen.filtered ? (
                <Button variant="outline" onClick={screen.clearFilters}>
                  Clear filters
                </Button>
              ) : undefined
            }
          />
        }
      />
    </>
  );
}
