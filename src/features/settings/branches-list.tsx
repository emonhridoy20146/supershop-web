"use client";

import type { BranchDto, RegionDto } from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Ban, Plus, RotateCcw, Store } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/session";
import { api } from "@/lib/api";
import { useLegalEntities } from "./legal-entity-api";
import { formatPhone } from "@/lib/format";
import { queryKeys } from "@/lib/query";
import { useBranchAction } from "./api";
import { STATUS_FILTER_OPTIONS } from "./common";
import { useListScreen } from "./list-screen";

export function useActiveRegions() {
  return useQuery({
    queryKey: queryKeys.regions({ every: "active" }),
    queryFn: async () =>
      (
        await api.list<RegionDto>("/regions", {
          query: { status: "active", sort: "name", pageSize: 100 },
        })
      ).data,
    staleTime: 60_000,
  });
}

export function regionLabel(region: Pick<RegionDto, "path" | "name">): string {
  return region.path.length > 0 ? region.path.join(" › ") : region.name;
}

export function ClosingRuleBadge({ branch }: { branch: BranchDto }) {
  if (branch.closingRule.status === "breach") return <Badge tone="warning">Open past 8 pm</Badge>;
  if (branch.closingRule.status === "exempt")
    return <Badge tone="info">Exempt from 8 pm rule</Badge>;
  return null;
}

const columns: ColumnDef<BranchDto>[] = [
  {
    id: "code",
    header: "Code",
    cell: ({ row }) => <span className="font-mono font-medium">{row.original.code}</span>,
    meta: { label: "Code", sortField: "code", csv: (branch) => branch.code },
  },
  {
    id: "name",
    header: "Branch",
    cell: ({ row }) => (
      <div className="flex min-w-0 flex-col">
        <Link
          href={`/settings/branches/${row.original.id}`}
          className="font-medium hover:underline"
        >
          {row.original.name}
        </Link>
        {row.original.type === "warehouse" ? (
          <Badge tone="info" className="w-fit">
            Warehouse
          </Badge>
        ) : null}
        {row.original.address ? (
          <span className="truncate text-xs text-muted-foreground">{row.original.address}</span>
        ) : null}
      </div>
    ),
    meta: { label: "Branch", sortField: "name", csv: (branch) => branch.name },
  },
  {
    id: "region",
    header: "Region",
    cell: ({ row }) => row.original.region?.name ?? "—",
    meta: { label: "Region", lowPriority: true, csv: (branch) => branch.region?.name ?? "" },
  },
  {
    id: "entity",
    header: "Legal entity",
    cell: ({ row }) => row.original.legalEntity?.code ?? "—",
    meta: {
      label: "Legal entity",
      lowPriority: true,
      csv: (branch) => branch.legalEntity?.code ?? "",
    },
  },
  {
    id: "phone",
    header: "Phone",
    cell: ({ row }) => (row.original.phone ? formatPhone(row.original.phone) : "—"),
    meta: { label: "Phone", lowPriority: true, csv: (branch) => branch.phone ?? "" },
  },
  {
    id: "terminals",
    header: "Terminals",
    cell: ({ row }) => row.original.terminalCount,
    meta: { label: "Terminals", align: "right", csv: (branch) => branch.terminalCount },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => (
      <div className="flex flex-wrap gap-1">
        <StatusBadge status={row.original.isActive ? "active" : "inactive"} />
        <ClosingRuleBadge branch={row.original} />
      </div>
    ),
    meta: { label: "Status", csv: (branch) => (branch.isActive ? "Active" : "Inactive") },
  },
];

/** ORG-02: every branch, with filters, saved views, export and bulk (de)activation. */
export function BranchesList() {
  const router = useRouter();
  const { can } = useSession();
  const regions = useActiveRegions();
  const entities = useLegalEntities();
  const action = useBranchAction();
  const screen = useListScreen<BranchDto>({
    screen: "settings.branches",
    path: "/branches",
    queryKey: queryKeys.branches,
    sort: "code",
    filters: { status: "active", regionId: "", legalEntityId: "" },
  });
  const { state, update } = screen;
  const canManage = can("branch.manage");

  return (
    <>
      <PageHeader
        title="Branches"
        description="Each shop, with its opening hours, VAT details and number series."
        breadcrumbs={[{ label: "Settings", href: "/settings" }, { label: "Branches" }]}
        primaryAction={
          canManage ? (
            <Button asChild>
              <Link href="/settings/branches/new">
                <Plus aria-hidden />
                Add branch
              </Link>
            </Button>
          ) : undefined
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(branch) => branch.id}
        onOpen={(branch) => router.push(`/settings/branches/${branch.id}`)}
        caption="Branches"
        exportName="branches"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search code, name or address",
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "active",
                options: STATUS_FILTER_OPTIONS,
                onChange: (status) => update({ status }),
              },
              {
                key: "regionId",
                label: "Region",
                value: state.filters.regionId ?? "",
                options: [
                  { value: "", label: "All regions" },
                  ...(regions.data ?? []).map((region) => ({
                    value: region.id,
                    label: regionLabel(region),
                  })),
                ],
                onChange: (regionId) => update({ regionId }),
              },
              ...((entities.data?.length ?? 0) > 1
                ? [
                    {
                      key: "legalEntityId",
                      label: "Legal entity",
                      value: state.filters.legalEntityId ?? "",
                      options: [
                        { value: "", label: "Every legal entity" },
                        ...(entities.data ?? []).map((entity) => ({
                          value: entity.id,
                          label: `${entity.code} · ${entity.name}`,
                        })),
                      ],
                      onChange: (legalEntityId: string) => update({ legalEntityId }),
                    },
                  ]
                : []),
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(branch) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">
                <span className="font-mono">{branch.code}</span> · {branch.name}
              </span>
              <StatusBadge status={branch.isActive ? "active" : "inactive"} />
            </div>
            {branch.type === "warehouse" ? (
              <Badge tone="info" className="w-fit">
                Warehouse
              </Badge>
            ) : null}
            <span className="text-sm text-muted-foreground">
              {branch.terminalCount} terminal{branch.terminalCount === 1 ? "" : "s"}
              {branch.region ? ` · ${branch.region.name}` : ""}
              {branch.phone ? ` · ${formatPhone(branch.phone)}` : ""}
            </span>
            <ClosingRuleBadge branch={branch} />
          </div>
        )}
        empty={
          screen.filtered ? (
            <EmptyState
              icon={Store}
              title="No branches match"
              description="Try other filters or clear them."
              action={
                <Button variant="outline" onClick={screen.clearFilters}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={Store}
              title="No branches yet"
              description="Add your first shop to start selling."
              action={
                canManage ? (
                  <Button asChild>
                    <Link href="/settings/branches/new">Add branch</Link>
                  </Button>
                ) : undefined
              }
            />
          )
        }
        bulkActions={
          canManage
            ? [
                {
                  label: "Deactivate",
                  icon: Ban,
                  destructive: true,
                  requireReason: true,
                  appliesTo: (branch) => branch.isActive,
                  describe: (branch) => `${branch.code} ${branch.name}`,
                  run: (branch, reason) =>
                    action.mutateAsync({ id: branch.id, action: "deactivate", reason }),
                },
                {
                  label: "Reactivate",
                  icon: RotateCcw,
                  appliesTo: (branch) => !branch.isActive,
                  describe: (branch) => `${branch.code} ${branch.name}`,
                  run: (branch) => action.mutateAsync({ id: branch.id, action: "activate" }),
                },
              ]
            : undefined
        }
      />
    </>
  );
}
