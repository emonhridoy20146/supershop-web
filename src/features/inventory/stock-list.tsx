"use client";

import {
  formatQty,
  milliQty,
  paisa,
  type LineVariantDto,
  type StockIntegrityDto,
  type StockItemDto,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { AlertTriangle, Boxes, CircleSlash, ShieldCheck, TrendingDown } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { Money, Qty } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/session";
import { useAllCategories } from "@/features/catalog/api";
import { categoryOptions } from "@/features/catalog/category-tree";
import { errorMessage } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { useInventoryMutation, inventoryKeys, useLocations } from "./api";

export function itemName(variant: Pick<LineVariantDto, "productName" | "name">): string {
  return variant.name && variant.name !== variant.productName
    ? `${variant.productName} · ${variant.name}`
    : variant.productName;
}

/** Stock state is never colour alone: an icon and a word go with it (05 §3). */
export function StockState({ item }: { item: StockItemDto }) {
  if (item.onHandMilli < 0)
    return (
      <Badge tone="destructive">
        <AlertTriangle aria-hidden />
        Negative
      </Badge>
    );
  if (item.onHandMilli === 0)
    return (
      <Badge tone="neutral">
        <CircleSlash aria-hidden />
        Out of stock
      </Badge>
    );
  if (item.minQtyMilli !== null && item.onHandMilli < item.minQtyMilli)
    return (
      <Badge tone="warning">
        <TrendingDown aria-hidden />
        Low
      </Badge>
    );
  return null;
}

function columnsFor(showCost: boolean): ColumnDef<StockItemDto>[] {
  return [
    {
      id: "name",
      header: "Item",
      cell: ({ row }) => (
        <div className="flex min-w-0 flex-col">
          <Link
            href={`/inventory/stock/${row.original.variant.id}`}
            className="font-medium hover:underline"
          >
            {itemName(row.original.variant)}
          </Link>
          <span className="font-mono text-xs text-muted-foreground">
            {row.original.variant.sku}
          </span>
        </div>
      ),
      meta: { label: "Item", sortField: "name", csv: (item) => itemName(item.variant) },
    },
    {
      id: "sku",
      header: "SKU",
      cell: ({ row }) => <span className="font-mono">{row.original.variant.sku}</span>,
      meta: { label: "SKU", sortField: "sku", lowPriority: true, csv: (item) => item.variant.sku },
    },
    {
      id: "locations",
      header: "Where",
      cell: ({ row }) => (
        <span className="text-sm text-muted-foreground">
          {row.original.locations
            .filter((entry) => entry.qtyMilli !== 0)
            .map((entry) => `${entry.location.code} ${formatQty(milliQty(entry.qtyMilli))}`)
            .join(" · ") || "—"}
        </span>
      ),
      meta: {
        label: "Where",
        lowPriority: true,
        csv: (item) =>
          item.locations.map((entry) => `${entry.location.code}:${entry.qtyMilli}`).join("; "),
      },
    },
    {
      id: "onHand",
      header: "On hand",
      cell: ({ row }) => (
        <Qty
          value={milliQty(row.original.onHandMilli)}
          unit={row.original.variant.unitCode}
          className="font-medium"
        />
      ),
      meta: {
        label: "On hand",
        sortField: "onHand",
        align: "right",
        // Exact milli-units, so a spreadsheet never rounds them.
        csv: (item) => item.onHandMilli,
      },
    },
    {
      id: "sellable",
      header: "Sellable",
      cell: ({ row }) => (
        <Qty value={milliQty(row.original.sellableMilli)} unit={row.original.variant.unitCode} />
      ),
      meta: {
        label: "Sellable",
        align: "right",
        lowPriority: true,
        csv: (item) => item.sellableMilli,
      },
    },
    {
      id: "min",
      header: "Minimum",
      cell: ({ row }) =>
        row.original.minQtyMilli === null ? (
          <span className="text-muted-foreground">—</span>
        ) : (
          <Qty value={milliQty(row.original.minQtyMilli)} unit={row.original.variant.unitCode} />
        ),
      meta: {
        label: "Minimum",
        align: "right",
        lowPriority: true,
        csv: (item) => item.minQtyMilli ?? "",
      },
    },
    ...(showCost
      ? ([
          {
            id: "value",
            header: "Value at cost",
            cell: ({ row }) =>
              row.original.valuePaisa === undefined ? (
                "—"
              ) : (
                <Money value={paisa(row.original.valuePaisa)} />
              ),
            meta: {
              label: "Value at cost",
              align: "right",
              csv: (item) => item.valuePaisa ?? "",
            },
          },
        ] satisfies ColumnDef<StockItemDto>[])
      : []),
    {
      id: "state",
      header: "State",
      cell: ({ row }) => <StockState item={row.original} />,
      meta: {
        label: "State",
        csv: (item) =>
          item.onHandMilli < 0
            ? "Negative"
            : item.onHandMilli === 0
              ? "Out of stock"
              : item.minQtyMilli !== null && item.onHandMilli < item.minQtyMilli
                ? "Low"
                : "",
      },
    },
  ];
}

const STATE_OPTIONS = [
  { value: "all", label: "Any stock" },
  { value: "in_stock", label: "In stock" },
  { value: "out_of_stock", label: "Out of stock" },
  { value: "below_reorder", label: "Below minimum" },
  { value: "negative", label: "Negative" },
] as const;

/** INV-01, INV-02: stock on hand in the acting branch, by location, with value at cost. */
export function StockList() {
  const router = useRouter();
  const { can, activeBranch } = useSession();
  const categories = useAllCategories("all");
  const locations = useLocations(activeBranch?.id ?? null);
  const verify = useInventoryMutation();
  const [integrity, setIntegrity] = useState<StockIntegrityDto | null>(null);
  const screen = useListScreen<StockItemDto>({
    screen: "inventory.stock",
    path: "/stock",
    queryKey: (query) => inventoryKeys.stock({ ...query, branch: activeBranch?.id ?? null }),
    sort: "name",
    filters: { state: "all", locationId: "", categoryId: "" },
  });
  const { state, update } = screen;
  const showCost = can("cost.view");

  return (
    <>
      <PageHeader
        title="Stock"
        description={
          activeBranch
            ? `What is on hand in ${activeBranch.code} · ${activeBranch.name}, by location.`
            : "What is on hand, by location."
        }
        primaryAction={
          can("stock.verify") ? (
            <Button
              variant="outline"
              disabled={verify.isPending}
              aria-busy={verify.isPending}
              onClick={() =>
                verify.mutate(
                  { method: "post", path: "/stock/integrity-check" },
                  {
                    onSuccess: (result) => setIntegrity(result as StockIntegrityDto),
                    onError: (error) => toast.error(errorMessage(error)),
                  },
                )
              }
            >
              <ShieldCheck aria-hidden />
              {verify.isPending ? "Checking…" : "Check stock ledger"}
            </Button>
          ) : undefined
        }
      />
      <div className="flex flex-col gap-4">
        {integrity ? (
          integrity.ok ? (
            <Alert
              tone="success"
              title={`Stock matches its ledger: ${integrity.checkedLevels.toLocaleString("en-US")} levels checked`}
            >
              Every stock level equals the sum of its movements.
            </Alert>
          ) : (
            <Alert
              tone="destructive"
              title={`${integrity.mismatches.length} stock level${integrity.mismatches.length === 1 ? "" : "s"} differ from the ledger`}
            >
              Tell the owner; the movements are the record and the levels must be rebuilt from them.
            </Alert>
          )
        ) : null}
        <DataTable
          {...screen.tableProps}
          hiddenColumns={{ sku: false, ...screen.tableProps.hiddenColumns }}
          columns={columnsFor(showCost)}
          getRowId={(item) => item.variant.id}
          onOpen={(item) => router.push(`/inventory/stock/${item.variant.id}`)}
          caption="Stock"
          exportName="stock"
          toolbar={
            <FilterBar
              search={{
                value: state.q,
                onChange: (q) => update({ q }),
                placeholder: "Search name, SKU or barcode",
              }}
              filters={[
                {
                  key: "state",
                  label: "Stock",
                  value: state.filters.state ?? "all",
                  options: STATE_OPTIONS,
                  onChange: (value) => update({ state: value }),
                },
                {
                  key: "locationId",
                  label: "Location",
                  value: state.filters.locationId ?? "",
                  options: [
                    { value: "", label: "All locations" },
                    ...(locations.data ?? []).map((location) => ({
                      value: location.id,
                      label: `${location.code} · ${location.name}`,
                    })),
                  ],
                  onChange: (locationId) => update({ locationId }),
                },
                {
                  key: "categoryId",
                  label: "Category",
                  value: state.filters.categoryId ?? "",
                  options: [
                    { value: "", label: "All categories" },
                    ...categoryOptions(categories.data ?? []),
                  ],
                  onChange: (categoryId) => update({ categoryId }),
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
                <span className="min-w-0 font-medium">{itemName(item.variant)}</span>
                <Qty
                  value={milliQty(item.onHandMilli)}
                  unit={item.variant.unitCode}
                  className="font-medium"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs text-muted-foreground">{item.variant.sku}</span>
                <StockState item={item} />
              </div>
            </div>
          )}
          empty={
            <EmptyState
              icon={Boxes}
              title={screen.filtered ? "Nothing matches" : "No stock yet"}
              description={
                screen.filtered
                  ? "Try other filters or clear them."
                  : "Stock appears here once goods are received, transferred in or entered as opening stock."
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
      </div>
    </>
  );
}
