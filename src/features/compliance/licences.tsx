"use client";

import {
  EXPIRY_STATES,
  LICENCE_KIND_LABELS,
  LICENCE_KINDS,
  type LicenceDto,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { FilePlus2, ScrollText } from "lucide-react";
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
import { EXPIRY_STATE, expiryText, licenceScope } from "./model";
import { complianceKeys, ExpiryBadge, licenceRoute } from "./registers-parts";

const licenceColumns: ColumnDef<LicenceDto>[] = [
  {
    id: "title",
    header: "Licence",
    cell: ({ row }) => (
      <Link href={licenceRoute(row.original.id)} className="flex min-w-40 flex-col hover:underline">
        <span className="font-medium">{row.original.title}</span>
        <span className="text-xs text-muted-foreground">
          {LICENCE_KIND_LABELS[row.original.kind]} ·{" "}
          <span className="font-mono">{row.original.number}</span>
        </span>
      </Link>
    ),
    meta: { label: "Licence", sortField: "kind", csv: (row) => row.title },
  },
  {
    id: "scope",
    header: "For",
    cell: ({ row }) => licenceScope(row.original),
    meta: { label: "For", csv: (row) => licenceScope(row) },
  },
  {
    id: "expiresOn",
    header: "Expires",
    cell: ({ row }) => expiryText(row.original.expiresOn, row.original.daysToExpiry, formatDate),
    meta: { label: "Expires", sortField: "expiresOn", csv: (row) => row.expiresOn ?? "" },
  },
  {
    id: "state",
    header: "State",
    cell: ({ row }) =>
      row.original.isActive ? (
        <ExpiryBadge state={row.original.state} />
      ) : (
        <Badge tone="neutral">{row.original.renewedById ? "Renewed" : "Inactive"}</Badge>
      ),
    meta: { label: "State", csv: (row) => EXPIRY_STATE[row.state].label },
  },
];

/** CMP-01: every licence and permit, company-wide and per site, with its expiry. */
export function LicencesList() {
  const router = useRouter();
  const { can } = useSession();
  const branches = useAllBranches("active");
  const screen = useListScreen<LicenceDto>({
    screen: "compliance.licences",
    path: "/compliance/licences",
    queryKey: (query) => complianceKeys.list("licences", query),
    sort: "expiresOn",
    filters: { kind: "", state: "", branchId: "", active: "true" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Licences"
        description="Trade, fire, BFSA, BSTI, DBID and other licences for the company and each site. A renewal task opens before each one expires."
        actions={
          can("compliance.manage")
            ? [
                {
                  label: "Add a licence",
                  icon: FilePlus2,
                  onSelect: () => router.push("/compliance/licences/new"),
                },
              ]
            : []
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={licenceColumns}
        getRowId={(row) => row.id}
        onOpen={(row) => router.push(licenceRoute(row.id))}
        caption="Licences"
        exportName="licences"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "kind",
                label: "Kind",
                value: state.filters.kind ?? "",
                options: [
                  { value: "", label: "Any kind" },
                  ...LICENCE_KINDS.map((kind) => ({
                    value: kind,
                    label: LICENCE_KIND_LABELS[kind],
                  })),
                ],
                onChange: (kind) => update({ kind }),
              },
              {
                key: "state",
                label: "State",
                value: state.filters.state ?? "",
                options: [
                  { value: "", label: "Any state" },
                  ...EXPIRY_STATES.map((value) => ({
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
                  { value: "", label: "Every site and the company" },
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
                  { value: "true", label: "Current" },
                  { value: "false", label: "Renewed or inactive" },
                  { value: "all", label: "Current or not" },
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
              <span className="font-medium">{row.title}</span>
              {row.isActive ? (
                <ExpiryBadge state={row.state} />
              ) : (
                <Badge tone="neutral">Inactive</Badge>
              )}
            </div>
            <span className="text-sm">{licenceScope(row)}</span>
            <span className="text-sm text-muted-foreground">
              {expiryText(row.expiresOn, row.daysToExpiry, formatDate)}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={ScrollText}
            title={screen.filtered ? "No licences match" : "No licences recorded"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Add the trade licence and the other permits for the company and each site."
            }
          />
        }
      />
    </>
  );
}
