"use client";

import { paisa, type PurchaseOrderListItemDto, type PurchaseOrderStatus } from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { ClipboardList, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/session";
import { useListScreen } from "@/features/settings/list-screen";
import { formatDate } from "@/lib/format";
import { purchasingKeys } from "./api";
import { orderNumber, PurchaseOrderStatusBadge, PO_STATUS } from "./purchase-order-parts";

function useColumns(): ColumnDef<PurchaseOrderListItemDto>[] {
  return [
    {
      id: "number",
      header: "Order",
      cell: ({ row }) => (
        <Link
          href={`/purchasing/orders/${row.original.id}`}
          className="font-mono font-medium hover:underline"
        >
          {orderNumber(row.original)}
        </Link>
      ),
      meta: { label: "Order", sortField: "number", csv: (order) => order.number ?? "" },
    },
    {
      id: "supplier",
      header: "Supplier",
      cell: ({ row }) => (
        <span className="flex min-w-36 flex-col">
          <span className="font-medium">{row.original.supplier.name}</span>
          <span className="font-mono text-xs text-muted-foreground">
            {row.original.supplier.code}
          </span>
        </span>
      ),
      meta: { label: "Supplier", csv: (order) => order.supplier.name },
    },
    {
      id: "branch",
      header: "Branch",
      cell: ({ row }) => <span className="font-mono">{row.original.branch.code}</span>,
      meta: { label: "Branch", lowPriority: true, csv: (order) => order.branch.code },
    },
    {
      id: "orderDate",
      header: "Ordered",
      cell: ({ row }) => (
        <span className="whitespace-nowrap tabular-nums">
          {row.original.number ? formatDate(row.original.orderDate) : "—"}
        </span>
      ),
      meta: { label: "Ordered", sortField: "orderDate", csv: (order) => order.orderDate },
    },
    {
      id: "expectedDate",
      header: "Expected",
      cell: ({ row }) =>
        row.original.expectedDate ? (
          <span className="whitespace-nowrap tabular-nums">
            {formatDate(row.original.expectedDate)}
          </span>
        ) : (
          "—"
        ),
      meta: {
        label: "Expected",
        sortField: "expectedDate",
        lowPriority: true,
        csv: (order) => order.expectedDate ?? "",
      },
    },
    {
      id: "lines",
      header: "Lines",
      cell: ({ row }) => row.original.lineCount,
      meta: {
        label: "Lines",
        align: "right",
        lowPriority: true,
        csv: (order) => order.lineCount,
      },
    },
    {
      id: "total",
      header: "Total",
      cell: ({ row }) =>
        row.original.totalPaisa == null ? "—" : <Money value={paisa(row.original.totalPaisa)} />,
      meta: { label: "Total", align: "right", csv: (order) => order.totalPaisa ?? "" },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => <PurchaseOrderStatusBadge status={row.original.status} />,
      meta: { label: "Status", csv: (order) => PO_STATUS[order.status].label },
    },
  ];
}

/** PUR-03: purchase orders of the branches the user may see. */
export function PurchaseOrdersList() {
  const router = useRouter();
  const { can, activeBranch } = useSession();
  const columns = useColumns();
  const screen = useListScreen<PurchaseOrderListItemDto>({
    screen: "purchasing.orders",
    path: "/purchase-orders",
    queryKey: (query) =>
      purchasingKeys.documents("orders", { ...query, branch: activeBranch?.id ?? null }),
    sort: "-createdAt",
    filters: { status: "", from: "", to: "" },
  });
  const { state, update } = screen;
  const addButton = can("po.create") ? (
    <Button asChild>
      <Link href="/purchasing/orders/new">
        <Plus aria-hidden />
        New purchase order
      </Link>
    </Button>
  ) : undefined;

  return (
    <>
      <PageHeader
        title="Purchase orders"
        description="Orders to suppliers: drafted, approved by someone else, then received in goods receipts."
        primaryAction={addButton}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(order) => order.id}
        onOpen={(order) => router.push(`/purchasing/orders/${order.id}`)}
        caption="Purchase orders"
        exportName="purchase-orders"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search number or supplier",
            }}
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
                  ...(Object.keys(PO_STATUS) as PurchaseOrderStatus[]).map((value) => ({
                    value,
                    label: PO_STATUS[value].label,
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
        renderCard={(order) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono font-medium">{orderNumber(order)}</span>
              <PurchaseOrderStatusBadge status={order.status} />
            </div>
            <span className="text-sm font-medium">{order.supplier.name}</span>
            <span className="flex flex-wrap justify-between gap-x-2 text-sm text-muted-foreground">
              <span>
                {order.lineCount} line{order.lineCount === 1 ? "" : "s"}
                {order.expectedDate ? ` · expected ${formatDate(order.expectedDate)}` : ""}
              </span>
              {order.totalPaisa == null ? null : (
                <Money value={paisa(order.totalPaisa)} className="text-foreground" />
              )}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={ClipboardList}
            title={screen.filtered ? "No purchase orders match" : "No purchase orders yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Draft an order to a supplier; someone else approves it before it is sent."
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
