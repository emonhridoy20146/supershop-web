"use client";

import {
  ALLOCATION_PLAN_STATUSES,
  formatQty,
  milliQty,
  type AllocationPlanDto,
} from "@supershop/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Plus, Split } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/session";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { purchasingKeys } from "./api";
import { ALLOCATION_PLANS, ALLOCATION_STATUS_STYLE, allocationHref } from "./otb-model";

/** PUR-15 (D-194): splitting a delivery between branches, released as transfers. */

export const allocationKeys = {
  list: (query: unknown) => ["purchasing", "allocations", "list", query] as const,
  one: (id: string) => ["purchasing", "allocations", "one", id] as const,
};

/** A write on an allocation plan; refreshes purchasing (and the transfers it makes). */
export function useAllocationMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { method: "post" | "patch"; path: string; body: unknown }) =>
      input.method === "post"
        ? api.post<AllocationPlanDto>(input.path, input.body)
        : api.patch<AllocationPlanDto>(input.path, input.body),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: purchasingKeys.all });
      await queryClient.invalidateQueries({ queryKey: ["inventory"] });
    },
  });
}

function totalText(plan: AllocationPlanDto): string {
  return formatQty(milliQty(plan.totalQtyMilli));
}

const columns: ColumnDef<AllocationPlanDto>[] = [
  {
    id: "created",
    header: "Planned",
    cell: ({ row }) => (
      <Link href={allocationHref(row.original.id)} className="font-medium underline">
        {formatDateTime(row.original.createdAt)}
      </Link>
    ),
    meta: { label: "Planned", sortField: "createdAt", csv: (plan) => plan.createdAt },
  },
  {
    id: "source",
    header: "From",
    cell: ({ row }) => row.original.sourceBranch.name,
    meta: { label: "From", csv: (plan) => plan.sourceBranch.name },
  },
  {
    id: "lines",
    header: "Lines",
    cell: ({ row }) => row.original.lineCount,
    meta: { label: "Lines", align: "right", csv: (plan) => plan.lineCount },
  },
  {
    id: "qty",
    header: "Quantity",
    cell: ({ row }) => totalText(row.original),
    meta: { label: "Quantity", align: "right", lowPriority: true, csv: totalText },
  },
  {
    id: "by",
    header: "By",
    cell: ({ row }) => row.original.createdBy.name,
    meta: { label: "By", lowPriority: true, csv: (plan) => plan.createdBy.name },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => {
      const style = ALLOCATION_STATUS_STYLE[row.original.status];
      return <StatusBadge status={style.status} label={style.label} />;
    },
    meta: { label: "Status", csv: (plan) => ALLOCATION_STATUS_STYLE[plan.status].label },
  },
];

export function AllocationPlansList() {
  const { can, me } = useSession();
  const router = useRouter();
  const screen = useListScreen<AllocationPlanDto>({
    screen: "purchasing.allocations",
    path: "/allocation-plans",
    queryKey: (query) => allocationKeys.list(query),
    sort: "-createdAt",
    filters: { status: "draft", sourceBranchId: "" },
  });
  const { state, update } = screen;
  const add = can("allocation.manage") ? (
    <Button asChild>
      <Link href={`${ALLOCATION_PLANS}/new`}>
        <Plus aria-hidden />
        New plan
      </Link>
    </Button>
  ) : undefined;
  return (
    <>
      <PageHeader
        title="Allocation plans"
        description="Split goods held at one branch between the others, by hand or by what each sold. Releasing a plan makes one transfer per branch."
        primaryAction={add}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(plan) => plan.id}
        onOpen={(plan) => router.push(allocationHref(plan.id))}
        caption="Allocation plans"
        exportName="allocation-plans"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "",
                options: [
                  ...ALLOCATION_PLAN_STATUSES.map((status) => ({
                    value: status,
                    label: ALLOCATION_STATUS_STYLE[status].label,
                  })),
                  { value: "", label: "Any status" },
                ],
                onChange: (status) => update({ status }),
              },
              {
                key: "sourceBranchId",
                label: "From",
                value: state.filters.sourceBranchId ?? "",
                options: [
                  ...me.branches.map((branch) => ({ value: branch.id, label: branch.name })),
                  { value: "", label: "Any branch" },
                ],
                onChange: (sourceBranchId) => update({ sourceBranchId }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(plan) => {
          const style = ALLOCATION_STATUS_STYLE[plan.status];
          return (
            <div className="flex flex-col gap-1">
              <div className="flex items-start justify-between gap-2">
                <span className="min-w-0 font-medium">{formatDateTime(plan.createdAt)}</span>
                <StatusBadge status={style.status} label={style.label} />
              </div>
              <span className="text-sm text-muted-foreground">
                From {plan.sourceBranch.name} · {plan.lineCount} lines · {totalText(plan)}
              </span>
            </div>
          );
        }}
        empty={
          <EmptyState
            icon={Split}
            title={screen.filtered ? "No plans match" : "No allocation plans yet"}
            description={
              screen.filtered
                ? "Try another status or branch, or clear the filters."
                : "Plan how goods received at one branch go out to the others; each branch gets a transfer when the plan is released."
            }
            action={screen.filtered ? undefined : add}
          />
        }
      />
    </>
  );
}
