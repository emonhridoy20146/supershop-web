"use client";

import { paisa, type SupplierListItemDto } from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { Ban, Plus, RotateCcw, Truck } from "lucide-react";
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
import { STATUS_FILTER_OPTIONS } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { formatPhone } from "@/lib/format";
import { queryKeys } from "@/lib/query";
import { useSupplierMutation } from "./api";

export function termsLabel(days: number): string {
  return days === 0 ? "Cash on delivery" : `${days} day${days === 1 ? "" : "s"} credit`;
}

function columnsFor(showBalance: boolean): ColumnDef<SupplierListItemDto>[] {
  return [
    {
      id: "code",
      header: "Code",
      cell: ({ row }) => <span className="font-mono font-medium">{row.original.code}</span>,
      meta: { label: "Code", sortField: "code", csv: (supplier) => supplier.code },
    },
    {
      id: "name",
      header: "Supplier",
      cell: ({ row }) => (
        <div className="flex min-w-0 flex-col">
          <Link href={`/suppliers/${row.original.id}`} className="font-medium hover:underline">
            {row.original.name}
          </Link>
          {row.original.contactPerson ? (
            <span className="truncate text-xs text-muted-foreground">
              {row.original.contactPerson}
            </span>
          ) : null}
        </div>
      ),
      meta: { label: "Supplier", sortField: "name", csv: (supplier) => supplier.name },
    },
    {
      id: "phone",
      header: "Phone",
      cell: ({ row }) => (row.original.phone ? formatPhone(row.original.phone) : "—"),
      meta: { label: "Phone", lowPriority: true, csv: (supplier) => supplier.phone ?? "" },
    },
    {
      id: "terms",
      header: "Payment terms",
      cell: ({ row }) => termsLabel(row.original.paymentTermsDays),
      meta: {
        label: "Payment terms",
        lowPriority: true,
        csv: (supplier) => supplier.paymentTermsDays,
      },
    },
    ...(showBalance
      ? ([
          {
            id: "balance",
            header: "We owe",
            cell: ({ row }) =>
              row.original.balancePaisa === undefined ? (
                "—"
              ) : (
                <Money value={paisa(row.original.balancePaisa)} />
              ),
            meta: {
              label: "We owe",
              align: "right",
              // CSV carries the exact integer paisa so a spreadsheet never rounds it.
              csv: (supplier) => supplier.balancePaisa ?? "",
            },
          },
        ] satisfies ColumnDef<SupplierListItemDto>[])
      : []),
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => <StatusBadge status={row.original.isActive ? "active" : "inactive"} />,
      meta: { label: "Status", csv: (supplier) => (supplier.isActive ? "Active" : "Inactive") },
    },
  ];
}

/** PUR-01: every supplier, with what is owed (for those who may see it), filters and export. */
export function SuppliersList() {
  const router = useRouter();
  const { can } = useSession();
  const mutation = useSupplierMutation();
  const screen = useListScreen<SupplierListItemDto>({
    screen: "suppliers",
    path: "/suppliers",
    queryKey: queryKeys.suppliers,
    sort: "name",
    filters: { status: "active" },
  });
  const { state, update } = screen;
  const canManage = can("supplier.manage");
  const showBalance = can("supplier_payment.view");
  const label = (supplier: SupplierListItemDto) => `${supplier.code} ${supplier.name}`;

  const addButton = canManage ? (
    <Button asChild>
      <Link href="/suppliers/new">
        <Plus aria-hidden />
        Add supplier
      </Link>
    </Button>
  ) : undefined;

  return (
    <>
      <PageHeader
        title="Suppliers"
        description="Who you buy from, their terms, payout accounts and what you owe them."
        primaryAction={addButton}
      />
      <DataTable
        {...screen.tableProps}
        columns={columnsFor(showBalance)}
        getRowId={(supplier) => supplier.id}
        onOpen={(supplier) => router.push(`/suppliers/${supplier.id}`)}
        caption="Suppliers"
        exportName="suppliers"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search code, name or phone",
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "active",
                options: STATUS_FILTER_OPTIONS,
                onChange: (status) => update({ status }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(supplier) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 font-medium">
                <span className="font-mono">{supplier.code}</span> · {supplier.name}
              </span>
              <StatusBadge status={supplier.isActive ? "active" : "inactive"} />
            </div>
            <span className="text-sm text-muted-foreground">
              {termsLabel(supplier.paymentTermsDays)}
              {supplier.phone ? ` · ${formatPhone(supplier.phone)}` : ""}
            </span>
            {supplier.balancePaisa !== undefined ? (
              <span className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">We owe</span>
                <Money value={paisa(supplier.balancePaisa)} className="font-medium" />
              </span>
            ) : null}
          </div>
        )}
        empty={
          screen.filtered ? (
            <EmptyState
              icon={Truck}
              title="No suppliers match"
              description="Try another search or clear the filters."
              action={
                <Button variant="outline" onClick={screen.clearFilters}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={Truck}
              title="No suppliers yet"
              description="Add the companies and wholesalers you buy from before raising purchase orders."
              action={addButton}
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
                  appliesTo: (supplier) => supplier.isActive,
                  describe: label,
                  run: (supplier, reason) =>
                    mutation.mutateAsync({ id: supplier.id, action: "deactivate", reason }),
                },
                {
                  label: "Reactivate",
                  icon: RotateCcw,
                  appliesTo: (supplier) => !supplier.isActive,
                  describe: label,
                  run: (supplier) => mutation.mutateAsync({ id: supplier.id, action: "activate" }),
                },
              ]
            : undefined
        }
      />
    </>
  );
}
