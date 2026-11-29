"use client";

import { formatBdPhone, paisa, type CustomerDto } from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { Plus, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/session";
import { STATUS_FILTER_OPTIONS } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { customerKeys, useAllCustomerGroups } from "./api";

export const CREDIT_TONE = { active: "success", hold: "warning", blocked: "destructive" } as const;

const columns: ColumnDef<CustomerDto>[] = [
  {
    id: "name",
    header: "Customer",
    cell: ({ row }) => (
      <span className="flex min-w-40 flex-col">
        <Link href={`/customers/${row.original.id}`} className="font-medium hover:underline">
          {row.original.name}
        </Link>
        <span className="font-mono text-xs text-muted-foreground">{row.original.code}</span>
      </span>
    ),
    meta: { label: "Customer", sortField: "name", csv: (customer) => customer.name },
  },
  {
    id: "code",
    header: "Code",
    cell: ({ row }) => <span className="font-mono">{row.original.code}</span>,
    meta: { label: "Code", sortField: "code", lowPriority: true, csv: (customer) => customer.code },
  },
  {
    id: "phone",
    header: "Phone",
    cell: ({ row }) =>
      row.original.phone ? (
        <span className="whitespace-nowrap tabular-nums">{formatBdPhone(row.original.phone)}</span>
      ) : (
        "—"
      ),
    meta: { label: "Phone", csv: (customer) => customer.phone ?? "" },
  },
  {
    id: "group",
    header: "Group",
    cell: ({ row }) => row.original.group?.name ?? "—",
    meta: { label: "Group", lowPriority: true, csv: (customer) => customer.group?.name ?? "" },
  },
  {
    id: "points",
    header: "Points",
    cell: ({ row }) => row.original.pointsBalance.toLocaleString("en-US"),
    meta: { label: "Points", align: "right", csv: (customer) => customer.pointsBalance },
  },
  {
    id: "credit",
    header: "Owes",
    cell: ({ row }) =>
      row.original.credit ? (
        <span className="flex items-center justify-end gap-1.5">
          {row.original.credit.status !== "active" ? (
            <Badge tone={CREDIT_TONE[row.original.credit.status]}>
              {row.original.credit.status === "hold" ? "Hold" : "Blocked"}
            </Badge>
          ) : null}
          <Money value={paisa(row.original.credit.balancePaisa)} />
        </span>
      ) : (
        "—"
      ),
    meta: {
      label: "Owes",
      align: "right",
      csv: (customer) => customer.credit?.balancePaisa ?? "",
    },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <StatusBadge status={row.original.isActive ? "active" : "inactive"} />,
    meta: { label: "Status", csv: (customer) => (customer.isActive ? "Active" : "Inactive") },
  },
];

/** CUS-01: the customer list — search by name, phone or code. */
export function CustomersList() {
  const router = useRouter();
  const { can } = useSession();
  const groups = useAllCustomerGroups("all");
  const screen = useListScreen<CustomerDto>({
    screen: "customers.list",
    path: "/customers",
    queryKey: (query) => customerKeys.list(query),
    sort: "name",
    filters: { status: "active", groupId: "" },
  });
  const { state, update } = screen;
  const addButton = can("customer.create") ? (
    <Button asChild>
      <Link href="/customers/new">
        <Plus aria-hidden />
        Add customer
      </Link>
    </Button>
  ) : undefined;
  const showCredit = can("credit.view");

  return (
    <>
      <PageHeader
        title="Customers"
        description="People who buy from you: contact details, points, credit and what they bought."
        primaryAction={addButton}
      />
      <DataTable
        {...screen.tableProps}
        columns={showCredit ? columns : columns.filter((column) => column.id !== "credit")}
        getRowId={(customer) => customer.id}
        onOpen={(customer) => router.push(`/customers/${customer.id}`)}
        caption="Customers"
        exportName="customers"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search name, phone or code",
            }}
            filters={[
              {
                key: "groupId",
                label: "Group",
                value: state.filters.groupId ?? "",
                options: [
                  { value: "", label: "Any group" },
                  ...(groups.data ?? []).map((group) => ({ value: group.id, label: group.name })),
                ],
                onChange: (groupId) => update({ groupId }),
              },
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
        renderCard={(customer) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 truncate font-medium">{customer.name}</span>
              <StatusBadge status={customer.isActive ? "active" : "inactive"} />
            </div>
            <span className="flex flex-wrap justify-between gap-x-2 text-sm text-muted-foreground">
              <span>
                <span className="font-mono">{customer.code}</span>
                {customer.phone ? ` · ${formatBdPhone(customer.phone)}` : ""}
                {customer.group ? ` · ${customer.group.name}` : ""}
              </span>
              <span>{customer.pointsBalance.toLocaleString("en-US")} pts</span>
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={UserRound}
            title={screen.filtered ? "No customers match" : "No customers yet"}
            description={
              screen.filtered
                ? "Try another search or clear the filters."
                : "Customers are added here or at the till by phone number."
            }
            action={
              screen.filtered ? (
                <Button variant="outline" onClick={screen.clearFilters}>
                  Clear filters
                </Button>
              ) : (
                addButton
              )
            }
          />
        }
      />
    </>
  );
}
