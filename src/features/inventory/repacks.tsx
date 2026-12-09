"use client";

import { milliQty, type RepackDto } from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { ArrowRight, PackageOpen, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { Qty } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/session";
import { useListScreen } from "@/features/settings/list-screen";
import { formatDate } from "@/lib/format";
import { inventoryKeys } from "./api";
import { itemName } from "./item-name";

const columns: ColumnDef<RepackDto>[] = [
  {
    id: "number",
    header: "Repack",
    cell: ({ row }) => (
      <Link
        href={`/inventory/repacks/${row.original.id}`}
        className="font-mono font-medium hover:underline"
      >
        {row.original.number}
      </Link>
    ),
    meta: { label: "Repack", sortField: "number", csv: (repack) => repack.number },
  },
  {
    id: "input",
    header: "Used",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <span>{itemName(row.original.input.variant)}</span>
        <Qty
          value={milliQty(row.original.input.qtyMilli)}
          unit={row.original.input.variant.unitCode}
          className="text-xs text-muted-foreground"
        />
      </span>
    ),
    meta: {
      label: "Used",
      csv: (repack) => `${repack.input.variant.sku}:${repack.input.qtyMilli}`,
    },
  },
  {
    id: "outputs",
    header: "Made",
    cell: ({ row }) => (
      <span className="text-sm">
        {row.original.outputs.map((output) => `${itemName(output.variant)}`).join(", ")}
      </span>
    ),
    meta: {
      label: "Made",
      lowPriority: true,
      csv: (repack) =>
        repack.outputs.map((output) => `${output.variant.sku}:${output.qtyMilli}`).join("; "),
    },
  },
  {
    id: "wastage",
    header: "Wastage",
    cell: ({ row }) => (
      <Qty value={milliQty(row.original.wastageMilli)} unit={row.original.input.variant.unitCode} />
    ),
    meta: { label: "Wastage", align: "right", csv: (repack) => repack.wastageMilli },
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
      csv: (repack) => repack.businessDate,
    },
  },
];

/** CAT-10: bulk goods packed into smaller SKUs (a 50 kg rice sack into 1 kg packs). */
export function RepacksList() {
  const router = useRouter();
  const { can, activeBranch } = useSession();
  const screen = useListScreen<RepackDto>({
    screen: "inventory.repacks",
    path: "/repacks",
    queryKey: (query) =>
      inventoryKeys.documents("repacks", { ...query, branch: activeBranch?.id ?? null }),
    sort: "-createdAt",
    filters: { from: "", to: "" },
  });
  const { state, update } = screen;
  const addButton = can("repack.create") ? (
    <Button asChild>
      <Link href="/inventory/repacks/new">
        <Plus aria-hidden />
        Repack
      </Link>
    </Button>
  ) : undefined;

  return (
    <>
      <PageHeader
        title="Repacking"
        description="Loose or bulk stock packed into smaller sellable units, with the cost carried over."
        primaryAction={addButton}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(repack) => repack.id}
        onOpen={(repack) => router.push(`/inventory/repacks/${repack.id}`)}
        caption="Repacks"
        exportName="repacks"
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
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(repack) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono font-medium">{repack.number}</span>
              <span className="text-sm text-muted-foreground">
                {formatDate(repack.businessDate)}
              </span>
            </div>
            <span className="text-sm">
              {itemName(repack.input.variant)}{" "}
              <ArrowRight className="inline size-3.5" aria-label="into" />{" "}
              {repack.outputs.map((output) => itemName(output.variant)).join(", ")}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={PackageOpen}
            title={screen.filtered ? "No repacks match" : "No repacks yet"}
            description={
              screen.filtered
                ? "Try other dates or clear them."
                : "Pack sacks and cartons into the units you sell."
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
