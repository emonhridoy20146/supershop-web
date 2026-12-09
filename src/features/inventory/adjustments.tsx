"use client";

import {
  ADJUSTMENT_REASON_LABELS,
  ADJUSTMENT_REASONS,
  ADJUSTMENT_STATUSES,
  paisa,
  type AdjustmentDto,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { Plus, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/session";
import { useListScreen } from "@/features/settings/list-screen";
import { formatDate } from "@/lib/format";
import { inventoryKeys } from "./api";
import { ADJUSTMENT_STATUS, AdjustmentStatusBadge } from "./adjustment-parts";

const columns: ColumnDef<AdjustmentDto>[] = [
  {
    id: "number",
    header: "Adjustment",
    cell: ({ row }) => (
      <Link
        href={`/inventory/adjustments/${row.original.id}`}
        className="font-mono font-medium hover:underline"
      >
        {row.original.number ?? "Draft"}
      </Link>
    ),
    meta: { label: "Adjustment", sortField: "number", csv: (item) => item.number ?? "Draft" },
  },
  {
    id: "reason",
    header: "Reason",
    cell: ({ row }) => ADJUSTMENT_REASON_LABELS[row.original.reason],
    meta: { label: "Reason", csv: (item) => ADJUSTMENT_REASON_LABELS[item.reason] },
  },
  {
    id: "lines",
    header: "Items",
    cell: ({ row }) => row.original.lines.length,
    meta: { label: "Items", align: "right", lowPriority: true, csv: (item) => item.lines.length },
  },
  {
    id: "value",
    header: "Value",
    cell: ({ row }) =>
      row.original.valuePaisa === undefined ? (
        "—"
      ) : (
        <Money value={paisa(row.original.valuePaisa)} />
      ),
    meta: { label: "Value", align: "right", csv: (item) => item.valuePaisa ?? "" },
  },
  {
    id: "createdAt",
    header: "Date",
    cell: ({ row }) => (
      <span className="whitespace-nowrap tabular-nums">
        {formatDate(row.original.businessDate)}
      </span>
    ),
    meta: {
      label: "Date",
      sortField: "createdAt",
      lowPriority: true,
      csv: (item) => item.businessDate,
    },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <AdjustmentStatusBadge status={row.original.status} />,
    meta: { label: "Status", csv: (item) => ADJUSTMENT_STATUS[item.status].label },
  },
];

/** INV-05: stock written off or found, with approval above the threshold. */
export function AdjustmentsList() {
  const router = useRouter();
  const { can, activeBranch } = useSession();
  const screen = useListScreen<AdjustmentDto>({
    screen: "inventory.adjustments",
    path: "/adjustments",
    queryKey: (query) =>
      inventoryKeys.documents("adjustments", { ...query, branch: activeBranch?.id ?? null }),
    sort: "-createdAt",
    filters: { status: "", reason: "", from: "", to: "" },
  });
  const { state, update } = screen;
  const addButton = can("stock.adjust") ? (
    <Button asChild>
      <Link href="/inventory/adjustments/new">
        <Plus aria-hidden />
        New adjustment
      </Link>
    </Button>
  ) : undefined;

  return (
    <>
      <PageHeader
        title="Adjustments"
        description="Damage, expiry, theft, samples and stock found. Large ones need a second person to approve."
        primaryAction={addButton}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(item) => item.id}
        onOpen={(item) => router.push(`/inventory/adjustments/${item.id}`)}
        caption="Adjustments"
        exportName="adjustments"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search number",
            }}
            dateRange={{
              from: state.filters.from ?? "",
              to: state.filters.to ?? "",
              onChange: ({ from, to }) => update({ from, to }),
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "",
                options: [
                  { value: "", label: "Any status" },
                  ...ADJUSTMENT_STATUSES.map((value) => ({
                    value,
                    label: ADJUSTMENT_STATUS[value].label,
                  })),
                ],
                onChange: (status) => update({ status }),
              },
              {
                key: "reason",
                label: "Reason",
                value: state.filters.reason ?? "",
                options: [
                  { value: "", label: "Any reason" },
                  ...ADJUSTMENT_REASONS.map((value) => ({
                    value,
                    label: ADJUSTMENT_REASON_LABELS[value],
                  })),
                ],
                onChange: (reason) => update({ reason }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(item) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono font-medium">{item.number ?? "Draft"}</span>
              <AdjustmentStatusBadge status={item.status} />
            </div>
            <span className="text-sm text-muted-foreground">
              {ADJUSTMENT_REASON_LABELS[item.reason]} · {item.lines.length} item
              {item.lines.length === 1 ? "" : "s"} · {formatDate(item.businessDate)}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={SlidersHorizontal}
            title={screen.filtered ? "No adjustments match" : "No adjustments yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Record damaged, expired or missing stock here."
            }
            action={
              screen.filtered ? (
                <Button variant="outline" onClick={screen.clearFilters}>
                  Clear filters
                </Button>
              ) : (
                addButton
              )
            }
          />
        }
      />
    </>
  );
}

// Form (new or draft) -------------------------------------------------------------------------------
