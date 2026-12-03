"use client";

import {
  addPaisa,
  formatBDT,
  paisa,
  subtractPaisa,
  SUPPLIER_PAYMENT_METHOD_LABELS,
  type OpenBillDto,
  type Paisa,
  type SupplierPaymentDto,
  type SupplierPaymentListItemDto,
  type SupplierPaymentMethod,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Ban, HandCoins, Link2, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { PaymentWithholdings } from "@/features/finance/withholding";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { purchasingKeys, usePurchasingMutation } from "./api";

export function PaymentStateBadge({
  payment,
}: {
  payment: Pick<SupplierPaymentListItemDto, "voidedAt" | "unallocatedPaisa">;
}) {
  if (payment.voidedAt) return <Badge tone="destructive">Voided</Badge>;
  if (payment.unallocatedPaisa > 0) return <Badge tone="warning">Advance left</Badge>;
  return <Badge tone="success">Applied</Badge>;
}

/**
 * The oldest-due bills first, each up to what is open, until the amount runs out (PAY-01 "apply
 * automatically"). Bills not touched get nothing.
 */
export function autoAllocate(
  amountPaisa: number,
  bills: readonly Pick<OpenBillDto, "id" | "dueDate" | "openPaisa">[],
): Record<string, Paisa> {
  const result: Record<string, Paisa> = {};
  let left = paisa(amountPaisa);
  for (const bill of [...bills].sort((a, b) => a.dueDate.localeCompare(b.dueDate))) {
    if (left <= 0) break;
    const take = paisa(Math.min(left, bill.openPaisa));
    if (take <= 0) continue;
    result[bill.id] = take;
    left = subtractPaisa(left, take);
  }
  return result;
}

/** What is wrong with these allocations, or null: never above a bill's open amount or the total. */
export function allocationProblem(
  amounts: Readonly<Record<string, Paisa | null>>,
  bills: readonly Pick<OpenBillDto, "id" | "openPaisa" | "number">[],
  availablePaisa: number,
): string | null {
  for (const bill of bills) {
    const amount = amounts[bill.id];
    if (amount != null && amount > bill.openPaisa)
      return `${bill.number ?? "A bill"} has only ${formatBDT(paisa(bill.openPaisa))} open`;
  }
  const total = addPaisa(
    ...Object.values(amounts).flatMap((amount) => (amount && amount > 0 ? [amount] : [])),
  );
  if (total > availablePaisa) return "That is more than is left to apply";
  if (total <= 0) return "Enter an amount against at least one bill";
  return null;
}

const columns: ColumnDef<SupplierPaymentListItemDto>[] = [
  {
    id: "number",
    header: "Payment",
    cell: ({ row }) => (
      <Link
        href={`/purchasing/payments/${row.original.id}`}
        className="font-mono font-medium whitespace-nowrap hover:underline"
      >
        {row.original.number}
      </Link>
    ),
    meta: { label: "Payment", sortField: "number", csv: (payment) => payment.number },
  },
  {
    id: "date",
    header: "Date",
    cell: ({ row }) => (
      <span className="whitespace-nowrap">{formatDate(row.original.businessDate)}</span>
    ),
    meta: { label: "Date", sortField: "businessDate", csv: (payment) => payment.businessDate },
  },
  {
    id: "supplier",
    header: "Supplier",
    cell: ({ row }) => row.original.supplier.name,
    meta: { label: "Supplier", csv: (payment) => payment.supplier.name },
  },
  {
    id: "method",
    header: "Paid by",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <span>{SUPPLIER_PAYMENT_METHOD_LABELS[row.original.method]}</span>
        <span className="text-xs text-muted-foreground">{row.original.cashAccount.name}</span>
      </span>
    ),
    meta: {
      label: "Paid by",
      lowPriority: true,
      csv: (payment) =>
        `${SUPPLIER_PAYMENT_METHOD_LABELS[payment.method]} (${payment.cashAccount.name})`,
    },
  },
  {
    id: "amount",
    header: "Amount",
    cell: ({ row }) => <Money value={paisa(row.original.amountPaisa)} />,
    meta: {
      label: "Amount",
      align: "right",
      sortField: "amountPaisa",
      csv: (payment) => payment.amountPaisa,
    },
  },
  {
    id: "advance",
    header: "Not yet applied",
    cell: ({ row }) =>
      row.original.unallocatedPaisa > 0 && !row.original.voidedAt ? (
        <Money value={paisa(row.original.unallocatedPaisa)} />
      ) : (
        "—"
      ),
    meta: {
      label: "Not yet applied",
      align: "right",
      lowPriority: true,
      csv: (payment) => payment.unallocatedPaisa,
    },
  },
  {
    id: "state",
    header: "Status",
    cell: ({ row }) => <PaymentStateBadge payment={row.original} />,
    meta: {
      label: "Status",
      csv: (payment) =>
        payment.voidedAt ? "voided" : payment.unallocatedPaisa > 0 ? "advance" : "applied",
    },
  },
];

