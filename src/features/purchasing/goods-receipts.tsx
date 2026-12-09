"use client";

import { paisa, type GoodsReceiptListItemDto } from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { PackageCheck, Plus } from "lucide-react";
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
import { orderNumber } from "./purchase-order-parts";
import { ReceiptStatusBadge, receiptNumber } from "./goods-receipt-parts";

const columns: ColumnDef<GoodsReceiptListItemDto>[] = [
  {
    id: "number",
    header: "Receipt",
    cell: ({ row }) => (
      <Link
        href={`/purchasing/receipts/${row.original.id}`}
        className="font-mono font-medium hover:underline"
      >
        {receiptNumber(row.original)}
      </Link>
    ),
    meta: { label: "Receipt", sortField: "number", csv: (receipt) => receipt.number ?? "" },
  },
  {
    id: "supplier",
    header: "Supplier",
    cell: ({ row }) => (
      <span className="flex min-w-36 flex-col">
        <span className="font-medium">{row.original.supplier.name}</span>
        <span className="text-xs text-muted-foreground">
          {row.original.supplierInvoiceNo
            ? `Bill ${row.original.supplierInvoiceNo}`
            : "No bill no."}
        </span>
      </span>
    ),
    meta: { label: "Supplier", csv: (receipt) => receipt.supplier.name },
  },
  {
    id: "order",
    header: "Order",
    cell: ({ row }) =>
      row.original.purchaseOrder ? (
        <Link
          href={`/purchasing/orders/${row.original.purchaseOrder.id}`}
          className="font-mono hover:underline"
        >
          {orderNumber(row.original.purchaseOrder)}
        </Link>
      ) : (
        <span className="text-muted-foreground">Direct</span>
      ),
    meta: {
      label: "Order",
      lowPriority: true,
      csv: (receipt) => receipt.purchaseOrder?.number ?? "",
    },
  },
  {
    id: "businessDate",
    header: "Date",
    cell: ({ row }) => (
      <span className="whitespace-nowrap tabular-nums">
        {formatDate(row.original.businessDate)}
      </span>
    ),
    meta: { label: "Date", sortField: "businessDate", csv: (receipt) => receipt.businessDate },
  },
  {
    id: "lines",
    header: "Lines",
    cell: ({ row }) => row.original.lineCount,
    meta: {
      label: "Lines",
      align: "right",
      lowPriority: true,
      csv: (receipt) => receipt.lineCount,
    },
  },
  {
    id: "total",
    header: "Total",
    cell: ({ row }) =>
      row.original.totalPaisa == null ? "—" : <Money value={paisa(row.original.totalPaisa)} />,
    meta: { label: "Total", align: "right", csv: (receipt) => receipt.totalPaisa ?? "" },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <ReceiptStatusBadge status={row.original.status} />,
    meta: { label: "Status", csv: (receipt) => receipt.status },
  },
];

/** PUR-05: goods received from suppliers, against an order or direct. */
export function GoodsReceiptsList() {
  const router = useRouter();
  const { can, activeBranch } = useSession();
  const screen = useListScreen<GoodsReceiptListItemDto>({
    screen: "purchasing.receipts",
    path: "/goods-receipts",
    queryKey: (query) =>
      purchasingKeys.documents("receipts", { ...query, branch: activeBranch?.id ?? null }),
    sort: "-createdAt",
    filters: { status: "", from: "", to: "" },
  });
  const { state, update } = screen;
  const addButton = can("grn.create") ? (
    <Button asChild>
      <Link href="/purchasing/receipts/new">
        <Plus aria-hidden />
        Receive goods
      </Link>
    </Button>
  ) : undefined;

  return (
    <>
      <PageHeader
        title="Goods receipts"
        description="Deliveries checked in with batch, expiry, cost and the supplier's VAT invoice; stock and cost change when a receipt is posted."
        primaryAction={addButton}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(receipt) => receipt.id}
        onOpen={(receipt) => router.push(`/purchasing/receipts/${receipt.id}`)}
        caption="Goods receipts"
        exportName="goods-receipts"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search number, bill or supplier",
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
                  { value: "draft", label: "Draft" },
                  { value: "posted", label: "Posted" },
                ],
                onChange: (status) => update({ status }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(receipt) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono font-medium">{receiptNumber(receipt)}</span>
              <ReceiptStatusBadge status={receipt.status} />
            </div>
            <span className="text-sm font-medium">{receipt.supplier.name}</span>
            <span className="flex flex-wrap justify-between gap-x-2 text-sm text-muted-foreground">
              <span>
                {formatDate(receipt.businessDate)} · {receipt.lineCount} line
                {receipt.lineCount === 1 ? "" : "s"}
                {receipt.purchaseOrder ? ` · ${orderNumber(receipt.purchaseOrder)}` : ""}
              </span>
              {receipt.totalPaisa == null ? null : (
                <Money value={paisa(receipt.totalPaisa)} className="text-foreground" />
              )}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={PackageCheck}
            title={screen.filtered ? "No receipts match" : "No goods received yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Receive a delivery against an approved purchase order, or directly from a supplier."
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

// Form --------------------------------------------------------------------------------------------
