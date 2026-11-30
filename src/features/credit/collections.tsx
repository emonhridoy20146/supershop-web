"use client";

import {
  addPaisa,
  COLLECTION_METHODS,
  PAYMENT_METHOD_LABELS,
  paisa,
  uuidv7,
  type CollectionMethod,
  type CreditAccountDto,
  type CreditItemDto,
  type CustomerPaymentDto,
  type Paisa,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { BadgeCent, HandCoins } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { EntityPicker } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { collectionKeys, useCollection, useMoneyMutation } from "@/features/sales/api";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api, ApiError } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";

const methodLabel = (method: CollectionMethod) => PAYMENT_METHOD_LABELS[method];

const columns: ColumnDef<CustomerPaymentDto>[] = [
  {
    id: "number",
    header: "Receipt",
    cell: ({ row }) => (
      <Link
        href={`/credit/collections/${row.original.id}`}
        className="whitespace-nowrap font-mono font-medium hover:underline"
      >
        {row.original.number}
      </Link>
    ),
    meta: { label: "Receipt", csv: (payment) => payment.number },
  },
  {
    id: "createdAt",
    header: "Received",
    cell: ({ row }) => (
      <span className="whitespace-nowrap">{formatDateTime(row.original.createdAt)}</span>
    ),
    meta: { label: "Received", sortField: "createdAt", csv: (payment) => payment.createdAt },
  },
  {
    id: "customer",
    header: "Customer",
    cell: ({ row }) => (
      <Link href={`/credit/${row.original.customer.id}`} className="hover:underline">
        {row.original.customer.name}
      </Link>
    ),
    meta: { label: "Customer", csv: (payment) => payment.customer.name },
  },
  {
    id: "method",
    header: "Paid by",
    cell: ({ row }) => (
      <span className="flex flex-col">
        {methodLabel(row.original.method)}
        {row.original.reference ? (
          <span className="font-mono text-xs text-muted-foreground">{row.original.reference}</span>
        ) : null}
      </span>
    ),
    meta: {
      label: "Paid by",
      csv: (payment) => `${payment.method} ${payment.reference ?? ""}`.trim(),
    },
  },
  {
    id: "branch",
    header: "Taken at",
    cell: ({ row }) =>
      `${row.original.branch.code}${row.original.createdBy ? ` · ${row.original.createdBy.name}` : ""}`,
    meta: {
      label: "Taken at",
      lowPriority: true,
      csv: (payment) => `${payment.branch.code} ${payment.createdBy?.name ?? ""}`.trim(),
    },
  },
  {
    id: "amount",
    header: "Amount",
    cell: ({ row }) => <Money value={paisa(row.original.amountPaisa)} className="font-medium" />,
    meta: {
      label: "Amount",
      align: "right",
      sortField: "amountPaisa",
      csv: (payment) => payment.amountPaisa,
    },
  },
];

/** CRD-06: payments received against credit (baki), at any branch. */
export function CollectionsList() {
  const router = useRouter();
  const { can, activeBranch } = useSession();
  const screen = useListScreen<CustomerPaymentDto>({
    screen: "credit.collections",
    path: "/customer-payments",
    queryKey: (query) => collectionKeys.list({ ...query, branch: activeBranch?.id ?? null }),
    sort: "-createdAt",
    filters: { method: "", from: "", to: "" },
  });
  const { state, update } = screen;
  const receive = can("credit.collect") ? (
    <Button asChild>
      <Link href="/credit/collections/new">
        <HandCoins aria-hidden />
        Receive payment
      </Link>
    </Button>
  ) : undefined;
  return (
    <>
      <PageHeader
        title="Collections"
        description="Money customers paid against their credit, and the bills each payment settled."
        primaryAction={receive}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(payment) => payment.id}
        onOpen={(payment) => router.push(`/credit/collections/${payment.id}`)}
        caption="Collections"
        exportName="collections"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search receipt number",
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
                  ...COLLECTION_METHODS.map((method) => ({
                    value: method,
                    label: methodLabel(method),
                  })),
                ],
                onChange: (value) => update({ method: value === "any" ? "" : value }),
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
              <Money value={paisa(payment.amountPaisa)} className="font-medium" />
            </div>
            <span className="text-sm">
              {payment.customer.name} · {methodLabel(payment.method)}
            </span>
            <span className="text-sm text-muted-foreground">
              {formatDateTime(payment.createdAt)} · {payment.branch.code}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={BadgeCent}
            title={screen.filtered ? "No payments match" : "No payments received yet"}
            description={
              screen.filtered
                ? "Try other dates or filters, or clear them."
                : "When a credit customer pays at any branch, the payment and the bills it settled are listed here."
            }
            action={
              screen.filtered ? (
                <Button variant="outline" onClick={screen.clearFilters}>
                  Clear filters
                </Button>
              ) : (
                receive
              )
            }
          />
        }
      />
    </>
  );
}

