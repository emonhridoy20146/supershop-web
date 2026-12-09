"use client";

import { ORDER_PROBLEM_STATUSES, type OrderProblemDto } from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { MessageSquareWarning } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { useListScreen } from "@/features/settings/list-screen";
import { formatDateTime } from "@/lib/format";
import { problemValue, remedyLabel, STAFF_PROBLEM_STATUS_LABELS } from "./problems-model";
import { kindsText, ORDER_PROBLEMS, problemKeys, ProblemStatus } from "./problem-parts";

const columns: ColumnDef<OrderProblemDto>[] = [
  {
    id: "order",
    header: "Order",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <Link
          href={`${ORDER_PROBLEMS}/${row.original.id}`}
          className="font-medium whitespace-nowrap hover:underline"
        >
          {row.original.order.number}
        </Link>
        <span className="text-xs text-muted-foreground">{row.original.customer.name}</span>
      </span>
    ),
    meta: { label: "Order", csv: (row) => row.order.number },
  },
  {
    id: "what",
    header: "What was wrong",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <span>{kindsText(row.original)}</span>
        <span className="text-xs text-muted-foreground">
          {row.original.lines.length} line{row.original.lines.length === 1 ? "" : "s"}
          {row.original.photos.length > 0
            ? ` · ${row.original.photos.length} photo${row.original.photos.length === 1 ? "" : "s"}`
            : ""}
          {row.original.fresh ? " · fresh goods" : ""}
        </span>
      </span>
    ),
    meta: { label: "What was wrong", csv: (row) => kindsText(row) },
  },
  {
    id: "remedy",
    header: "Remedy",
    cell: ({ row }) => remedyLabel(row.original.remedy ?? row.original.requestedRemedy),
    meta: { label: "Remedy", csv: (row) => remedyLabel(row.remedy ?? row.requestedRemedy) },
  },
  {
    id: "value",
    header: "Value",
    cell: ({ row }) => <Money value={problemValue(row.original.lines)} />,
    meta: { label: "Value", align: "right", csv: (row) => problemValue(row.lines) },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <ProblemStatus problem={row.original} />,
    meta: { label: "Status", csv: (row) => STAFF_PROBLEM_STATUS_LABELS[row.status] },
  },
  {
    id: "branch",
    header: "Branch",
    cell: ({ row }) => row.original.branch.name,
    meta: { label: "Branch", lowPriority: true, csv: (row) => row.branch.name },
  },
  {
    id: "reportedAt",
    header: "Reported",
    cell: ({ row }) => formatDateTime(row.original.reportedAt),
    meta: {
      label: "Reported",
      lowPriority: true,
      sortField: "reportedAt",
      csv: (row) => row.reportedAt,
    },
  },
];

export function OrderProblems() {
  const router = useRouter();
  const screen = useListScreen<OrderProblemDto>({
    screen: "orders.problems",
    path: "/order-problems",
    queryKey: (query) => [...problemKeys.all, "list", query],
    sort: "-reportedAt",
    filters: { status: "open" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Problem reports"
        description="Customers' reports of damaged, missing or wrong items in delivered orders. Look at the photos, then approve or reject each one."
        breadcrumbs={[{ label: "Online orders", href: "/online-orders" }, { label: "Problems" }]}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(row) => row.id}
        onOpen={(row) => router.push(`${ORDER_PROBLEMS}/${row.id}`)}
        caption="Problem reports"
        exportName="order-problems"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status || "any",
                options: [
                  { value: "any", label: "Every status" },
                  ...ORDER_PROBLEM_STATUSES.map((status) => ({
                    value: status,
                    label: STAFF_PROBLEM_STATUS_LABELS[status],
                  })),
                ],
                onChange: (value) => update({ status: value === "any" ? "" : value }),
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
              <span className="font-medium">
                {row.order.number} · {row.customer.name}
              </span>
              <ProblemStatus problem={row} />
            </div>
            <span className="text-sm">{kindsText(row)}</span>
            <span className="text-sm text-muted-foreground">
              Asks: {remedyLabel(row.requestedRemedy).toLowerCase()} ·{" "}
              <Money value={problemValue(row.lines)} /> · {formatDateTime(row.reportedAt)}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={MessageSquareWarning}
            title={screen.filtered ? "No report matches" : "No problem reports"}
            description={
              screen.filtered
                ? "Try another status."
                : "Customers report a problem from their delivered order in the shop or the app."
            }
          />
        }
      />
    </>
  );
}
