"use client";

import { EXPIRY_STATES, type ScaleDto } from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { Weight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { useSession } from "@/features/auth/session";
import { useAllBranches } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { formatDate } from "@/lib/format";
import { EXPIRY_STATE, expiryText } from "./model";
import { capacityText, complianceKeys, ExpiryBadge, scaleRoute } from "./registers-parts";

const scaleColumns: ColumnDef<ScaleDto>[] = [
  {
    id: "serialNo",
    header: "Scale",
    cell: ({ row }) => (
      <Link href={scaleRoute(row.original.id)} className="flex min-w-32 flex-col hover:underline">
        <span className="font-mono font-medium">{row.original.serialNo}</span>
        <span className="text-xs text-muted-foreground">
          {[row.original.make, row.original.model].filter(Boolean).join(" ") || "—"}
        </span>
      </Link>
    ),
    meta: { label: "Scale", sortField: "serialNo", csv: (row) => row.serialNo },
  },
  {
    id: "branch",
    header: "Site",
    cell: ({ row }) =>
      `${row.original.branch.code}${row.original.location ? ` · ${row.original.location}` : ""}`,
    meta: { label: "Site", csv: (row) => row.branch.code },
  },
  {
    id: "capacity",
    header: "Up to",
    cell: ({ row }) => capacityText(row.original.capacityMilli),
    meta: { label: "Up to", lowPriority: true, csv: (row) => capacityText(row.capacityMilli) },
  },
  {
    id: "expiresOn",
    header: "Verification",
    cell: ({ row }) => expiryText(row.original.expiresOn, row.original.daysToExpiry, formatDate),
    meta: { label: "Verification", sortField: "expiresOn", csv: (row) => row.expiresOn },
  },
  {
    id: "state",
    header: "State",
    cell: ({ row }) =>
      row.original.isActive ? (
        <ExpiryBadge state={row.original.state} />
      ) : (
        <Badge tone="neutral">Retired</Badge>
      ),
    meta: { label: "State", csv: (row) => EXPIRY_STATE[row.state].label },
  },
];

/** CMP-03: every weighing scale, with its BSTI verification and when it lapses. */
export function ScalesList() {
  const router = useRouter();
  const { can } = useSession();
  const branches = useAllBranches("active");
  const screen = useListScreen<ScaleDto>({
    screen: "compliance.scales",
    path: "/compliance/scales",
    queryKey: (query) => complianceKeys.list("scales", query),
    sort: "expiresOn",
    filters: { state: "", branchId: "", active: "true" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Weighing scales"
        description="Each scale that weighs goods for sale must carry a current BSTI weights-and-measures verification. A renewal task opens before it lapses."
        actions={
          can("compliance.manage")
            ? [
                {
                  label: "Add a scale",
                  icon: Weight,
                  onSelect: () => router.push("/compliance/scales/new"),
                },
              ]
            : []
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={scaleColumns}
        getRowId={(row) => row.id}
        onOpen={(row) => router.push(scaleRoute(row.id))}
        caption="Weighing scales"
        exportName="scales"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "state",
                label: "State",
                value: state.filters.state ?? "",
                options: [
                  { value: "", label: "Any state" },
                  ...EXPIRY_STATES.filter((value) => value !== "no_expiry").map((value) => ({
                    value,
                    label: EXPIRY_STATE[value].label,
                  })),
                ],
                onChange: (value) => update({ state: value }),
              },
              {
                key: "branchId",
                label: "Site",
                value: state.filters.branchId ?? "",
                options: [
                  { value: "", label: "Every site" },
                  ...(branches.data ?? []).map((branch) => ({
                    value: branch.id,
                    label: `${branch.code} · ${branch.name}`,
                  })),
                ],
                onChange: (branchId) => update({ branchId }),
              },
              {
                key: "active",
                label: "Show",
                value: state.filters.active ?? "true",
                options: [
                  { value: "true", label: "In use" },
                  { value: "false", label: "Retired" },
                  { value: "all", label: "In use or retired" },
                ],
                onChange: (active) => update({ active }),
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
              <span className="font-mono font-medium">{row.serialNo}</span>
              {row.isActive ? (
                <ExpiryBadge state={row.state} />
              ) : (
                <Badge tone="neutral">Retired</Badge>
              )}
            </div>
            <span className="text-sm">
              {row.branch.code}
              {row.location ? ` · ${row.location}` : ""}
            </span>
            <span className="text-sm text-muted-foreground">
              {expiryText(row.expiresOn, row.daysToExpiry, formatDate)}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Weight}
            title={screen.filtered ? "No scales match" : "No scales recorded"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Add each counter, produce and receiving scale with its verification."
            }
          />
        }
      />
    </>
  );
}
