"use client";

import {
  paisa,
  SUPPLIER_CLAIM_STATUSES,
  SUPPLIER_CLAIM_TYPES,
  type SupplierClaimDto,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { FileWarning, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/session";
import { useListScreen } from "@/features/settings/list-screen";
import { formatDate } from "@/lib/format";
import { procurementKeys } from "./api";
import { CLAIM_STATUS, CLAIM_TYPE_LABELS } from "./trade-model";

const route = (id: string) => `/purchasing/claims/${id}`;

/** SRM-05: claims on suppliers for damaged, expired or short goods and price differences. */
export function ClaimsList() {
  const { can } = useSession();
  const router = useRouter();
  const screen = useListScreen<SupplierClaimDto>({
    screen: "purchasing.claims",
    path: "/supplier-claims",
    queryKey: (query) => procurementKeys.trade("claims", query),
    sort: "-raisedAt",
    filters: { status: "", type: "" },
  });
  const { state, update } = screen;
  const columns: ColumnDef<SupplierClaimDto>[] = [
    {
      id: "number",
      header: "Number",
      cell: ({ row }) => (
        <Link href={route(row.original.id)} className="font-mono font-medium hover:underline">
          {row.original.number}
        </Link>
      ),
      meta: { label: "Number", sortField: "number", csv: (entry) => entry.number },
    },
    {
      id: "raisedAt",
      header: "Raised",
      cell: ({ row }) => formatDate(row.original.raisedAt),
      meta: { label: "Raised", sortField: "raisedAt", csv: (entry) => entry.raisedAt },
    },
    {
      id: "supplier",
      header: "Supplier",
      cell: ({ row }) => row.original.supplier.name,
      meta: { label: "Supplier", csv: (entry) => entry.supplier.name },
    },
    {
      id: "type",
      header: "Kind",
      cell: ({ row }) => CLAIM_TYPE_LABELS[row.original.type],
      meta: { label: "Kind", csv: (entry) => CLAIM_TYPE_LABELS[entry.type] },
    },
    {
      id: "branch",
      header: "Branch",
      cell: ({ row }) => row.original.branch.name,
      meta: { label: "Branch", lowPriority: true, csv: (entry) => entry.branch.name },
    },
    {
      id: "amount",
      header: "Claimed",
      cell: ({ row }) => <Money value={paisa(row.original.amountPaisa)} />,
      meta: { label: "Claimed", align: "right", csv: (entry) => entry.amountPaisa / 100 },
    },
    {
      id: "accepted",
      header: "Accepted",
      cell: ({ row }) =>
        row.original.acceptedPaisa === null ? (
          "—"
        ) : (
          <Money value={paisa(row.original.acceptedPaisa)} />
        ),
      meta: {
        label: "Accepted",
        align: "right",
        lowPriority: true,
        csv: (entry) => (entry.acceptedPaisa === null ? "" : entry.acceptedPaisa / 100),
      },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => {
        const style = CLAIM_STATUS[row.original.status];
        return <StatusBadge status={style.status} label={style.label} />;
      },
      meta: { label: "Status", csv: (entry) => CLAIM_STATUS[entry.status].label },
    },
  ];
  return (
    <>
      <PageHeader
        title="Supplier claims"
        description="Damaged, expired or short goods and price differences, claimed from the supplier, decided and recovered with a debit note."
        primaryAction={
          can("claim.manage") ? (
            <Button asChild>
              <Link href="/purchasing/claims/new">
                <Plus aria-hidden />
                New claim
              </Link>
            </Button>
          ) : undefined
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(entry) => entry.id}
        onOpen={(entry) => router.push(route(entry.id))}
        caption="Supplier claims"
        exportName="supplier-claims"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search number",
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status || "any",
                options: [
                  { value: "any", label: "Any status" },
                  ...SUPPLIER_CLAIM_STATUSES.map((value) => ({
                    value,
                    label: CLAIM_STATUS[value].label,
                  })),
                ],
                onChange: (value) => update({ status: value === "any" ? "" : value }),
              },
              {
                key: "type",
                label: "Kind",
                value: state.filters.type || "any",
                options: [
                  { value: "any", label: "Any kind" },
                  ...SUPPLIER_CLAIM_TYPES.map((value) => ({
                    value,
                    label: CLAIM_TYPE_LABELS[value],
                  })),
                ],
                onChange: (value) => update({ type: value === "any" ? "" : value }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(entry) => {
          const style = CLAIM_STATUS[entry.status];
          return (
            <div className="flex flex-col gap-1">
              <div className="flex items-start justify-between gap-2">
                <span className="font-mono font-medium">{entry.number}</span>
                <StatusBadge status={style.status} label={style.label} />
              </div>
              <span className="text-sm">
                {entry.supplier.name} · {CLAIM_TYPE_LABELS[entry.type]}
              </span>
              <span className="text-sm text-muted-foreground">
                {formatDate(entry.raisedAt)} · claimed <Money value={paisa(entry.amountPaisa)} />
              </span>
            </div>
          );
        }}
        empty={
          <EmptyState
            icon={FileWarning}
            title={screen.filtered ? "No claims match" : "No supplier claims"}
            description="Raise a claim when goods arrive damaged, expired or short, or were billed above the agreed price."
          />
        }
      />
    </>
  );
}