// Receive a payment --------------------------------------------------------------------------------

type Allocation = Readonly<Record<string, Paisa | null>>;

/** The chosen bills as the API wants them, and whether they add up to the amount. */
export function allocationsOf(
  chosen: Allocation,
  amount: Paisa | null,
): { allocations: { itemId: string; amountPaisa: number }[]; total: Paisa; matches: boolean } {
  const allocations = Object.entries(chosen).flatMap(([itemId, value]) =>
    value !== null && value > 0 ? [{ itemId, amountPaisa: value }] : [],
  );
  const total = addPaisa(...allocations.map((entry) => paisa(entry.amountPaisa)));
  return { allocations, total, matches: amount !== null && total === amount };
}

function BillsToSettle({
  customerId,
  amount,
  chosen,
  onChange,
  error,
}: {
  customerId: string;
  amount: Paisa | null;
  chosen: Allocation;
  onChange: (chosen: Allocation) => void;
  error: string | null;
}) {
  const items = useQuery({
    queryKey: ["credit", "items", customerId, { status: "open", sort: "due" }],
    queryFn: () =>
      api.list<CreditItemDto>(`/credit-accounts/${customerId}/items`, {
        query: { status: "open", pageSize: 100 },
      }),
  });
  if (items.isPending) return <PageSkeleton />;
  if (items.isError) return <ErrorState error={items.error} onRetry={() => void items.refetch()} />;
  if (items.data.data.length === 0)
    return <p className="text-sm text-muted-foreground">No unpaid bills.</p>;
  const { total } = allocationsOf(chosen, amount);
  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col divide-y rounded-lg border">
        {items.data.data.map((item) => (
          <li
            key={item.id}
            className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <span className="flex min-w-0 flex-col text-sm">
              <span className="font-mono">{item.reference}</span>
              <span className="text-muted-foreground">
                Due {formatDate(item.dueDate)}
                {item.daysOverdue > 0 ? ` · ${item.daysOverdue} days late` : ""} · owes{" "}
                <Money value={paisa(item.outstandingPaisa)} className="text-inherit" />
              </span>
            </span>
            <div className="flex items-center gap-2">
              <MoneyInput
                aria-label={`Pay towards ${item.reference}`}
                value={chosen[item.id] ?? null}
                onChange={(value) => onChange({ ...chosen, [item.id]: value })}
                className="w-36"
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onChange({ ...chosen, [item.id]: paisa(item.outstandingPaisa) })}
              >
                All
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <p className="text-sm">
        Chosen <Money value={total} /> of{" "}
        {amount === null ? "the amount" : <Money value={amount} />}
      </p>
      {error ? (
        <p role="alert" className="text-sm font-medium text-destructive-strong">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function ReceiveForm({ initialCustomerId }: { initialCustomerId: string | null }) {
  const router = useRouter();
  const [id] = useState(() => uuidv7());
  const [account, setAccount] = useState<CreditAccountDto | null>(null);
  const initial = useQuery({
    queryKey: ["credit", "account", initialCustomerId ?? ""],
    queryFn: () => api.get<CreditAccountDto>(`/credit-accounts/${initialCustomerId ?? ""}`),
    enabled: initialCustomerId !== null && account === null,
  });
  const current = account ?? initial.data ?? null;
  const [method, setMethod] = useState<CollectionMethod>("cash");
  const [amount, setAmount] = useState<Paisa | null>(null);
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [mode, setMode] = useState<"oldest" | "chosen">("oldest");
  const [chosen, setChosen] = useState<Allocation>({});
  const [errors, setErrors] = useState<{
    customer?: string;
    amount?: string;
    reference?: string;
    allocations?: string;
    form?: string;
  }>({});
  const receive = useMoneyMutation<CustomerPaymentDto>();

  const submit = async () => {
    const next: typeof errors = {};
    if (!current) next.customer = "Choose the customer";
    if (amount === null || amount <= 0) next.amount = "Enter the amount received";
    else if (current && amount > current.balancePaisa) next.amount = "More than the customer owes";
    if (method !== "cash" && reference.trim().length === 0)
      next.reference = "Give the transaction or approval reference";
    const allocation = allocationsOf(chosen, amount);
    if (mode === "chosen" && !allocation.matches)
      next.allocations = "The bills chosen must add up to the amount";
    setErrors(next);
    if (Object.keys(next).length > 0 || !current || amount === null) return;
    try {
      const payment = await receive.mutateAsync({
        path: "/customer-payments",
        body: {
          id,
          customerId: current.customer.id,
          method,
          amountPaisa: amount,
          reference: reference.trim() || null,
          notes: notes.trim() || null,
          allocations: mode === "chosen" ? allocation.allocations : [],
        },
      });
      toast.success(`Payment ${payment.number} received`);
      router.push(`/credit/collections/${payment.id}`);
    } catch (error) {
      const issues = error instanceof ApiError ? error.fieldErrors : [];
      const at = (path: string) => issues.find((issue) => issue.path.startsWith(path))?.message;
      setErrors({
        ...(at("amountPaisa") ? { amount: at("amountPaisa") } : {}),
        ...(at("reference") ? { reference: at("reference") } : {}),
        ...(at("allocations") ? { allocations: at("allocations") } : {}),
        form: errorMessage(error),
      });
    }
  };

  return (
    <>
      <PageHeader
        title="Receive payment"
        breadcrumbs={[
          { label: "Credit", href: "/credit" },
          { label: "Collections", href: "/credit/collections" },
          { label: "Receive" },
        ]}
        description="Take a credit customer's payment at this branch. Cash goes into your open shift's drawer."
      />
      <form
        noValidate
        className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div className="flex min-w-0 flex-col gap-4">
          <Field id="collection-customer" label="Customer" required error={errors.customer}>
            <EntityPicker<CreditAccountDto>
              id="collection-customer"
              value={current}
              onChange={(value) => {
                setErrors((current) => ({ ...current, customer: undefined }));
                setChosen({});
                setAccount(value);
              }}
              search={async (q) =>
                (
                  await api.list<CreditAccountDto>("/credit-accounts", {
                    query: { q, withBalance: "true", pageSize: 20 },
                  })
                ).data
              }
              getKey={(value) => value.customer.id}
              renderOption={(value) => (
                <span className="flex w-full justify-between gap-2">
                  <span className="truncate">
                    {value.customer.name}{" "}
                    <span className="text-muted-foreground">{value.customer.code}</span>
                  </span>
                  <Money value={paisa(value.balancePaisa)} />
                </span>
              )}
              renderValue={(value) => `${value.customer.name} (${value.customer.code})`}
              placeholder="Search customers who owe"
              queryKey={["credit", "picker"]}
              invalid={Boolean(errors.customer)}
            />
          </Field>
          {current ? (
            <Alert
              tone={current.overdueSince ? "warning" : "info"}
              title={
                <>
                  Owes <Money value={paisa(current.balancePaisa)} className="text-inherit" /> in{" "}
                  {current.openItemCount} bill{current.openItemCount === 1 ? "" : "s"}
                </>
              }
            >
              {current.overdueSince
                ? `Overdue since ${formatDate(current.overdueSince)}.`
                : "Nothing overdue."}
            </Alert>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="collection-method" label="Paid by" required>
              <SelectControl
                id="collection-method"
                value={method}
                onChange={(value) => {
                  setErrors((current) => ({ ...current, reference: undefined }));
                  setMethod(value as CollectionMethod);
                }}
                placeholder="Method"
                options={COLLECTION_METHODS.map((value) => ({
                  value,
                  label: methodLabel(value),
                }))}
              />
            </Field>
            <Field id="collection-amount" label="Amount" required error={errors.amount}>
              <div className="flex gap-2">
                <MoneyInput
                  id="collection-amount"
                  value={amount}
                  onChange={(value) => {
                    setErrors((current) => ({ ...current, amount: undefined }));
                    setAmount(value);
                  }}
                  aria-invalid={errors.amount ? true : undefined}
                  className="flex-1"
                />
                {current ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setAmount(paisa(current.balancePaisa))}
                  >
                    All owed
                  </Button>
                ) : null}
              </div>
            </Field>
          </div>
          {method === "cash" ? null : (
            <Field
              id="collection-reference"
              label="Transaction or approval reference"
              required
              error={errors.reference}
            >
              <Input
                id="collection-reference"
                value={reference}
                maxLength={60}
                autoComplete="off"
                onChange={(event) => {
                  setErrors((current) => ({ ...current, reference: undefined }));
                  setReference(event.target.value);
                }}
                aria-invalid={errors.reference ? true : undefined}
                className="font-mono"
              />
            </Field>
          )}
          <Field id="collection-notes" label="Note">
            <Textarea
              id="collection-notes"
              value={notes}
              maxLength={300}
              onChange={(event) => setNotes(event.target.value)}
            />
          </Field>
          {current ? (
            <fieldset className="flex flex-col gap-3">
              <legend className="mb-2 text-sm font-medium">Which bills it pays</legend>
              <SelectControl
                id="collection-mode"
                ariaLabel="Which bills it pays"
                value={mode}
                onChange={(value) => {
                  setErrors((current) => ({ ...current, allocations: undefined }));
                  setMode(value as "oldest" | "chosen");
                }}
                placeholder="Bills"
                options={[
                  { value: "oldest", label: "Oldest bills first" },
                  { value: "chosen", label: "Bills I choose" },
                ]}
              />
              {mode === "chosen" ? (
                <BillsToSettle
                  customerId={current.customer.id}
                  amount={amount}
                  chosen={chosen}
                  onChange={(next) => {
                    setErrors((current) => ({ ...current, allocations: undefined }));
                    setChosen(next);
                  }}
                  error={errors.allocations ?? null}
                />
              ) : null}
            </fieldset>
          ) : null}
        </div>
        <Card className="self-start">
          <CardHeader>
            <CardTitle className="text-base">Receiving</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <p className="text-3xl font-semibold">
              <Money value={amount ?? paisa(0)} />
            </p>
            <p className="text-sm text-muted-foreground">
              {methodLabel(method)}
              {current ? ` from ${current.customer.name}` : ""}.
              {method === "cash" ? " The cash goes into your drawer." : ""}
            </p>
            <FormError message={errors.form ?? null} />
            <Button type="submit" disabled={receive.isPending} aria-busy={receive.isPending}>
              <HandCoins aria-hidden />
              Receive
            </Button>
            <Button variant="outline" asChild>
              <Link href="/credit/collections">Cancel</Link>
            </Button>
          </CardContent>
        </Card>
      </form>
    </>
  );
}

export function CollectionNew() {
  const params = useSearchParams();
  return <ReceiveForm initialCustomerId={params.get("customer")} />;
}

/** One payment received: the bills it settled. */
export function CollectionPage({ id }: { id: string }) {
  const payment = useCollection(id);
  if (payment.isPending) return <PageSkeleton />;
  if (payment.isError)
    return <ErrorState error={payment.error} onRetry={() => void payment.refetch()} />;
  const data = payment.data;
  return (
    <DocumentPage
      title={<span className="font-mono">{data.number}</span>}
      breadcrumbs={[
        { label: "Credit", href: "/credit" },
        { label: "Collections", href: "/credit/collections" },
        { label: data.number },
      ]}
      facts={[
        { label: "Received", value: formatDateTime(data.createdAt) },
        {
          label: "Customer",
          value: (
            <Link href={`/credit/${data.customer.id}`} className="hover:underline">
              {data.customer.name}
            </Link>
          ),
        },
        { label: "Paid by", value: methodLabel(data.method) },
        { label: "Amount", value: <Money value={paisa(data.amountPaisa)} /> },
      ]}
      tabs={[
        {
          value: "bills",
          label: "Bills settled",
          content: (
            <div className="flex flex-col gap-4">
              <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-muted-foreground">Taken at</dt>
                  <dd>
                    {data.branch.code} · {data.branch.name}
                    {data.createdBy ? ` · by ${data.createdBy.name}` : ""}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Business day</dt>
                  <dd>{formatDate(data.businessDate)}</dd>
                </div>
                {data.reference ? (
                  <div>
                    <dt className="text-muted-foreground">Reference</dt>
                    <dd className="font-mono">{data.reference}</dd>
                  </div>
                ) : null}
                {data.shiftId ? (
                  <div>
                    <dt className="text-muted-foreground">Cash drawer</dt>
                    <dd>
                      <Link
                        href={`/shifts/${data.shiftId}`}
                        className="text-primary hover:underline"
                      >
                        Shift
                      </Link>
                    </dd>
                  </div>
                ) : null}
                {data.notes ? (
                  <div className="sm:col-span-2">
                    <dt className="text-muted-foreground">Note</dt>
                    <dd>{data.notes}</dd>
                  </div>
                ) : null}
              </dl>
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <caption className="sr-only">Bills settled</caption>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>Bill</TableHead>
                      <TableHead className="text-right">Paid off</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.allocations.map((allocation) => (
                      <TableRow key={allocation.itemId}>
                        <TableCell className="font-mono">{allocation.reference}</TableCell>
                        <TableCell className="text-right">
                          <Money value={paisa(allocation.amountPaisa)} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          ),
        },
      ]}
      timeline={{ entityType: "customer_payment", entityId: data.id }}
    />
  );
}
