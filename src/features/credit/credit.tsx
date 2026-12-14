"use client";

import {
  addPaisa,
  businessDateOf,
  CREDIT_ACCOUNT_STATUS_LABELS,
  CREDIT_ACCOUNT_TYPE_LABELS,
  formatBdPhone,
  paisa,
  uuidv7,
  type CreditAccountDto,
  type CreditAccountStatus,
  type CreditItemDto,
  type CreditLimitChangeDto,
  type CustomerDto,
  type CustomerLedgerPageDto,
  type CustomerLedgerType,
  type Paisa,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  BellRing,
  BookOpen,
  CreditCard,
  Eraser,
  FilePlus2,
  HandCoins,
  Gauge,
  MapPin,
  PauseCircle,
  Pencil,
  Plus,
  Scale,
  Send,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { EntityPicker, CREATE_CUSTOMER } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useSession } from "@/features/auth/session";
import { customerKeys, useCustomerMutation } from "@/features/customers/api";
import { errorMessage, isStale } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { ApiError, api } from "@/lib/api";
import {
  CreditScopeFields,
  DEFAULT_SCOPE,
  describeScope,
  scopeOf,
  scopeProblems,
  type CreditScope,
} from "./credit-scope";
import { StatementPdfButton, WriteOffForm } from "./reports";
import { AccountLimitReview } from "./limit-review";
import { AccountMonthInvoices } from "./month-invoices";
import { AccountMandates } from "./mandates";
import { DueReminderDialog } from "./due-reminder";
import { AccountOnlinePayments, SendStatementForm } from "./remote-history";
import { AccountTransferClaims } from "./transfer-claims";
import { limitChangeReason } from "./limit-review-model";
import { formatDate, formatDateTime } from "@/lib/format";

const creditKeys = {
  all: ["credit"] as const,
  list: (query: object) => ["credit", "list", query] as const,
  account: (id: string) => ["credit", "account", id] as const,
  limits: (id: string) => ["credit", "limits", id] as const,
  ledger: (id: string, query: object) => ["credit", "ledger", id, query] as const,
  items: (id: string, query: object) => ["credit", "items", id, query] as const,
};

const TONE = { active: "success", hold: "warning", blocked: "destructive" } as const;

/** CRD-18: a hold the system put on (overdue or over the limit) says so; it lifts by itself. */
export function creditStatusLabel(status: CreditAccountStatus, autoHold: boolean): string {
  return status === "hold" && autoHold
    ? `${CREDIT_ACCOUNT_STATUS_LABELS[status]} (automatic)`
    : CREDIT_ACCOUNT_STATUS_LABELS[status];
}

export function CreditStatusBadge({
  status,
  autoHold = false,
}: {
  status: CreditAccountStatus;
  autoHold?: boolean | undefined;
}) {
  return <Badge tone={TONE[status]}>{creditStatusLabel(status, autoHold)}</Badge>;
}

const LEDGER_LABELS: Readonly<Record<CustomerLedgerType, string>> = {
  opening: "Opening balance",
  sale: "Credit sale",
  return: "Return",
  void: "Void",
  payment: "Payment",
  adjustment: "Adjustment",
  write_off: "Write-off",
};

function useCreditMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { method: "post" | "patch" | "put"; path: string; body?: unknown }) =>
      api[input.method]<CreditAccountDto>(input.path, input.body),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: creditKeys.all }),
        queryClient.invalidateQueries({ queryKey: customerKeys.all }),
      ]),
  });
}

const columns: ColumnDef<CreditAccountDto>[] = [
  {
    id: "name",
    header: "Customer",
    cell: ({ row }) => (
      <span className="flex min-w-40 flex-col">
        <Link href={`/credit/${row.original.customer.id}`} className="font-medium hover:underline">
          {row.original.customer.name}
        </Link>
        <span className="text-xs text-muted-foreground">
          <span className="font-mono">{row.original.customer.code}</span>
          {row.original.customer.phone ? ` · ${formatBdPhone(row.original.customer.phone)}` : ""}
        </span>
      </span>
    ),
    meta: { label: "Customer", sortField: "name", csv: (account) => account.customer.name },
  },
  {
    id: "balance",
    header: "Owes",
    cell: ({ row }) => <Money value={paisa(row.original.balancePaisa)} className="font-medium" />,
    meta: {
      label: "Owes",
      align: "right",
      sortField: "balance",
      csv: (account) => account.balancePaisa,
    },
  },
  {
    id: "limit",
    header: "Limit",
    cell: ({ row }) => <Money value={paisa(row.original.limitPaisa)} />,
    meta: {
      label: "Limit",
      align: "right",
      lowPriority: true,
      csv: (account) => account.limitPaisa,
    },
  },
  {
    id: "type",
    header: "Type",
    cell: ({ row }) =>
      CREDIT_ACCOUNT_TYPE_LABELS[row.original.accountType ?? "household"].split(" (")[0],
    meta: {
      label: "Type",
      lowPriority: true,
      csv: (account) => account.accountType ?? "household",
    },
  },
  {
    id: "available",
    header: "Available",
    cell: ({ row }) => <Money value={paisa(row.original.availablePaisa)} />,
    meta: { label: "Available", align: "right", csv: (account) => account.availablePaisa },
  },
  {
    id: "overdue",
    header: "Overdue since",
    cell: ({ row }) =>
      row.original.overdueSince ? (
        <span
          className={
            row.original.overdueBlocked
              ? "font-medium text-destructive-strong"
              : "text-warning-strong"
          }
        >
          {formatDate(row.original.overdueSince)}
        </span>
      ) : (
        "—"
      ),
    meta: {
      label: "Overdue since",
      sortField: "overdueSince",
      csv: (account) => account.overdueSince ?? "",
    },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => (
      <CreditStatusBadge status={row.original.status} autoHold={row.original.autoHold} />
    ),
    meta: {
      label: "Status",
      csv: (account) => creditStatusLabel(account.status, account.autoHold ?? false),
    },
  },
];

