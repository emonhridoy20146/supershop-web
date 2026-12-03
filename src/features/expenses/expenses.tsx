"use client";

import {
  CASH_ACCOUNT_TYPE_LABELS,
  EXPENSE_KIND_LABELS,
  EXPENSE_KINDS,
  paisa,
  type ExpenseDto,
  type ExpenseKind,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { FileText, Plus, ReceiptText, Undo2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { expenseKeys, metaNumber, useExpenseCategories, useLedgerMutation } from "./api";

/** Who the money went to: the staff member for a salary or advance, else the payee. */
export function paidTo(expense: Pick<ExpenseDto, "payee" | "staff">): string {
  return expense.staff?.name ?? expense.payee ?? "—";
}

function ExpenseStateBadge({ expense }: { expense: Pick<ExpenseDto, "reversedAt"> }) {
  return expense.reversedAt ? (
    <Badge tone="destructive">Reversed</Badge>
  ) : (
    <Badge tone="success">Posted</Badge>
  );
}

function KindBadge({ kind }: { kind: ExpenseKind }) {
  return kind === "expense" ? null : <Badge tone="info">{EXPENSE_KIND_LABELS[kind]}</Badge>;
}

const columns: ColumnDef<ExpenseDto>[] = [
  {
    id: "number",
    header: "Number",
    cell: ({ row }) => <span className="font-mono whitespace-nowrap">{row.original.number}</span>,
    meta: { label: "Number", csv: (expense) => expense.number },
  },
  {
    id: "date",
    header: "Date",
    cell: ({ row }) => (
      <span className="whitespace-nowrap">{formatDate(row.original.businessDate)}</span>
    ),
    meta: { label: "Date", sortField: "businessDate", csv: (expense) => expense.businessDate },
  },
  {
    id: "category",
    header: "Category",
    cell: ({ row }) => (
      <span className="flex flex-wrap items-center gap-1">
        {row.original.category.name}
        <KindBadge kind={row.original.kind} />
      </span>
    ),
    meta: {
      label: "Category",
      csv: (expense) =>
        `${expense.category.name}${expense.kind === "expense" ? "" : ` (${expense.kind})`}`,
    },
  },
  {
    id: "paidTo",
    header: "Paid to",
    cell: ({ row }) => paidTo(row.original),
    meta: { label: "Paid to", csv: (expense) => paidTo(expense) },
  },
  {
    id: "from",
    header: "Paid from",
    cell: ({ row }) => row.original.cashAccount.name,
    meta: { label: "Paid from", lowPriority: true, csv: (expense) => expense.cashAccount.name },
  },
  {
    id: "branch",
    header: "Branch",
    cell: ({ row }) => row.original.branch.code,
    meta: { label: "Branch", lowPriority: true, csv: (expense) => expense.branch.code },
  },
  {
    id: "amount",
    header: "Amount",
    cell: ({ row }) => (
      <Money
        value={paisa(row.original.amountPaisa)}
        className={row.original.reversedAt ? "text-muted-foreground line-through" : undefined}
      />
    ),
    meta: {
      label: "Amount",
      align: "right",
      sortField: "amountPaisa",
      csv: (expense) => expense.amountPaisa,
    },
  },
  {
    id: "state",
    header: "Status",
    cell: ({ row }) => <ExpenseStateBadge expense={row.original} />,
    meta: { label: "Status", csv: (expense) => (expense.reversedAt ? "reversed" : "posted") },
  },
];

/** ACC-03/08: shop expenses, salaries and staff advances, paid from a till, safe, bank or wallet. */
export function ExpensesList() {
  const router = useRouter();
  const { can, activeBranch } = useSession();
  const categories = useExpenseCategories();
  const screen = useListScreen<ExpenseDto>({
    screen: "expenses.list",
    path: "/expenses",
    queryKey: (query) => expenseKeys.list({ ...query, branch: activeBranch?.id ?? null }),
    sort: "-businessDate",
    filters: { kind: "", categoryId: "", state: "all", from: "", to: "" },
  });
  const { state, update } = screen;
  const matched = metaNumber(screen.result.data?.meta, "activePaisa");
  const addButton = can("expense.create") ? (
    <Button asChild>
      <Link href="/expenses/new">
        <Plus aria-hidden />
        Record an expense
      </Link>
    </Button>
  ) : undefined;
  return (
    <>
      <PageHeader
        title="Expenses"
        description="Rent, bills, salaries and staff advances paid by the shop. A mistake is put right by reversing the expense; it stays on record."
        primaryAction={addButton}
      />
      <div className="flex flex-col gap-4">
        {matched !== null && (screen.result.data?.meta.total ?? 0) > 0 ? (
          <p className="text-sm text-muted-foreground" aria-live="polite">
            Total of the expenses that match (reversed ones left out):{" "}
            <Money value={paisa(matched)} className="font-semibold text-foreground" />
          </p>
        ) : null}
        <DataTable
          {...screen.tableProps}
          columns={columns}
          getRowId={(expense) => expense.id}
          onOpen={(expense) => router.push(`/expenses/${expense.id}`)}
          caption="Expenses"
          exportName="expenses"
          toolbar={
            <FilterBar
              search={{
                value: state.q,
                onChange: (q) => update({ q }),
                placeholder: "Search number or payee",
              }}
              dateRange={{
                from: state.filters.from ?? "",
                to: state.filters.to ?? "",
                onChange: ({ from, to }) => update({ from, to }),
              }}
              filters={[
                {
                  key: "kind",
                  label: "Kind",
                  value: state.filters.kind || "any",
                  options: [
                    { value: "any", label: "Every kind" },
                    ...EXPENSE_KINDS.map((kind) => ({
                      value: kind,
                      label: EXPENSE_KIND_LABELS[kind],
                    })),
                  ],
                  onChange: (value) => update({ kind: value === "any" ? "" : value }),
                },
                {
                  key: "categoryId",
                  label: "Category",
                  value: state.filters.categoryId || "any",
                  options: [
                    { value: "any", label: "Every category" },
                    ...(categories.data ?? []).map((category) => ({
                      value: category.id,
                      label: category.name,
                    })),
                  ],
                  onChange: (value) => update({ categoryId: value === "any" ? "" : value }),
                },
                {
                  key: "state",
                  label: "Status",
                  value: state.filters.state ?? "all",
                  options: [
                    { value: "all", label: "Any status" },
                    { value: "active", label: "Posted" },
                    { value: "reversed", label: "Reversed" },
                  ],
                  onChange: (value) => update({ state: value }),
                },
              ]}
              activeCount={screen.activeCount}
              onClear={screen.clearFilters}
              extra={screen.savedViews}
            />
          }
          renderCard={(expense) => (
            <div className="flex flex-col gap-1">
              <div className="flex items-start justify-between gap-2">
                <span className="font-mono font-medium">{expense.number}</span>
                <ExpenseStateBadge expense={expense} />
              </div>
              <span className="flex flex-wrap items-center gap-1 text-sm font-medium">
                {expense.category.name}
                <KindBadge kind={expense.kind} />
              </span>
              <span className="flex flex-wrap justify-between gap-x-2 text-sm text-muted-foreground">
                <span>
                  {paidTo(expense)} · {formatDate(expense.businessDate)}
                </span>
                <Money value={paisa(expense.amountPaisa)} className="text-foreground" />
              </span>
            </div>
          )}
          empty={
            <EmptyState
              icon={ReceiptText}
              title={screen.filtered ? "No expenses match" : "No expenses yet"}
              description={
                screen.filtered
                  ? "Try other filters or clear them."
                  : "Record rent, electricity, salaries and other money the shop pays out."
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
      </div>
    </>
  );
}

/** One expense: what it was for, where the money came from, and its reversal. */
export function ExpensePage({ id }: { id: string }) {
  const { can } = useSession();
  const mutation = useLedgerMutation();
  const [reversing, setReversing] = useState(false);
  const expense = useQuery({
    queryKey: expenseKeys.detail(id),
    queryFn: () => api.get<ExpenseDto>(`/expenses/${id}`),
  });
  const crumbs = [{ label: "Expenses", href: "/expenses" }];
  if (expense.isPending) return <PageSkeleton />;
  if (expense.isError)
    return (
      <>
        <PageHeader title="Expense" breadcrumbs={crumbs} />
        <ErrorState error={expense.error} onRetry={() => void expense.refetch()} />
      </>
    );
  const data = expense.data;
  const reversed = data.reversedAt !== null;
  const fromTill = data.cashAccount.type === "till";
  return (
    <>
      <DocumentPage
        title={<span className="font-mono">{data.number}</span>}
        breadcrumbs={[...crumbs, { label: data.number }]}
        status={<ExpenseStateBadge expense={data} />}
        facts={[
          { label: "Category", value: data.category.name },
          { label: "Date", value: formatDate(data.businessDate) },
          { label: "Amount", value: <Money value={paisa(data.amountPaisa)} /> },
          ...(data.costCentre
            ? [{ label: "Cost centre", value: `${data.costCentre.code} · ${data.costCentre.name}` }]
            : []),
        ]}
        actions={
          !reversed && can("expense.manage")
            ? [
                {
                  label: "Reverse expense",
                  icon: Undo2,
                  destructive: true,
                  onSelect: () => setReversing(true),
                },
              ]
            : []
        }
        tabs={[
          {
            value: "details",
            label: "Details",
            content: (
              <div className="flex flex-col gap-4">
                {reversed ? (
                  <Alert tone="destructive" title="Reversed">
                    {data.reversedAt ? formatDateTime(data.reversedAt) : ""}
                    {data.reversedBy ? ` by ${data.reversedBy.name}` : ""}
                    {data.reversalReason ? `: ${data.reversalReason}` : ""}. The money went back to{" "}
                    {data.cashAccount.name} and the books were reversed the same day.
                  </Alert>
                ) : null}
                <dl className="grid gap-3 text-sm sm:grid-cols-2">
                  {[
                    ["Kind", EXPENSE_KIND_LABELS[data.kind]],
                    ["Branch", `${data.branch.code} · ${data.branch.name}`],
                    [
                      "Paid from",
                      `${data.cashAccount.name} (${CASH_ACCOUNT_TYPE_LABELS[data.cashAccount.type].toLowerCase()})`,
                    ],
                    [data.staff ? "Staff member" : "Payee", paidTo(data)],
                    ["Note", data.note ?? "—"],
                    [
                      "Receipt or bill",
                      data.attachment ? (
                        <a
                          key="file"
                          href={data.attachment.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-primary underline-offset-4 hover:underline"
                        >
                          <FileText className="size-4" aria-hidden />
                          Open the attached file
                        </a>
                      ) : (
                        "—"
                      ),
                    ],
                    [
                      "Recorded",
                      `${formatDateTime(data.createdAt)}${data.createdBy ? ` by ${data.createdBy.name}` : ""}`,
                    ],
                    [
                      "Source",
                      data.recurringId ? (
                        <Link key="rec" href="/expenses/recurring" className="hover:underline">
                          Generated from a recurring expense
                        </Link>
                      ) : (
                        "Entered by hand"
                      ),
                    ],
                  ].map(([label, value]) => (
                    <div key={String(label)} className="flex flex-col gap-0.5">
                      <dt className="text-muted-foreground">{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ),
          },
        ]}
        timeline={{ entityType: "expense", entityId: data.id }}
      />
      <ConfirmDialog
        open={reversing}
        onOpenChange={setReversing}
        title={`Reverse ${data.number}?`}
        description={
          <>
            <Money value={paisa(data.amountPaisa)} /> goes back to {data.cashAccount.name}
            {fromTill ? " (into your open drawer)" : ""} and the expense is taken out of the books
            today. The expense stays on record as reversed.
          </>
        }
        confirmLabel="Reverse expense"
        destructive
        requireReason
        pending={mutation.isPending}
        onConfirm={(reason) =>
          mutation.mutate(
            { method: "post", path: `/expenses/${data.id}/reverse`, body: { reason } },
            {
              onSuccess: () => {
                toast.success(`${data.number} reversed`);
                setReversing(false);
              },
              onError: (failure) => toast.error(errorMessage(failure)),
            },
          )
        }
      />
    </>
  );
}
