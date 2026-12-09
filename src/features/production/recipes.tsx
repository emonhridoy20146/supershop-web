"use client";

import { RECIPE_STATUS_LABELS, RECIPE_STATUSES, type RecipeDto } from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { ChefHat, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { useSession } from "@/features/auth/session";
import { useListScreen } from "@/features/settings/list-screen";
import { qtyText, variantName } from "./model";
import { productionKeys, recipeRoute, RecipeStatusBadge } from "./recipe-parts";

const recipeColumns: ColumnDef<RecipeDto>[] = [
  {
    id: "code",
    header: "Recipe",
    cell: ({ row }) => (
      <Link href={recipeRoute(row.original.id)} className="flex min-w-40 flex-col hover:underline">
        <span className="font-medium">
          {row.original.code} · {row.original.name}
        </span>
        <span className="text-xs text-muted-foreground">
          Makes {variantName(row.original.outputVariant)}
        </span>
      </Link>
    ),
    meta: { label: "Recipe", sortField: "code", csv: (row) => `${row.code} ${row.name}` },
  },
  {
    id: "batch",
    header: "One batch",
    cell: ({ row }) =>
      qtyText(row.original.batchOutputQtyMilli, row.original.outputVariant.unitCode),
    meta: {
      label: "One batch",
      align: "right",
      csv: (row) => qtyText(row.batchOutputQtyMilli, row.outputVariant.unitCode),
    },
  },
  {
    id: "items",
    header: "Ingredients",
    cell: ({ row }) => row.original.items.length,
    meta: {
      label: "Ingredients",
      align: "right",
      lowPriority: true,
      csv: (row) => row.items.length,
    },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <RecipeStatusBadge recipe={row.original} />,
    meta: { label: "Status", csv: (row) => `${RECIPE_STATUS_LABELS[row.status]} v${row.version}` },
  },
];

/** PRD-01: the bills of materials for the bakery and prepared food, one active version each. */
export function RecipesList() {
  const router = useRouter();
  const { can } = useSession();
  const screen = useListScreen<RecipeDto>({
    screen: "production.recipes",
    path: "/recipes",
    queryKey: (query) => productionKeys.list("recipes", query),
    sort: "code",
    filters: { status: "" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Recipes"
        description="What goes into each batch of bread, cake or prepared food, with the expected loss. A recipe is changed by revising it: the new version replaces the old one when it is put in use."
        actions={
          can("production.manage")
            ? [
                {
                  label: "New recipe",
                  icon: Plus,
                  onSelect: () => router.push("/production/recipes/new"),
                },
              ]
            : []
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={recipeColumns}
        getRowId={(row) => row.id}
        onOpen={(row) => router.push(recipeRoute(row.id))}
        caption="Recipes"
        exportName="recipes"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "",
                options: [
                  { value: "", label: "Any status" },
                  ...RECIPE_STATUSES.map((status) => ({
                    value: status,
                    label: RECIPE_STATUS_LABELS[status],
                  })),
                ],
                onChange: (status) => update({ status }),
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
              <span className="font-medium">
                {row.code} · {row.name}
              </span>
              <RecipeStatusBadge recipe={row} />
            </div>
            <span className="text-sm text-muted-foreground">
              {qtyText(row.batchOutputQtyMilli, row.outputVariant.unitCode)} of{" "}
              {variantName(row.outputVariant)} · {row.items.length} ingredient
              {row.items.length === 1 ? "" : "s"}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={ChefHat}
            title={screen.filtered ? "No recipes match" : "No recipes yet"}
            description={
              screen.filtered
                ? "Try another status or clear the filter."
                : "Write down each item made in-house: its ingredients per batch and what a batch makes."
            }
          />
        }
      />
    </>
  );
}