/** PAY-01: payments made to suppliers, with what is still to be applied to bills. */
export function SupplierPaymentsList() {
  const router = useRouter();
  const { activeBranch, can } = useSession();
  const addButton = can("supplier_payment.create") ? (
    <Button asChild>
      <Link href="/purchasing/payments/new">
        <Plus aria-hidden />
        Pay a supplier
      </Link>
    </Button>
  ) : undefined;
  const screen = useListScreen<SupplierPaymentListItemDto>({
    screen: "purchasing.payments",
    path: "/supplier-payments",
    queryKey: (query) =>
      purchasingKeys.documents("payments", { ...query, branch: activeBranch?.id ?? null }),
    sort: "-createdAt",
    filters: { method: "", state: "all", from: "", to: "" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Supplier payments"
        description="Money paid to suppliers from a till, the safe, a bank or a wallet, and the bills it settled. A payment with nothing applied is an advance."
        primaryAction={addButton}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(payment) => payment.id}
        onOpen={(payment) => router.push(`/purchasing/payments/${payment.id}`)}
        caption="Supplier payments"
        exportName="supplier-payments"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search number, supplier or reference",
            }}
            dateRange={{
              from: state.filters.from ?? "",
              to: state.filters.to ?? "",
              onChange: ({ from, to }) => update({ from, to }),
            }}
            filters={[
              {
                key: "method",
                label: "Paid by",
                value: state.filters.method || "any",
                options: [
                  { value: "any", label: "Any method" },
                  ...(Object.keys(SUPPLIER_PAYMENT_METHOD_LABELS) as SupplierPaymentMethod[]).map(
                    (method) => ({ value: method, label: SUPPLIER_PAYMENT_METHOD_LABELS[method] }),
                  ),
                ],
                onChange: (value) => update({ method: value === "any" ? "" : value }),
              },
              {
                key: "state",
                label: "Status",
                value: state.filters.state ?? "all",
                options: [
                  { value: "all", label: "Any status" },
                  { value: "active", label: "Not voided" },
                  { value: "advance", label: "With an advance left" },
                  { value: "voided", label: "Voided" },
                ],
                onChange: (value) => update({ state: value }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(payment) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono font-medium">{payment.number}</span>
              <PaymentStateBadge payment={payment} />
            </div>
            <span className="text-sm font-medium">{payment.supplier.name}</span>
            <span className="flex flex-wrap justify-between gap-x-2 text-sm text-muted-foreground">
              <span>
                {SUPPLIER_PAYMENT_METHOD_LABELS[payment.method]} ·{" "}
                {formatDate(payment.businessDate)}
              </span>
              <Money value={paisa(payment.amountPaisa)} className="text-foreground" />
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={HandCoins}
            title={screen.filtered ? "No payments match" : "No supplier payments yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Payments to suppliers appear here with the bills they settled."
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

/** Applies what is left of a payment (an advance) to the supplier's open bills at its branch. */
function AllocateForm({ payment, onDone }: { payment: SupplierPaymentDto; onDone: () => void }) {
  const mutation = usePurchasingMutation();
  const bills = useQuery({
    queryKey: purchasingKeys.documents("open-bills", {
      supplier: payment.supplier.id,
      branch: payment.branch.id,
    }),
    queryFn: () =>
      api.get<OpenBillDto[]>("/payables/open-bills", {
        query: { supplierId: payment.supplier.id, branchId: payment.branch.id },
      }),
  });
  const [amounts, setAmounts] = useState<Record<string, Paisa | null>>({});
  const [error, setError] = useState<string | null>(null);
  // A payment applies to each bill once (D-100): bills it already settles in part are left out.
  const already = new Set(payment.allocations.map((allocation) => allocation.goodsReceipt.id));
  const open = (bills.data ?? []).filter((bill) => !already.has(bill.id));
  const skipped = (bills.data ?? []).length - open.length;
  const applied = addPaisa(
    ...Object.values(amounts).flatMap((amount) => (amount && amount > 0 ? [amount] : [])),
  );

  const submit = () => {
    const problem = allocationProblem(amounts, open, payment.unallocatedPaisa);
    if (problem) return setError(problem);
    setError(null);
    mutation.mutate(
      {
        method: "post",
        path: `/supplier-payments/${payment.id}/allocate`,
        body: {
          allocations: Object.entries(amounts).flatMap(([goodsReceiptId, amountPaisa]) =>
            amountPaisa && amountPaisa > 0 ? [{ goodsReceiptId, amountPaisa }] : [],
          ),
        },
      },
      {
        onSuccess: () => {
          toast.success(`${payment.number} applied to bills`);
          onDone();
        },
        onError: (failure) => setError(errorMessage(failure)),
      },
    );
  };

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <DialogHeader>
        <DialogTitle>Apply {payment.number} to bills</DialogTitle>
        <DialogDescription>
          <Money value={paisa(payment.unallocatedPaisa)} /> is left to apply to{" "}
          {payment.supplier.name}&apos;s open bills at {payment.branch.code}.
        </DialogDescription>
      </DialogHeader>
      <FormError message={error} />
      {bills.isPending ? (
        <PageSkeleton />
      ) : bills.isError ? (
        <ErrorState error={bills.error} onRetry={() => void bills.refetch()} />
      ) : open.length === 0 ? (
        <EmptyState
          title="No open bills"
          description="Every posted bill of this supplier at this branch is paid. The advance waits for the next one."
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              {skipped > 0
                ? `${skipped} bill${skipped === 1 ? "" : "s"} this payment already settles in part ${skipped === 1 ? "is" : "are"} not listed; pay the rest with a new payment.`
                : null}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setAmounts(autoAllocate(payment.unallocatedPaisa, open))}
            >
              Oldest first
            </Button>
          </div>
          <div className="max-h-[50dvh] overflow-auto rounded-md border">
            <Table>
              <caption className="sr-only">Open bills</caption>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Bill</TableHead>
                  <TableHead className="text-right">Open</TableHead>
                  <TableHead className="w-36 text-right">Apply</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {open.map((bill) => (
                  <TableRow key={bill.id}>
                    <TableCell>
                      <span className="flex flex-col">
                        <span className="font-mono text-sm">{bill.number ?? "—"}</span>
                        <span className="text-xs text-muted-foreground">
                          {bill.supplierInvoiceNo ? `Invoice ${bill.supplierInvoiceNo} · ` : ""}
                          due {formatDate(bill.dueDate)}
                          {bill.daysOverdue > 0 ? ` · ${bill.daysOverdue} days late` : ""}
                        </span>
                      </span>
                    </TableCell>
                    <TableCell className="text-right">
                      <Money value={paisa(bill.openPaisa)} />
                    </TableCell>
                    <TableCell>
                      <MoneyInput
                        aria-label={`Apply to ${bill.number ?? "bill"}`}
                        value={amounts[bill.id] ?? null}
                        onChange={(value) =>
                          setAmounts((current) => ({ ...current, [bill.id]: value }))
                        }
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <p className="text-right text-sm">
            Applying <Money value={applied} className="font-medium" /> of{" "}
            <Money value={paisa(payment.unallocatedPaisa)} />
          </p>
        </>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={mutation.isPending}>
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={mutation.isPending || open.length === 0}
          aria-busy={mutation.isPending}
        >
          Apply
        </Button>
      </DialogFooter>
    </form>
  );
}

/** One supplier payment: where the money came from, the bills it settled, and its void. */
export function SupplierPaymentPage({ id }: { id: string }) {
  const { can } = useSession();
  const mutation = usePurchasingMutation();
  const [allocating, setAllocating] = useState(false);
  const [voiding, setVoiding] = useState(false);
  const payment = useQuery({
    queryKey: purchasingKeys.document("payments", id),
    queryFn: () => api.get<SupplierPaymentDto>(`/supplier-payments/${id}`),
  });
  const crumbs = [{ label: "Supplier payments", href: "/purchasing/payments" }];
  if (payment.isPending) return <PageSkeleton />;
  if (payment.isError)
    return (
      <>
        <PageHeader title="Supplier payment" breadcrumbs={crumbs} />
        <ErrorState error={payment.error} onRetry={() => void payment.refetch()} />
      </>
    );
  const data = payment.data;
  const voided = data.voidedAt !== null;
  const chequeCleared = data.cheque?.status === "cleared";

  return (
    <>
      <DocumentPage
        title={<span className="font-mono">{data.number}</span>}
        breadcrumbs={[...crumbs, { label: data.number }]}
        status={<PaymentStateBadge payment={data} />}
        facts={[
          {
            label: "Supplier",
            value: (
              <Link href={`/suppliers/${data.supplier.id}`} className="hover:underline">
                {data.supplier.name}
              </Link>
            ),
          },
          { label: "Date", value: formatDate(data.businessDate) },
          {
            label: "Paid by",
            value: `${SUPPLIER_PAYMENT_METHOD_LABELS[data.method]} · ${data.cashAccount.name}`,
          },
          { label: "Amount", value: <Money value={paisa(data.amountPaisa)} /> },
          ...(data.withheldPaisa
            ? [
                { label: "Withheld", value: <Money value={paisa(data.withheldPaisa)} /> },
                {
                  label: "Paid out",
                  value: <Money value={paisa(data.paidPaisa ?? data.amountPaisa)} />,
                },
              ]
            : []),
        ]}
        primaryAction={
          !voided && data.unallocatedPaisa > 0 && can("supplier_payment.create") ? (
            <Button onClick={() => setAllocating(true)}>
              <Link2 aria-hidden />
              Apply to bills
            </Button>
          ) : undefined
        }
        actions={
          !voided && can("supplier_payment.void")
            ? [
                {
                  label: "Void payment",
                  icon: Ban,
                  destructive: true,
                  disabled: chequeCleared,
                  onSelect: () => setVoiding(true),
                },
              ]
            : []
        }
        tabs={[
          {
            value: "bills",
            label: "Bills settled",
            content: (
              <div className="flex flex-col gap-4">
                {voided ? (
                  <Alert tone="destructive" title="Voided">
                    {data.voidedAt ? formatDateTime(data.voidedAt) : ""}
                    {data.voidedBy ? ` by ${data.voidedBy.name}` : ""}
                    {data.voidReason ? `: ${data.voidReason}` : ""}. The supplier was credited back
                    and its bills are open again.
                  </Alert>
                ) : data.unallocatedPaisa > 0 ? (
                  <Alert tone="warning" title="Advance">
                    <Money value={paisa(data.unallocatedPaisa)} /> is not applied to a bill yet. It
                    counts against what the supplier is owed and can be applied to their next bills.
                  </Alert>
                ) : null}
                {chequeCleared && !voided ? (
                  <Alert tone="info" title="Cheque cleared">
                    A payment whose cheque has cleared cannot be voided; a refund from the supplier
                    is a new receipt.
                  </Alert>
                ) : null}
                {data.allocations.length === 0 ? (
                  <EmptyState
                    title="Not applied to any bill"
                    description="The whole payment is an advance to the supplier."
                  />
                ) : (
                  <div className="overflow-x-auto rounded-lg border">
                    <Table>
                      <caption className="sr-only">Bills settled</caption>
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
                          <TableHead>Goods receipt</TableHead>
                          <TableHead>Supplier invoice</TableHead>
                          <TableHead>Applied</TableHead>
                          <TableHead className="text-right">Amount</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {data.allocations.map((allocation) => (
                          <TableRow key={allocation.id}>
                            <TableCell>
                              <Link
                                href={`/purchasing/receipts/${allocation.goodsReceipt.id}`}
                                className="font-mono hover:underline"
                              >
                                {allocation.goodsReceipt.number ?? "—"}
                              </Link>
                            </TableCell>
                            <TableCell>
                              {allocation.goodsReceipt.supplierInvoiceNo ?? "—"}
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              {formatDateTime(allocation.createdAt)}
                            </TableCell>
                            <TableCell className="text-right">
                              <Money value={paisa(allocation.amountPaisa)} />
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </div>
            ),
          },
          ...(data.withheldPaisa && can("withholding.view")
            ? [
                {
                  value: "withheld",
                  label: "Withheld",
                  content: (
                    <PaymentWithholdings
                      paymentId={data.id}
                      supplierId={data.supplier.id}
                      businessDate={data.businessDate}
                    />
                  ),
                },
              ]
            : []),
          {
            value: "details",
            label: "Details",
            content: (
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                {[
                  ["Branch", `${data.branch.code} · ${data.branch.name}`],
                  ["Applied to bills", <Money key="a" value={paisa(data.allocatedPaisa)} />],
                  ["Not yet applied", <Money key="u" value={paisa(data.unallocatedPaisa)} />],
                  ["Reference", data.reference ?? "—"],
                  [
                    "Cheque",
                    data.cheque
                      ? `${data.cheque.bank} ${data.cheque.number}, dated ${formatDate(data.cheque.dueDate)} · ${data.cheque.status}`
                      : "—",
                  ],
                  ["Note", data.note ?? "—"],
                  [
                    "Recorded",
                    `${formatDateTime(data.createdAt)}${data.createdBy ? ` by ${data.createdBy.name}` : ""}`,
                  ],
                ].map(([label, value]) => (
                  <div key={String(label)} className="flex flex-col gap-0.5">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            ),
          },
        ]}
        timeline={{ entityType: "supplier_payment", entityId: data.id }}
      />
      <Dialog open={allocating} onOpenChange={setAllocating}>
        <DialogContent className="md:max-w-2xl">
          {/* Mounts each time the dialog opens; stays while it closes. */}
          <AllocateForm payment={data} onDone={() => setAllocating(false)} />
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={voiding}
        onOpenChange={setVoiding}
        title={`Void ${data.number}?`}
        description={
          <>
            The supplier is credited back <Money value={paisa(data.amountPaisa)} />, its bills open
            again{data.cheque ? " and its cheque is cancelled" : ""}
            {data.cashAccount.type === "till" ? ", and the cash goes back into your drawer" : ""}.
            {data.withheldPaisa
              ? " Its withholding certificates are cancelled; once deposited to the treasury it cannot be voided."
              : ""}{" "}
            The payment stays on record as void.
          </>
        }
        confirmLabel="Void payment"
        destructive
        requireReason
        pending={mutation.isPending}
        onConfirm={(reason) =>
          mutation.mutate(
            { method: "post", path: `/supplier-payments/${data.id}/void`, body: { reason } },
            {
              onSuccess: () => {
                toast.success(`${data.number} voided`);
                setVoiding(false);
              },
              onError: (failure) => toast.error(errorMessage(failure)),
            },
          )
        }
      />
    </>
  );
}
