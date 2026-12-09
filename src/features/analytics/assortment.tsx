"use client";

import {
  ABC_CLASSES,
  ASSORTMENT_ACTION_LABELS,
  ASSORTMENT_ACTIONS,
  formatQty,
  milliQty,
  paisa,
  XYZ_CLASSES,
  type AffinityPairDto,
  type CatalogSearchResultDto,
  type VariantClassDto,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { Layers, ShoppingBasket } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { DataTable } from "@/components/data-table/data-table";
import { EntityPicker } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/session";
import { useAllCategories } from "@/features/catalog/api";
import { categoryOptions } from "@/features/catalog/category-tree";
import { useListScreen } from "@/features/settings/list-screen";
import { searchCatalog } from "@/features/suppliers/api";
import { formatDate, formatPercent } from "@/lib/format";
import { FORECASTING, forecastKeys } from "./forecast-api";
import { ACTION_BADGES, LIFT_CHOICES, liftText, PAIR_CHOICES } from "./forecast-model";
import { NoBranches, RunButton, useDefaultBranch } from "./forecast-parts";

function qty(value: number): string {
  return formatQty(milliQty(value));
}

function ActionBadge({ row }: { row: VariantClassDto }) {
  const badge = ACTION_BADGES[row.action];
  return <Badge tone={badge.tone}>{badge.label}</Badge>;
}

function percentOrDash(bp: number | null): string {
  return bp === null ? "—" : formatPercent(bp);
}

const classColumns: ColumnDef<VariantClassDto>[] = [
  {
    id: "name",
    header: "Product",
    cell: ({ row }) => (
      <span className="flex min-w-0 flex-col">
        <Link
          href={`/inventory/stock/${row.original.variant.id}`}
          className="font-medium underline-offset-2 hover:underline"
        >
          {row.original.variant.name}
        </Link>
        <span className="font-mono text-xs text-muted-foreground">{row.original.variant.sku}</span>
      </span>
    ),
    meta: { label: "Product", sortField: "name", csv: (row) => row.variant.name },
  },
  {
    id: "category",
    header: "Category",
    cell: ({ row }) => row.original.category.name,
    meta: { label: "Category", lowPriority: true, csv: (row) => row.category.name },
  },
  {
    id: "class",
    header: "Class",
    cell: ({ row }) => (
      <span className="font-mono font-semibold">
        {row.original.abc}
        {row.original.xyz}
      </span>
    ),
    meta: { label: "Class", csv: (row) => `${row.abc}${row.xyz}` },
  },
  {
    id: "sales",
    header: "Sales",
    cell: ({ row }) => <Money value={paisa(row.original.salesPaisa)} />,
    meta: {
      label: "Sales",
      sortField: "sales",
      align: "right",
      csv: (row) => String(row.salesPaisa),
    },
  },
  {
    id: "qty",
    header: "Sold",
    cell: ({ row }) => qty(row.original.qtyMilli),
    meta: { label: "Sold", align: "right", lowPriority: true, csv: (row) => qty(row.qtyMilli) },
  },
  {
    id: "margin",
    header: "Margin",
    cell: ({ row }) => percentOrDash(row.original.marginBp),
    meta: {
      label: "Margin",
      sortField: "margin",
      align: "right",
      lowPriority: true,
      csv: (row) => percentOrDash(row.marginBp),
    },
  },
  {
    id: "cv",
    header: "Varies",
    cell: ({ row }) => percentOrDash(row.original.cvBp),
    meta: {
      label: "Varies",
      sortField: "cv",
      align: "right",
      lowPriority: true,
      csv: (row) => percentOrDash(row.cvBp),
    },
  },
  {
    id: "stockout",
    header: "Out of stock",
    cell: ({ row }) => `${row.original.stockoutDays} days`,
    meta: {
      label: "Out of stock",
      align: "right",
      lowPriority: true,
      csv: (row) => String(row.stockoutDays),
    },
  },
  {
    id: "lastSold",
    header: "Last sold",
    cell: ({ row }) => (row.original.lastSoldOn ? formatDate(row.original.lastSoldOn) : "Never"),
    meta: { label: "Last sold", lowPriority: true, csv: (row) => row.lastSoldOn ?? "" },
  },
  {
    id: "action",
    header: "Suggestion",
    cell: ({ row }) => (
      <span className="flex flex-col items-start gap-1">
        <ActionBadge row={row.original} />
        <span className="text-xs text-muted-foreground">{row.original.reason}</span>
      </span>
    ),
    meta: {
      label: "Suggestion",
      csv: (row) => `${ACTION_BADGES[row.action].label}: ${row.reason}`,
    },
  },
];

/** BIZ-04: ABC (value) × XYZ (steadiness) classes per branch, with what to do about each. */
export function AssortmentList() {
  const branchId = useDefaultBranch();
  if (branchId === "") return <NoBranches />;
  return <AssortmentTable defaultBranch={branchId} />;
}

function AssortmentTable({ defaultBranch }: { defaultBranch: string }) {
  const { me, can } = useSession();
  const categories = useAllCategories();
  const screen = useListScreen<VariantClassDto>({
    screen: "analytics.assortment",
    path: `${FORECASTING}/assortment`,
    queryKey: (query) => forecastKeys.assortment(query),
    sort: "-sales",
    filters: { branchId: defaultBranch, abc: "", xyz: "", action: "", categoryId: "" },
  });
  const { state, update } = screen;
  const branchId = state.filters.branchId ?? defaultBranch;
  const run = can("forecast.manage") ? (
    <RunButton
      what="assortment"
      branchId={branchId}
      label="Reclassify now"
      done="Classes worked out"
    />
  ) : undefined;
  return (
    <>
      <PageHeader
        title="Assortment classes"
        description="A, B and C by share of sales value; X, Y and Z by how steady weekly demand is. AX products are the steady best sellers; CZ products sell little and erratically. The limits are on the rules page."
        primaryAction={run}
      />
      <DataTable
        {...screen.tableProps}
        columns={classColumns}
        getRowId={(row) => row.variant.id}
        caption="Assortment classes"
        exportName="assortment-classes"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search products",
            }}
            filters={[
              {
                key: "branchId",
                label: "Branch",
                value: branchId,
                options: me.branches.map((branch) => ({ value: branch.id, label: branch.name })),
                onChange: (next) => update({ branchId: next }),
              },
              {
                key: "abc",
                label: "Value",
                value: state.filters.abc ?? "",
                options: [
                  { value: "", label: "A, B and C" },
                  ...ABC_CLASSES.map((abc) => ({ value: abc, label: `${abc} only` })),
                ],
                onChange: (abc) => update({ abc }),
              },
              {
                key: "xyz",
                label: "Steadiness",
                value: state.filters.xyz ?? "",
                options: [
                  { value: "", label: "X, Y and Z" },
                  ...XYZ_CLASSES.map((xyz) => ({ value: xyz, label: `${xyz} only` })),
                ],
                onChange: (xyz) => update({ xyz }),
              },
              {
                key: "action",
                label: "Suggestion",
                value: state.filters.action ?? "",
                options: [
                  { value: "", label: "Every suggestion" },
                  ...ASSORTMENT_ACTIONS.map((action) => ({
                    value: action,
                    label: ASSORTMENT_ACTION_LABELS[action],
                  })),
                ],
                onChange: (action) => update({ action }),
              },
              {
                key: "categoryId",
                label: "Category",
                value: state.filters.categoryId ?? "",
                options: [
                  { value: "", label: "Every category" },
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
        renderCard={(row) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <Link
                href={`/inventory/stock/${row.variant.id}`}
                className="font-medium underline-offset-2 hover:underline"
              >
                {row.variant.name}
              </Link>
              <span className="font-mono font-semibold">
                {row.abc}
                {row.xyz}
              </span>
            </div>
            <span className="text-sm text-muted-foreground">
              <Money value={paisa(row.salesPaisa)} /> · sold {qty(row.qtyMilli)}
            </span>
            <span className="flex flex-wrap items-center gap-2 text-sm">
              <ActionBadge row={row} />
              <span className="text-muted-foreground">{row.reason}</span>
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Layers}
            title={screen.filtered ? "No products match" : "Not classified yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Products are classified each week from their sales. Reclassify now to see them today."
            }
            action={screen.filtered ? undefined : run}
          />
        }
      />
    </>
  );
}

const affinityColumns: ColumnDef<AffinityPairDto>[] = [
  {
    id: "product",
    header: "Product",
    cell: ({ row }) => <span className="font-medium">{row.original.product.name}</span>,
    meta: { label: "Product", csv: (row) => row.product.name },
  },
  {
    id: "related",
    header: "Bought with",
    cell: ({ row }) => row.original.related.name,
    meta: { label: "Bought with", csv: (row) => row.related.name },
  },
  {
    id: "pairs",
    header: "Bills with both",
    cell: ({ row }) => row.original.pairCount.toLocaleString("en-US"),
    meta: {
      label: "Bills with both",
      sortField: "pairs",
      align: "right",
      csv: (row) => String(row.pairCount),
    },
  },
  {
    id: "confidence",
    header: "Of its bills",
    cell: ({ row }) => formatPercent(row.original.confidenceBp),
    meta: {
      label: "Of its bills",
      sortField: "confidence",
      align: "right",
      lowPriority: true,
      csv: (row) => formatPercent(row.confidenceBp),
    },
  },
  {
    id: "lift",
    header: "Against chance",
    cell: ({ row }) => liftText(row.original.liftBp),
    meta: {
      label: "Against chance",
      sortField: "lift",
      align: "right",
      csv: (row) => liftText(row.liftBp),
    },
  },
];

/** BIZ-05: products bought on the same bill more often than chance (cross-sell, placement). */
export function AffinityList() {
  const [picked, setPicked] = useState<CatalogSearchResultDto | null>(null);
  const screen = useListScreen<AffinityPairDto>({
    screen: "analytics.affinity",
    path: `${FORECASTING}/affinity`,
    queryKey: (query) => forecastKeys.affinity(query),
    sort: "-lift",
    filters: { productId: "", minLiftBp: "", minPairs: "" },
  });
  const { state, update } = screen;
  const productId = state.filters.productId ?? "";
  const productName =
    picked?.productName ??
    screen.result.data?.data.find((row) => row.product.id === productId)?.product.name ??
    "one product";
  return (
    <>
      <PageHeader
        title="Bought together"
        description="Pairs of products that turn up on the same bill more often than chance, from the last weeks of sales: place them near each other, bundle them, or suggest one with the other."
      />
      <div className="mb-4 flex flex-col gap-1.5 sm:max-w-md">
        <label htmlFor="affinity-product" className="text-sm font-medium">
          Product
        </label>
        <EntityPicker<CatalogSearchResultDto>
          id="affinity-product"
          value={picked}
          onChange={(item) => {
            setPicked(item);
            update({ productId: item?.productId ?? "" });
          }}
          search={searchCatalog}
          onScan={async (code) => (await searchCatalog(code))[0] ?? null}
          getKey={(item) => item.variantId}
          renderOption={(item) => (
            <span className="flex min-w-0 flex-col">
              <span className="truncate">{item.productName}</span>
              <span className="font-mono text-xs text-muted-foreground">{item.sku}</span>
            </span>
          )}
          renderValue={(item) => item.productName}
          placeholder="Every product: search by name or SKU, or scan"
          queryKey={["catalog", "search"]}
        />
        {productId !== "" ? (
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            Pairs with {productName}
            <Button
              variant="link"
              size="sm"
              className="h-auto p-0"
              onClick={() => {
                setPicked(null);
                update({ productId: "" });
              }}
            >
              Show every product
            </Button>
          </p>
        ) : null}
      </div>
      <DataTable
        {...screen.tableProps}
        columns={affinityColumns}
        getRowId={(row) => `${row.product.id}:${row.related.id}`}
        caption="Bought together"
        exportName="bought-together"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "minLiftBp",
                label: "Against chance",
                value: state.filters.minLiftBp ?? "",
                options: LIFT_CHOICES,
                onChange: (minLiftBp) => update({ minLiftBp }),
              },
              {
                key: "minPairs",
                label: "Bills with both",
                value: state.filters.minPairs ?? "",
                options: PAIR_CHOICES,
                onChange: (minPairs) => update({ minPairs }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={() => {
              setPicked(null);
              screen.clearFilters();
            }}
            extra={screen.savedViews}
          />
        }
        renderCard={(row) => (
          <div className="flex flex-col gap-1">
            <span className="font-medium">
              {row.product.name} + {row.related.name}
            </span>
            <span className="text-sm text-muted-foreground">
              {row.pairCount.toLocaleString("en-US")} bills · {liftText(row.liftBp)} chance ·{" "}
              {formatPercent(row.confidenceBp)} of its bills
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={ShoppingBasket}
            title={screen.filtered ? "No pairs match" : "No pairs yet"}
            description={
              screen.filtered
                ? "Try a lower threshold or another product."
                : "Pairs are worked out each week from bills with two or more products."
            }
          />
        }
      />
    </>
  );
}
