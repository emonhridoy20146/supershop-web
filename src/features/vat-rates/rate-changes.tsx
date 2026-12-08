"use client";

import { VAT_RATE_CHANGE_STATUSES, type VatRateChangeDto } from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { Percent } from "lucide-react";
import Link from "next/link";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { useListScreen } from "@/features/settings/list-screen";
import { formatDateTime } from "@/lib/format";
import { useHeldSlots, vatRateKeys } from "./api";
import { VatRequestActions } from "./request-actions";
import { RequestStatusBadge } from "./status";
import {
  fromText,
  outcomeText,
  REQUEST_STATUS_LABELS,
  toText,
  VAT_RATE_CHANGES,
} from "./vat-rate-model";

/** AUTH-16 (D-189): requests to change a product's VAT rate, and their two approvals. */

function ProductCell({ change }: { change: VatRateChangeDto }) {
  return (
    <Link
      href={`/products/${change.product.id}`}
      className="font-medium underline-offset-4 hover:underline"
      onClick={(event) => event.stopPropagation()}
    >
      {change.product.name}
    </Link>
  );
}

function ChangeCell({ change }: { change: VatRateChangeDto }) {
  return (
    <Link
      href={`${VAT_RATE_CHANGES}/${change.id}`}
      aria-label={`Open the request for ${change.product.name}`}
      className="whitespace-nowrap tabular-nums underline-offset-4 hover:underline"
      onClick={(event) => event.stopPropagation()}
    >
      {fromText(change)} → <span className="font-medium">{toText(change)}</span>
    </Link>
  );
}

const columns: ColumnDef<VatRateChangeDto>[] = [
  {
    id: "product",
    header: "Product",
    cell: ({ row }) => <ProductCell change={row.original} />,
    meta: { label: "Product", csv: (change) => change.product.name },
  },
  {
    id: "change",
    header: "Change",
    cell: ({ row }) => <ChangeCell change={row.original} />,
    meta: { label: "Change", csv: (change) => `${fromText(change)} -> ${toText(change)}` },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => (
      <span className="flex flex-col items-start gap-1">
        <RequestStatusBadge status={row.original.status} />
        <span className="text-xs text-muted-foreground">{outcomeText(row.original)}</span>
      </span>
    ),
    meta: { label: "Status", csv: (change) => REQUEST_STATUS_LABELS[change.status] },
  },
  {
    id: "asked",
    header: "Asked",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <span className="whitespace-nowrap tabular-nums">
          {formatDateTime(row.original.createdAt)}
        </span>
        <span className="text-xs text-muted-foreground">{row.original.createdBy?.name ?? ""}</span>
      </span>
    ),
    meta: { label: "Asked", sortField: "createdAt", csv: (change) => change.createdAt },
  },
  {
    id: "actions",
    header: () => <span className="sr-only">Actions</span>,
    cell: ({ row }) => <VatRequestActions change={row.original} compact />,
    meta: { label: "Actions" },
  },
];

export function VatRateChangesList() {
  const held = useHeldSlots();
  const screen = useListScreen<VatRateChangeDto>({
    screen: "vat.rate-changes",
    path: "/vat-rate-changes",
    queryKey: (query) => vatRateKeys.list(query),
    sort: "-createdAt",
    filters: { status: "", from: "", to: "" },
  });
  const { state, update } = screen;
  const waitingOnly = state.filters.status === "pending";
  return (
    <>
      <PageHeader
        title="VAT rate changes"
        description="A product's VAT rate or exemption changes only when a VAT officer and a finance head approve — two different people, neither the one who asked."
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(change) => change.id}
        caption="VAT rate changes"
        exportName="vat-rate-changes"
        toolbar={
          <FilterBar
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
                  ...VAT_RATE_CHANGE_STATUSES.map((value) => ({
                    value,
                    label: REQUEST_STATUS_LABELS[value],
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
        renderCard={(change) => (
          <div className="flex flex-col gap-2">
            <div className="flex items-start justify-between gap-2">
              <ProductCell change={change} />
              <RequestStatusBadge status={change.status} />
            </div>
            <span className="text-sm">
              <ChangeCell change={change} />
            </span>
            <span className="text-sm text-muted-foreground">
              {formatDateTime(change.createdAt)}
              {change.createdBy ? ` · ${change.createdBy.name}` : ""} · {outcomeText(change)}
            </span>
            <VatRequestActions change={change} compact />
          </div>
        )}
        empty={
          <EmptyState
            icon={Percent}
            title={
              waitingOnly
                ? "Nothing waits for approval"
                : screen.filtered
                  ? "No requests match"
                  : "No VAT rate changes yet"
            }
            description={
              waitingOnly
                ? held.vat || held.finance
                  ? "Every VAT rate change has been decided."
                  : "No VAT rate change is waiting."
                : screen.filtered
                  ? "Try another status or date, or clear the filters."
                  : "Ask for one from a product's Details tab: “Request VAT change”."
            }
          />
        }
      />
    </>
  );
}