const searchCustomers = async (q: string) =>
  (await api.list<CustomerDto>("/customers", { query: { q, status: "active", pageSize: 20 } }))
    .data;

export function OpenAccountForm({
  customer,
  onDone,
  onCancel,
}: {
  customer: (Pick<CustomerDto, "id" | "name"> & { givenName?: string | null }) | null;
  onDone: (customerId: string) => void;
  onCancel?: () => void;
}) {
  const mutation = useCreditMutation();
  const naming = useCustomerMutation();
  const [picked, setPicked] = useState<
    (Pick<CustomerDto, "id" | "name" | "code"> & { givenName: string | null }) | null
  >(null);
  // D-276: a customer known only by a number gives a name before credit is opened.
  const [customerName, setCustomerName] = useState("");
  const [askName, setAskName] = useState(false);
  const [limit, setLimit] = useState<Paisa | null>(null);
  const [terms, setTerms] = useState("30");
  const [grace, setGrace] = useState("0");
  const [reason, setReason] = useState("");
  const [scope, setScope] = useState<CreditScope>(DEFAULT_SCOPE);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const who = customer ?? picked;
  const needsName = askName || (who !== null && who.givenName === null);
  const pending = mutation.isPending || naming.isPending;
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const problems: Record<string, string> = {};
        if (!who) problems.customer = "Choose the customer";
        if (limit === null) problems.limit = "Enter the credit limit";
        const termsDays = Number(terms);
        const graceDays = Number(grace);
        if (!/^\d+$/.test(terms) || termsDays > 365) problems.terms = "0 to 365 days";
        if (!/^\d+$/.test(grace) || graceDays > 365) problems.grace = "0 to 365 days";
        if (!reason.trim()) problems.reason = "Say why credit is given";
        if (needsName && !customerName.trim()) {
          problems.customerName = "A credit account needs the customer's name";
        }
        Object.assign(problems, scopeProblems(scope));
        setErrors(problems);
        if (Object.values(problems).some(Boolean) || !who) return;
        // mutateAsync: the account query refreshes and this form unmounts before mutate's own
        // callbacks would run, which React Query then skips.
        const name = customerName.trim();
        const named = needsName
          ? naming.mutateAsync({ method: "patch", path: `/customers/${who.id}`, body: { name } })
          : Promise.resolve();
        named
          .then(() =>
            mutation.mutateAsync({
              method: "post",
              path: "/credit-accounts",
              body: {
                customerId: who.id,
                limitPaisa: limit,
                termsDays,
                graceDays,
                ...scope,
                reason: reason.trim(),
              },
            }),
          )
          .then(
            () => {
              toast.success(`Credit account opened for ${needsName ? name : who.name}`);
              onDone(who.id);
            },
            (error: unknown) => {
              if (error instanceof ApiError && error.rule === "CUSTOMER_NAME_REQUIRED") {
                setAskName(true);
              }
              setFormError(errorMessage(error));
            },
          );
      }}
    >
      <FormError message={formError} />
      {customer ? null : (
        <Field id="credit-customer" label="Customer" required error={errors.customer}>
          <EntityPicker<CustomerDto>
            create={CREATE_CUSTOMER}
            id="credit-customer"
            value={null}
            onChange={(value) => {
              setErrors((all) => ({ ...all, customer: "" }));
              setPicked(
                value
                  ? { id: value.id, name: value.name, code: value.code, givenName: value.givenName }
                  : null,
              );
              setAskName(false);
            }}
            search={searchCustomers}
            getKey={(value) => value.id}
            renderOption={(value) => (
              <span className="flex min-w-0 flex-col">
                <span className="truncate">{value.name}</span>
                <span className="text-xs text-muted-foreground">
                  <span className="font-mono">{value.code}</span>
                  {value.phone ? ` · ${formatBdPhone(value.phone)}` : ""}
                  {value.credit ? " · has an account" : ""}
                </span>
              </span>
            )}
            renderValue={(value) => value.name}
            placeholder={picked ? `${picked.code} · ${picked.name}` : "Search name or phone"}
            queryKey={["customers", "picker"]}
            invalid={Boolean(errors.customer)}
          />
        </Field>
      )}
      {needsName ? (
        <Field
          id="credit-customer-name"
          label="Customer's name"
          required
          hint="Known only by a mobile number so far. Statements and reminders carry this name."
          error={errors.customerName}
        >
          <Input
            id="credit-customer-name"
            value={customerName}
            onChange={(event) => setCustomerName(event.target.value)}
            maxLength={120}
            autoComplete="off"
          />
        </Field>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-3">
        <Field id="credit-limit" label="Credit limit" required error={errors.limit}>
          <MoneyInput id="credit-limit" value={limit} onChange={setLimit} />
        </Field>
        <Field
          id="credit-terms"
          label="Days to pay"
          hint="Due after each bill"
          error={errors.terms}
        >
          <Input
            id="credit-terms"
            inputMode="numeric"
            value={terms}
            onChange={(event) => setTerms(event.target.value.replace(/\D/g, "").slice(0, 3))}
            className="text-right tabular-nums"
          />
        </Field>
        <Field
          id="credit-grace"
          label="Grace days"
          hint="Overdue before credit stops"
          error={errors.grace}
        >
          <Input
            id="credit-grace"
            inputMode="numeric"
            value={grace}
            onChange={(event) => setGrace(event.target.value.replace(/\D/g, "").slice(0, 3))}
            className="text-right tabular-nums"
          />
        </Field>
      </div>
      <CreditScopeFields
        idPrefix="credit-scope"
        value={scope}
        onChange={(next) => {
          setScope(next);
          setErrors((all) => ({ ...all, channels: "" }));
        }}
        errors={errors}
      />
      <Field id="credit-reason" label="Reason" required error={errors.reason}>
        <Input
          id="credit-reason"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          maxLength={300}
          placeholder="e.g. Regular customer since 2019, known to the manager"
        />
      </Field>
      <DialogFooter>
        {onCancel ? (
          <Button type="button" variant="outline" onClick={onCancel} disabled={pending}>
            Cancel
          </Button>
        ) : null}
        <Button type="submit" disabled={pending} aria-busy={pending}>
          {pending ? "Opening…" : "Open credit account"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** CRD-01…05: customers who buy on credit (baki), what they owe and who is overdue. */
export function CreditAccountsList() {
  const router = useRouter();
  const { can } = useSession();
  const [opening, setOpening] = useState(false);
  const [openKey, setOpenKey] = useState(0);
  const screen = useListScreen<CreditAccountDto>({
    screen: "credit.accounts",
    path: "/credit-accounts",
    queryKey: (query) => creditKeys.list(query),
    sort: "name",
    filters: { status: "all", overdue: "", withBalance: "" },
  });
  const { state, update } = screen;
  const addButton = can("credit.account.manage") ? (
    <Button
      onClick={() => {
        setOpenKey((key) => key + 1);
        setOpening(true);
      }}
    >
      <Plus aria-hidden />
      Open account
    </Button>
  ) : undefined;
  return (
    <>
      <PageHeader
        title="Credit (baki)"
        description="Customers who buy now and pay later, up to a limit; overdue accounts stop new credit."
        primaryAction={addButton}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(account) => account.customer.id}
        onOpen={(account) => router.push(`/credit/${account.customer.id}`)}
        caption="Credit accounts"
        exportName="credit-accounts"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search name, phone or code",
            }}
            filters={[
              {
                key: "overdue",
                label: "Overdue",
                value: state.filters.overdue ?? "",
                options: [
                  { value: "", label: "Overdue or not" },
                  { value: "true", label: "Overdue only" },
                ],
                onChange: (overdue) => update({ overdue }),
              },
              {
                key: "withBalance",
                label: "Balance",
                value: state.filters.withBalance ?? "",
                options: [
                  { value: "", label: "Any balance" },
                  { value: "true", label: "Owes something" },
                ],
                onChange: (withBalance) => update({ withBalance }),
              },
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "all",
                options: [
                  { value: "all", label: "Any status" },
                  ...(Object.keys(CREDIT_ACCOUNT_STATUS_LABELS) as CreditAccountStatus[]).map(
                    (value) => ({
                      value,
                      label: CREDIT_ACCOUNT_STATUS_LABELS[value],
                    }),
                  ),
                ],
                onChange: (status) => update({ status }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(account) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 truncate font-medium">{account.customer.name}</span>
              <CreditStatusBadge status={account.status} autoHold={account.autoHold} />
            </div>
            <span className="flex flex-wrap justify-between gap-x-2 text-sm text-muted-foreground">
              <span>
                Limit <Money value={paisa(account.limitPaisa)} />
                {account.overdueSince ? ` · overdue since ${formatDate(account.overdueSince)}` : ""}
              </span>
              <Money value={paisa(account.balancePaisa)} className="font-medium text-foreground" />
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={CreditCard}
            title={screen.filtered ? "No accounts match" : "No credit accounts yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Open an account for a trusted customer to let them buy on baki up to a limit."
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
      <Dialog open={opening} onOpenChange={setOpening}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Open a credit account</DialogTitle>
            <DialogDescription>
              The customer can then buy on credit up to the limit.
            </DialogDescription>
          </DialogHeader>
          <OpenAccountForm
            key={openKey}
            customer={null}
            onCancel={() => setOpening(false)}
            onDone={(customerId) => {
              setOpening(false);
              router.push(`/credit/${customerId}`);
            }}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

// Account page --------------------------------------------------------------------------------------

type Editing = "terms" | "scope" | "limit" | "status" | "opening" | "adjust" | null;

interface LimitPreset {
  readonly limitPaisa: number;
  readonly reason: string;
}

function AccountDialog({
  account,
  kind,
  preset,
  onClose,
}: {
  account: CreditAccountDto;
  kind: Exclude<Editing, null>;
  /** CRD-21: a limit review suggestion being applied. */
  preset?: LimitPreset | null;
  onClose: () => void;
}) {
  const { can } = useSession();
  const mutation = useCreditMutation();
  const [id] = useState(() => uuidv7());
  const [limit, setLimit] = useState<Paisa | null>(paisa(preset?.limitPaisa ?? account.limitPaisa));
  const [terms, setTerms] = useState(String(account.termsDays));
  const [grace, setGrace] = useState(String(account.graceDays));
  const [scope, setScope] = useState<CreditScope>(() => scopeOf(account));
  const [status, setStatus] = useState<CreditAccountStatus>(
    account.status === "active" ? "hold" : "active",
  );
  const [amount, setAmount] = useState<Paisa | null>(null);
  const [direction, setDirection] = useState<"debit" | "credit">("debit");
  const [dueDate, setDueDate] = useState("");
  const [reference, setReference] = useState("");
  const [reason, setReason] = useState(preset?.reason ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const today = businessDateOf(new Date());
  const titles = {
    terms: [
      "Change payment terms",
      "New credit sales use them; bills already given keep their due date.",
    ],
    scope: [
      "Account type and where it may buy",
      "Credit bills at another branch, in another channel or above the per-bill maximum are refused; no manager can lift these.",
    ],
    limit: ["Change the credit limit", "Kept in the limit history with your name and reason."],
    status: [
      "Change the account status",
      "On hold stops new credit sales but still takes payments; blocked closes the account.",
    ],
    opening: [
      "Add an old balance",
      "A debt from before SuperShop (the paper baki khata), with its own due date.",
    ],
    adjust: [
      "Adjust the balance",
      "A correction with a reason. Lowering what the customer owes is a write-off.",
    ],
  } as const;

  const submit = () => {
    const problems: Record<string, string> = {};
    let request: { method: "post" | "patch"; path: string; body: unknown } | null = null;
    const base = `/credit-accounts/${account.customer.id}`;
    if (kind === "terms") {
      if (!/^\d+$/.test(terms) || Number(terms) > 365) problems.terms = "0 to 365 days";
      if (!/^\d+$/.test(grace) || Number(grace) > 365) problems.grace = "0 to 365 days";
      request = {
        method: "patch",
        path: base,
        body: {
          termsDays: Number(terms),
          graceDays: Number(grace),
          ifUnmodifiedSince: account.updatedAt,
        },
      };
    } else if (kind === "scope") {
      Object.assign(problems, scopeProblems(scope));
      request = {
        method: "patch",
        path: base,
        body: { ...scope, ifUnmodifiedSince: account.updatedAt },
      };
    } else if (kind === "limit") {
      if (limit === null) problems.limit = "Enter the new limit";
      if (!reason.trim()) problems.reason = "Say why";
      request = {
        method: "post",
        path: `${base}/limit`,
        body: { limitPaisa: limit, reason: reason.trim(), ifUnmodifiedSince: account.updatedAt },
      };
    } else if (kind === "status") {
      if (!reason.trim()) problems.reason = "Say why";
      request = { method: "post", path: `${base}/status`, body: { status, reason: reason.trim() } };
    } else {
      if (amount === null || amount <= 0) problems.amount = "Enter the amount";
      if (!reference.trim()) problems.reference = "Give the bill or khata reference";
      if (!reason.trim()) problems.reason = "Say why";
      const needsDue = kind === "opening" || direction === "debit";
      if (needsDue && !dueDate) problems.dueDate = "When it was or is due";
      request =
        kind === "opening"
          ? {
              method: "post",
              path: `${base}/opening-balances`,
              body: {
                id,
                amountPaisa: amount,
                dueDate,
                reference: reference.trim(),
                reason: reason.trim(),
              },
            }
          : {
              method: "post",
              path: `${base}/adjustments`,
              body: {
                id,
                direction,
                amountPaisa: amount,
                dueDate: direction === "debit" ? dueDate : null,
                reference: reference.trim(),
                reason: reason.trim(),
              },
            };
    }
    setErrors(problems);
    if (Object.values(problems).some(Boolean) || !request) return;
    mutation.mutate(request, {
      onSuccess: () => {
        toast.success("Saved");
        onClose();
      },
      onError: (error) =>
        setFormError(
          isStale(error)
            ? "Someone else changed this account. Close this and try again."
            : errorMessage(error),
        ),
    });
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
        <DialogTitle>{titles[kind][0]}</DialogTitle>
        <DialogDescription>{titles[kind][1]}</DialogDescription>
      </DialogHeader>
      <FormError message={formError} />
      {kind === "terms" ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="acc-terms" label="Days to pay" error={errors.terms}>
            <Input
              id="acc-terms"
              inputMode="numeric"
              value={terms}
              onChange={(event) => setTerms(event.target.value.replace(/\D/g, "").slice(0, 3))}
              className="text-right tabular-nums"
            />
          </Field>
          <Field id="acc-grace" label="Grace days" error={errors.grace}>
            <Input
              id="acc-grace"
              inputMode="numeric"
              value={grace}
              onChange={(event) => setGrace(event.target.value.replace(/\D/g, "").slice(0, 3))}
              className="text-right tabular-nums"
            />
          </Field>
        </div>
      ) : null}
      {kind === "scope" ? (
        <CreditScopeFields idPrefix="acc-scope" value={scope} onChange={setScope} errors={errors} />
      ) : null}
      {kind === "limit" ? (
        <Field
          id="acc-limit"
          label="New limit"
          hint={
            <>
              Now <Money value={paisa(account.limitPaisa)} />; owes{" "}
              <Money value={paisa(account.balancePaisa)} />.
            </>
          }
          error={errors.limit}
        >
          <MoneyInput id="acc-limit" value={limit} onChange={setLimit} />
        </Field>
      ) : null}
      {kind === "status" ? (
        <Field id="acc-status" label="Status">
          <SelectControl
            id="acc-status"
            value={status}
            onChange={(value) => setStatus(value as CreditAccountStatus)}
            placeholder="Status"
            options={(Object.keys(CREDIT_ACCOUNT_STATUS_LABELS) as CreditAccountStatus[])
              .filter((value) => value !== account.status)
              .map((value) => ({ value, label: CREDIT_ACCOUNT_STATUS_LABELS[value] }))}
          />
        </Field>
      ) : null}
      {kind === "adjust" ? (
        <Field id="acc-direction" label="Change">
          <SelectControl
            id="acc-direction"
            value={direction}
            onChange={(value) => setDirection(value as "debit" | "credit")}
            placeholder="Change"
            options={[
              { value: "debit", label: "Add to what they owe" },
              ...(can("credit.write_off")
                ? [{ value: "credit", label: "Lower what they owe (correction)" }]
                : []),
            ]}
          />
        </Field>
      ) : null}
      {kind === "opening" || kind === "adjust" ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="acc-amount" label="Amount" required error={errors.amount}>
            <MoneyInput id="acc-amount" value={amount} onChange={setAmount} />
          </Field>
          {kind === "opening" || direction === "debit" ? (
            <Field id="acc-due" label="Due date" required error={errors.dueDate}>
              <Input
                id="acc-due"
                type="date"
                value={dueDate}
                onChange={(event) => setDueDate(event.target.value)}
                max={kind === "adjust" ? undefined : today}
              />
            </Field>
          ) : null}
          <Field
            id="acc-reference"
            label="Reference"
            required
            error={errors.reference}
            className="sm:col-span-2"
          >
            <Input
              id="acc-reference"
              value={reference}
              onChange={(event) => setReference(event.target.value)}
              maxLength={60}
              placeholder="e.g. Khata page 14"
            />
          </Field>
        </div>
      ) : null}
      {kind !== "terms" && kind !== "scope" ? (
        <Field id="acc-reason" label="Reason" required error={errors.reason}>
          <Input
            id="acc-reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={300}
          />
        </Field>
      ) : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={mutation.isPending}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          {mutation.isPending ? "Saving…" : "Save"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function Statement({ account }: { account: CreditAccountDto }) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const ledger = useQuery({
    queryKey: creditKeys.ledger(account.customer.id, { from, to, page }),
    queryFn: () =>
      api.getPage<CustomerLedgerPageDto>(`/credit-accounts/${account.customer.id}/ledger`, {
        query: { from, to, page, pageSize: 50 },
      }),
    placeholderData: (previous) => previous,
  });
  const meta = ledger.data?.meta;
  const pages = meta ? Math.max(1, Math.ceil(meta.total / meta.pageSize)) : 1;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-2" data-print="hide">
        <Field id="statement-from" label="From">
          <Input
            id="statement-from"
            type="date"
            value={from}
            onChange={(event) => {
              setPage(1);
              setFrom(event.target.value);
            }}
          />
        </Field>
        <Field id="statement-to" label="To">
          <Input
            id="statement-to"
            type="date"
            value={to}
            onChange={(event) => {
              setPage(1);
              setTo(event.target.value);
            }}
          />
        </Field>
        <StatementPdfButton customerId={account.customer.id} from={from} to={to} />
      </div>
      {ledger.isPending ? (
        <PageSkeleton />
      ) : ledger.isError ? (
        <ErrorState error={ledger.error} onRetry={() => void ledger.refetch()} />
      ) : ledger.data.data.entries.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="No entries"
          description={
            from || to
              ? "Nothing in these dates."
              : "Credit sales, payments and adjustments appear here."
          }
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <caption className="sr-only">Statement</caption>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Date</TableHead>
                  <TableHead>Entry</TableHead>
                  <TableHead className="text-right">Charged</TableHead>
                  <TableHead className="text-right">Paid / credited</TableHead>
                  <TableHead className="text-right">Balance</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={4} className="text-muted-foreground">
                    Brought forward
                  </TableCell>
                  <TableCell className="text-right">
                    <Money value={paisa(ledger.data.data.openingBalancePaisa)} />
                  </TableCell>
                </TableRow>
                {ledger.data.data.entries.map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell className="whitespace-nowrap tabular-nums">
                      {formatDate(entry.businessDate)}
                    </TableCell>
                    <TableCell>
                      <span className="flex min-w-44 flex-col">
                        <span>{LEDGER_LABELS[entry.type]}</span>
                        <span className="text-xs text-muted-foreground">
                          {[
                            entry.branch?.code,
                            entry.note,
                            entry.dueDate ? `due ${formatDate(entry.dueDate)}` : null,
                            entry.createdBy?.name,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </span>
                    </TableCell>
                    <TableCell className="text-right">
                      {entry.debitPaisa > 0 ? <Money value={paisa(entry.debitPaisa)} /> : ""}
                    </TableCell>
                    <TableCell className="text-right">
                      {entry.creditPaisa > 0 ? <Money value={paisa(entry.creditPaisa)} /> : ""}
                    </TableCell>
                    <TableCell className="text-right font-medium">
                      <Money value={paisa(entry.balanceAfterPaisa)} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <p className="flex justify-end gap-2 text-sm">
            <span className="text-muted-foreground">Closing balance</span>
            <Money value={paisa(ledger.data.data.closingBalancePaisa)} className="font-semibold" />
          </p>
          {pages > 1 ? (
            <div className="flex items-center justify-end gap-2 text-sm" data-print="hide">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
              >
                Previous
              </Button>
              <span className="tabular-nums">
                {page} / {pages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= pages}
                onClick={() => setPage(page + 1)}
              >
                Next
              </Button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

function OpenItems({ account }: { account: CreditAccountDto }) {
  const [status, setStatus] = useState("open");
  const items = useQuery({
    queryKey: creditKeys.items(account.customer.id, { status }),
    queryFn: () =>
      api.list<CreditItemDto>(`/credit-accounts/${account.customer.id}/items`, {
        query: { status, pageSize: 100 },
      }),
  });
  return (
    <div className="flex flex-col gap-3">
      <div className="w-48">
        <SelectControl
          id="items-status"
          ariaLabel="Which bills"
          value={status}
          onChange={setStatus}
          placeholder="Bills"
          options={[
            { value: "open", label: "Not yet paid" },
            { value: "paid", label: "Paid" },
            { value: "written_off", label: "Written off" },
            { value: "all", label: "All bills" },
          ]}
        />
      </div>
      {items.isPending ? (
        <PageSkeleton />
      ) : items.isError ? (
        <ErrorState error={items.error} onRetry={() => void items.refetch()} />
      ) : items.data.data.length === 0 ? (
        <EmptyState
          icon={Scale}
          title={status === "open" ? "Nothing outstanding" : "No bills"}
          description="Each credit sale or old balance is a bill paid off oldest first."
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <caption className="sr-only">Bills</caption>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Bill</TableHead>
                <TableHead>Due</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead className="text-right">Paid</TableHead>
                <TableHead className="text-right">Outstanding</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.data.data.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>
                    <span className="flex min-w-36 flex-col">
                      {item.saleId ? (
                        <Link href={`/sales/${item.saleId}`} className="font-mono hover:underline">
                          {item.reference}
                        </Link>
                      ) : (
                        <span className="font-mono">{item.reference}</span>
                      )}
                      <span className="text-xs text-muted-foreground">
                        {item.source === "sale"
                          ? "Credit sale"
                          : item.source === "opening"
                            ? "Old balance"
                            : "Adjustment"}{" "}
                        · {formatDate(item.businessDate)} · {item.branch.code}
                      </span>
                    </span>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {formatDate(item.dueDate)}
                    {item.daysOverdue > 0 ? (
                      <span className="block text-xs font-medium text-destructive-strong">
                        {item.daysOverdue} days late
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-right">
                    <Money value={paisa(item.amountPaisa)} />
                  </TableCell>
                  <TableCell className="text-right">
                    {item.paidPaisa > 0 || item.creditedPaisa > 0 ? (
                      <Money value={addPaisa(paisa(item.paidPaisa), paisa(item.creditedPaisa))} />
                    ) : (
                      "—"
                    )}
                  </TableCell>
                  <TableCell className="text-right font-medium">
                    <Money value={paisa(item.outstandingPaisa)} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

function LimitHistory({ account }: { account: CreditAccountDto }) {
  const changes = useQuery({
    queryKey: creditKeys.limits(account.customer.id),
    queryFn: () =>
      api.get<CreditLimitChangeDto[]>(`/credit-accounts/${account.customer.id}/limit-changes`),
  });
  if (changes.isPending) return <PageSkeleton />;
  if (changes.isError)
    return <ErrorState error={changes.error} onRetry={() => void changes.refetch()} />;
  return (
    <ul className="flex flex-col divide-y rounded-lg border">
      {changes.data.map((change) => (
        <li
          key={change.id}
          className="flex flex-wrap items-baseline justify-between gap-2 p-3 text-sm"
        >
          <span className="flex flex-col">
            <span>
              {change.oldLimitPaisa === null ? (
                "Opened at "
              ) : (
                <>
                  <Money value={paisa(change.oldLimitPaisa)} /> →{" "}
                </>
              )}
              <Money value={paisa(change.newLimitPaisa)} className="font-medium" />
            </span>
            <span className="text-xs text-muted-foreground">{change.reason}</span>
          </span>
          <span className="text-xs text-muted-foreground">
            {formatDateTime(change.createdAt)}
            {change.changedBy ? ` · ${change.changedBy.name}` : ""}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** CRD-01…05, 10: one customer's credit account. */
export function CreditAccountPage({ customerId }: { customerId: string }) {
  const router = useRouter();
  const { can, me } = useSession();
  const [editing, setEditing] = useState<Editing>(null);
  const [shown, setShown] = useState<Exclude<Editing, null>>("limit");
  const [dialogKey, setDialogKey] = useState(0);
  const [preset, setPreset] = useState<LimitPreset | null>(null);
  const [writingOff, setWritingOff] = useState(false);
  const [sendingStatement, setSendingStatement] = useState(false);
  const [reminding, setReminding] = useState(false);
  const account = useQuery({
    queryKey: creditKeys.account(customerId),
    queryFn: () => api.get<CreditAccountDto>(`/credit-accounts/${customerId}`),
    retry: (count, error) => !(error instanceof ApiError && error.status === 404) && count < 2,
  });
  const customer = useQuery({
    queryKey: customerKeys.detail(customerId),
    queryFn: () => api.get<CustomerDto>(`/customers/${customerId}`),
    enabled: account.isError,
  });
  const crumbs = [{ label: "Credit", href: "/credit" }];
  const open = (kind: Exclude<Editing, null>, limitPreset: LimitPreset | null = null) => {
    setPreset(limitPreset);
    setShown(kind);
    setDialogKey((key) => key + 1);
    setEditing(kind);
  };

  if (account.isPending)
    return (
      <>
        <PageHeader title="Credit account" breadcrumbs={crumbs} />
        <PageSkeleton />
      </>
    );
  if (account.isError) {
    const missing = account.error instanceof ApiError && account.error.status === 404;
    if (!missing || !can("credit.account.manage"))
      return (
        <>
          <PageHeader title="Credit account" breadcrumbs={crumbs} />
          <ErrorState error={account.error} onRetry={() => void account.refetch()} />
        </>
      );
    return (
      <>
        <PageHeader
          title={customer.data ? `Open credit for ${customer.data.name}` : "Open a credit account"}
          breadcrumbs={[...crumbs, { label: "Open account" }]}
        />
        {customer.isPending ? (
          <PageSkeleton />
        ) : customer.isError ? (
          <ErrorState error={customer.error} onRetry={() => void customer.refetch()} />
        ) : (
          <Card className="max-w-2xl">
            <CardContent className="pt-6">
              <OpenAccountForm
                customer={customer.data}
                onCancel={() => router.push(`/customers/${customerId}`)}
                onDone={() => void account.refetch()}
              />
            </CardContent>
          </Card>
        )}
      </>
    );
  }
  const data = account.data;
  const manage = can("credit.account.manage");
  const scope = describeScope(
    scopeOf(data),
    (id) => me.branches.find((branch) => branch.id === id)?.code ?? "another branch",
  );
  const held = data.heldPaisa ?? 0;
  return (
    <>
      <DocumentPage
        title={data.customer.name}
        breadcrumbs={[...crumbs, { label: data.customer.code }]}
        status={<CreditStatusBadge status={data.status} autoHold={data.autoHold} />}
        facts={[
          { label: "Owes", value: <Money value={paisa(data.balancePaisa)} /> },
          { label: "Limit", value: <Money value={paisa(data.limitPaisa)} /> },
          { label: "Available", value: <Money value={paisa(data.availablePaisa)} /> },
          { label: "Terms", value: `${data.termsDays} days + ${data.graceDays} grace` },
          {
            label: "Type",
            value: CREDIT_ACCOUNT_TYPE_LABELS[data.accountType ?? "household"],
          },
        ]}
        primaryAction={
          can("credit.limit.update") ? (
            <Button onClick={() => open("limit")}>
              <Gauge aria-hidden />
              Change limit
            </Button>
          ) : undefined
        }
        actions={[
          ...(can("credit.collect") && data.balancePaisa > 0
            ? [
                {
                  label: "Receive payment",
                  icon: HandCoins,
                  onSelect: () =>
                    router.push(`/credit/collections/new?customer=${data.customer.id}`),
                },
              ]
            : []),
          ...(can("credit.collect")
            ? [
                {
                  label: "Send statement link",
                  icon: Send,
                  onSelect: () => setSendingStatement(true),
                },
              ]
            : []),
          ...(can("credit.collect") && data.balancePaisa > 0
            ? [{ label: "Send due reminder", icon: BellRing, onSelect: () => setReminding(true) }]
            : []),
          ...(manage
            ? [
                { label: "Add old balance", icon: FilePlus2, onSelect: () => open("opening") },
                { label: "Adjust balance", icon: Scale, onSelect: () => open("adjust") },
                { label: "Payment terms", icon: Pencil, onSelect: () => open("terms") },
                { label: "Type and where", icon: MapPin, onSelect: () => open("scope") },
                {
                  label: data.status === "active" ? "Hold or block" : "Change status",
                  icon: PauseCircle,
                  onSelect: () => open("status"),
                },
              ]
            : []),
          ...(can("credit.write_off") && data.balancePaisa > 0
            ? [
                {
                  label: "Write off bad debt",
                  icon: Eraser,
                  destructive: true,
                  onSelect: () => {
                    setDialogKey((key) => key + 1);
                    setWritingOff(true);
                  },
                },
              ]
            : []),
        ]}
        tabs={[
          {
            value: "summary",
            label: "Summary",
            content: (
              <div className="flex flex-col gap-4">
                {data.overdueBlocked ? (
                  <Alert tone="destructive" title="New credit is refused">
                    A bill has been overdue since {formatDate(data.overdueSince ?? "")}, past the{" "}
                    {data.graceDays} grace days. A manager can still approve a credit sale with
                    their PIN.
                  </Alert>
                ) : data.overdueSince ? (
                  <Alert tone="warning" title="Overdue">
                    A bill has been due since {formatDate(data.overdueSince)}; credit stops after{" "}
                    {data.graceDays} grace days.
                  </Alert>
                ) : null}
                {data.status !== "active" && data.statusReason ? (
                  <Alert tone="info" title={creditStatusLabel(data.status, data.autoHold ?? false)}>
                    {data.statusReason}
                    {data.autoHold
                      ? " The hold comes off by itself once nothing is overdue and the balance is within the limit."
                      : ""}
                  </Alert>
                ) : null}
                <div
                  className={
                    held > 0
                      ? "grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
                      : "grid gap-3 sm:grid-cols-3"
                  }
                >
                  {[
                    ["Owes", data.balancePaisa],
                    ["Limit", data.limitPaisa],
                    ...(held > 0 ? [["Held on open bills", held]] : []),
                    ["Available", data.availablePaisa],
                  ].map(([label, value]) => (
                    <Card key={label}>
                      <CardHeader className="pb-1">
                        <CardTitle className="text-sm font-medium text-muted-foreground">
                          {label}
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="text-2xl font-semibold">
                        <Money value={paisa(Number(value))} />
                      </CardContent>
                    </Card>
                  ))}
                </div>
                <Card>
                  <CardHeader className="pb-1">
                    <CardTitle className="text-sm font-medium text-muted-foreground">
                      Where credit is allowed
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <dl className="grid gap-2 text-sm sm:grid-cols-3">
                      <div>
                        <dt className="text-muted-foreground">Branches</dt>
                        <dd>{scope.branches}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Channels</dt>
                        <dd>{scope.channels}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Per bill</dt>
                        <dd>{scope.perBill}</dd>
                      </div>
                    </dl>
                    {held > 0 ? (
                      <p className="mt-3 text-xs text-muted-foreground">
                        Bills put aside at a counter with credit on them hold{" "}
                        <Money value={paisa(held)} /> of the limit until they are finished or
                        discarded.
                      </p>
                    ) : null}
                  </CardContent>
                </Card>
                <p className="text-sm text-muted-foreground">
                  {data.openItemCount} unpaid bill{data.openItemCount === 1 ? "" : "s"} ·{" "}
                  <Link
                    href={`/customers/${data.customer.id}`}
                    className="text-primary underline-offset-4 hover:underline"
                  >
                    Customer page
                  </Link>
                </p>
                <AccountLimitReview
                  customerId={data.customer.id}
                  onApply={
                    can("credit.limit.update")
                      ? (review) =>
                          open("limit", {
                            limitPaisa: review.suggestedLimitPaisa,
                            reason: limitChangeReason(review),
                          })
                      : undefined
                  }
                />
                <h2 className="text-base font-semibold">Limit history</h2>
                <LimitHistory account={data} />
              </div>
            ),
          },
          { value: "bills", label: "Bills", content: <OpenItems account={data} /> },
          { value: "statement", label: "Statement", content: <Statement account={data} /> },
          {
            value: "month-invoices",
            label: "Monthly invoices",
            content: <AccountMonthInvoices account={data} />,
          },
          {
            value: "transfer-claims",
            label: "Transfer claims",
            content: <AccountTransferClaims customerId={data.customer.id} />,
          },
          {
            value: "auto-debit",
            label: "Auto-debit",
            content: <AccountMandates customerId={data.customer.id} />,
          },
          ...(can("payment_gateway.view")
            ? [
                {
                  value: "online-payments",
                  label: "Online payments",
                  content: <AccountOnlinePayments customerId={data.customer.id} />,
                },
              ]
            : []),
        ]}
        timeline={{ entityType: "credit_account", entityId: data.customer.id }}
      />
      <Dialog open={editing !== null} onOpenChange={(next) => !next && setEditing(null)}>
        <DialogContent>
          <AccountDialog
            key={dialogKey}
            account={data}
            kind={shown}
            preset={preset}
            onClose={() => setEditing(null)}
          />
        </DialogContent>
      </Dialog>
      <Dialog open={sendingStatement} onOpenChange={setSendingStatement}>
        <DialogContent>
          {sendingStatement ? (
            <SendStatementForm
              customerId={data.customer.id}
              onClose={() => setSendingStatement(false)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
      <DueReminderDialog account={data} open={reminding} onOpenChange={setReminding} />
      <Dialog open={writingOff} onOpenChange={setWritingOff}>
        <DialogContent className="md:max-w-xl">
          <WriteOffForm key={dialogKey} account={data} onDone={() => setWritingOff(false)} />
        </DialogContent>
      </Dialog>
    </>
  );
}
