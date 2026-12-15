"use client";

import { PAYMENT_METHOD_LABELS, paisa, type PaymentMethod, type SaleDto } from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { ReceiptText } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/session";
import { useListScreen } from "@/features/settings/list-screen";
import { formatDateTime } from "@/lib/format";
import { saleKeys } from "./api";

/** The methods a sale was paid with, in order, each once. */
export function paidWith(sale: Pick<SaleDto, "payments">): string {
  const methods: PaymentMethod[] = [];
  for (const payment of sale.payments) {
    if (!methods.includes(payment.method)) methods.push(payment.method);
  }
  return methods.map((method) => PAYMENT_METHOD_LABELS[method]).join(", ");
}

export function SaleStatus({
  sale,
}: {
  sale: Pick<SaleDto, "status" | "needsReview" | "lines" | "origin">;
}) {
  const returned = sale.lines.some((line) => line.returnedMilli > 0);
  const allReturned = sale.lines.every((line) => line.returnedMilli >= line.qtyMilli);
  return (
    <span className="flex flex-wrap gap-1">
      {sale.status === "voided" ? (
        <Badge tone="destructive">Voided</Badge>
      ) : returned ? (
        <Badge tone="warning">{allReturned ? "Returned" : "Part returned"}</Badge>
      ) : (
        <Badge tone="success">Completed</Badge>
      )}
      {sale.origin === "offline" ? <Badge tone="info">Offline</Badge> : null}
      {sale.needsReview ? <Badge tone="warning">To review</Badge> : null}
    </span>
  );
}

const columns: ColumnDef<SaleDto>[] = [
  {
    id: "invoiceNo",
    header: "Invoice",
    cell: ({ row }) => (
      <Link
        href={`/sales/${row.original.id}`}
        className="whitespace-nowrap font-mono font-medium hover:underline"
      >
        {row.original.invoiceNo}
      </Link>
    ),
    meta: { label: "Invoice", csv: (sale) => sale.invoiceNo },
  },
  {
    id: "soldAt",
    header: "Time",
    cell: ({ row }) => (
      <span className="whitespace-nowrap">{formatDateTime(row.original.soldAt)}</span>
    ),
    meta: { label: "Time", sortField: "soldAt", csv: (sale) => sale.soldAt },
  },
  {
    id: "counter",
    header: "Counter",
    cell: ({ row }) => (
      <span className="whitespace-nowrap">
        {row.original.terminal.code} · {row.original.cashier.name}
      </span>
    ),
    meta: {
      label: "Counter",
      lowPriority: true,
      csv: (sale) => `${sale.branch.code} ${sale.terminal.code} ${sale.cashier.name}`,
    },
  },
  {
    id: "customer",
    header: "Customer",
    cell: ({ row }) =>
      row.original.customer ? (
        <Link href={`/customers/${row.original.customer.id}`} className="hover:underline">
          {row.original.customer.name}
        </Link>
      ) : (
        <span className="text-muted-foreground">Walk-in</span>
      ),
    meta: { label: "Customer", csv: (sale) => sale.customer?.name ?? "" },
  },
  {
    id: "paidWith",
    header: "Paid by",
    cell: ({ row }) => paidWith(row.original),
    meta: { label: "Paid by", lowPriority: true, csv: (sale) => paidWith(sale) },
  },
  {
    id: "total",
    header: "Total",
    cell: ({ row }) => <Money value={paisa(row.original.totals.totalPaisa)} />,
    meta: {
      label: "Total",
      align: "right",
      sortField: "totalPaisa",
      csv: (sale) => sale.totals.totalPaisa,
    },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <SaleStatus sale={row.original} />,
    meta: { label: "Status", csv: (sale) => sale.status },
  },
];

/** POS sales of the branch (or every allowed branch): find a bill, open its invoice. */
export function SalesList() {
  const router = useRouter();
  const { activeBranch } = useSession();
  const screen = useListScreen<SaleDto>({
    screen: "sales.list",
    path: "/sales",
    queryKey: (query) => saleKeys.list({ ...query, branch: activeBranch?.id ?? null }),
    sort: "-soldAt",
    filters: { status: "all", needsReview: "", from: "", to: "" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Sales"
        description="Every bill rung up at the counters: open one to see its invoice, print a copy, take goods back or void it."
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(sale) => sale.id}
        onOpen={(sale) => router.push(`/sales/${sale.id}`)}
        caption="Sales"
        exportName="sales"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search invoice number",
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
                value: state.filters.status ?? "all",
                options: [
                  { value: "all", label: "Any status" },
                  { value: "completed", label: "Completed" },
                  { value: "voided", label: "Voided" },
                ],
                onChange: (status) => update({ status }),
              },
              {
                key: "needsReview",
                label: "Review",
                value: state.filters.needsReview || "any",
                options: [
                  { value: "any", label: "Reviewed or not" },
                  { value: "true", label: "To review (stock, offline bills)" },
                ],
                onChange: (value) => update({ needsReview: value === "any" ? "" : value }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(sale) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono font-medium">{sale.invoiceNo}</span>
              <Money value={paisa(sale.totals.totalPaisa)} className="font-medium" />
            </div>
            <span className="text-sm">
              {sale.customer?.name ?? "Walk-in"} · {paidWith(sale)}
            </span>
            <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-sm text-muted-foreground">
              <span>
                {formatDateTime(sale.soldAt)} · {sale.terminal.code}
              </span>
              <SaleStatus sale={sale} />
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={ReceiptText}
            title={screen.filtered ? "No sales match" : "No sales yet"}
            description={
              screen.filtered
                ? "Try other dates or filters, or clear them."
                : "Bills appear here as soon as a counter completes them."
            }
            action={
              screen.filtered ? (
                <Button variant="outline" onClick={screen.clearFilters}>
                  Clear filters
                </Button>
              ) : undefined
            }
          />
        }
      />
    </>
  );
}
