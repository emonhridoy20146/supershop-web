"use client";

import {
  addPaisa,
  businessDateOf,
  paisa,
  SUBLEDGER_ACCOUNT_KEYS,
  subtractPaisa,
  uuidv7,
  type AccountDto,
  type JournalEntryDto,
  type Paisa,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { BookOpen, Plus, Trash2, Undo2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { ErrorState, EmptyState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { ledgerKeys, useChartAccounts, useLedgerMutation } from "@/features/expenses/api";
import { CostCentreSelect } from "@/features/finance/cost-centres";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { LegalHoldBadge } from "@/features/legal-holds/held-badge";
import { useLegalHoldActions } from "@/features/legal-holds/hold-link";

/** What posted an entry, as people say it. */
export const JOURNAL_SOURCE_LABELS: Readonly<Record<string, string>> = {
  manual: "Manual entry",
  sale: "Sale",
  sale_return: "Sale return",
  goods_receipt: "Goods receipt",
  purchase_return: "Purchase return",
  supplier_payment: "Supplier payment",
  supplier_payment_allocation: "Supplier payment applied",
  supplier_payment_void: "Supplier payment voided",
  supplier_opening: "Supplier opening balance",
  customer_payment: "Credit collection",
  credit_adjustment: "Credit adjustment",
  credit_opening: "Credit opening balance",
  credit_write_off: "Bad debt written off",
  expense: "Expense",
  owner_transaction: "Owner drawing or capital",
  cash_transfer: "Cash transfer",
  cash_movement: "Drawer cash in or out",
  cash_account_opening: "Cash account opening",
  mfs_verification: "Wallet takings verified",
  shift_float: "Shift float",
  shift_close: "Shift close",
  adjustment: "Stock adjustment",
  destruction: "Stock destroyed",
  stock_count: "Stock count",
  opening_stock: "Opening stock",
  transfer_dispatch: "Branch transfer sent",
  transfer_receipt: "Branch transfer received",
  funder_claim: "Promotion funder claim written off",
  funder_claim_receipt: "Promotion funder paid a claim",
};

export function sourceLabel(sourceType: string): string {
  return JOURNAL_SOURCE_LABELS[sourceType] ?? sourceType.replaceAll("_", " ");
}

/** The page of the document that posted an entry, where the web has one. */
export function sourceHref(entry: Pick<JournalEntryDto, "sourceType" | "sourceId">): string | null {
  if (!entry.sourceId) return null;
  const pages: Readonly<Record<string, string>> = {
    sale: "/sales/",
    expense: "/expenses/",
    supplier_payment: "/purchasing/payments/",
    goods_receipt: "/purchasing/receipts/",
    purchase_return: "/purchasing/returns/",
    customer_payment: "/credit/collections/",
    funder_claim: "/promotions/claims/",
  };
  const base = pages[entry.sourceType];
  return base ? `${base}${entry.sourceId}` : null;
}

/** Accounts a manual journal may use: in use, and not kept by a sub-ledger (ACC-05). */
export function journalAccounts(accounts: readonly AccountDto[]): AccountDto[] {
  const locked: ReadonlySet<string> = new Set(SUBLEDGER_ACCOUNT_KEYS);
  return accounts
    .filter((account) => account.isActive && !(account.systemKey && locked.has(account.systemKey)))
    .sort((a, b) => a.code.localeCompare(b.code, "en"));
}

export interface DraftLine {
  readonly key: string;
  readonly accountId: string;
  readonly debitPaisa: Paisa | null;
  readonly creditPaisa: Paisa | null;
  readonly memo: string;
  /** FIN-05: optional, for income and expense lines. */
  readonly costCentreId: string;
}

export const emptyLine = (): DraftLine => ({
  key: uuidv7(),
  accountId: "",
  debitPaisa: null,
  creditPaisa: null,
  memo: "",
  costCentreId: "",
});

/** Debit and credit totals of the lines and what is out of balance (debits less credits). */
export function journalTotals(lines: readonly DraftLine[]) {
  const debit = addPaisa(...lines.map((line) => line.debitPaisa ?? paisa(0)));
  const credit = addPaisa(...lines.map((line) => line.creditPaisa ?? paisa(0)));
  const difference = subtractPaisa(debit, credit);
  return {
    debit,
    credit,
    difference,
    outBy: difference < 0 ? subtractPaisa(credit, debit) : difference,
  };
}

/** The first problem with the lines, or null when they can be posted. */
export function journalProblem(lines: readonly DraftLine[]): string | null {
  const used = lines.filter(
    (line) => line.accountId || (line.debitPaisa ?? 0) > 0 || (line.creditPaisa ?? 0) > 0,
  );
  if (used.length < 2) return "An entry needs at least two lines";
  for (const [index, line] of used.entries()) {
    if (!line.accountId) return `Line ${index + 1}: choose the account`;
    const debit = (line.debitPaisa ?? 0) > 0;
    const credit = (line.creditPaisa ?? 0) > 0;
    if (debit === credit) return `Line ${index + 1}: enter a debit or a credit, not both`;
  }
  const { debit, difference } = journalTotals(used);
  if (debit === 0) return "Enter the amounts";
  if (difference !== 0) return "Debits and credits must be equal";
  return null;
}

function EntryStateBadge({
  entry,
}: {
  entry: Pick<JournalEntryDto, "reversalOfId" | "reversedById">;
}) {
  if (entry.reversedById) return <Badge tone="destructive">Reversed</Badge>;
  if (entry.reversalOfId) return <Badge tone="info">Reversal</Badge>;
  return null;
}

const columns: ColumnDef<JournalEntryDto>[] = [
  {
    id: "number",
    header: "Number",
    cell: ({ row }) => <span className="font-mono whitespace-nowrap">{row.original.number}</span>,
    meta: { label: "Number", sortField: "number", csv: (entry) => entry.number },
  },
  {
    id: "date",
    header: "Date",
    cell: ({ row }) => (
      <span className="whitespace-nowrap">{formatDate(row.original.businessDate)}</span>
    ),
    meta: { label: "Date", sortField: "businessDate", csv: (entry) => entry.businessDate },
  },
  {
    id: "source",
    header: "From",
    cell: ({ row }) => (
      <span className="flex flex-wrap items-center gap-1">
        {sourceLabel(row.original.sourceType)}
        <EntryStateBadge entry={row.original} />
      </span>
    ),
    meta: { label: "From", csv: (entry) => entry.sourceType },
  },
  {
    id: "memo",
    header: "Memo",
    cell: ({ row }) => (
      <span className="line-clamp-2 max-w-md text-sm">{row.original.memo ?? "—"}</span>
    ),
    meta: { label: "Memo", lowPriority: true, csv: (entry) => entry.memo ?? "" },
  },
  {
    id: "branch",
    header: "Branch",
    cell: ({ row }) => row.original.branch?.code ?? "Company",
    meta: { label: "Branch", lowPriority: true, csv: (entry) => entry.branch?.code ?? "company" },
  },
  {
    id: "total",
    header: "Amount",
    cell: ({ row }) => <Money value={paisa(row.original.totalPaisa)} />,
    meta: { label: "Amount", align: "right", csv: (entry) => entry.totalPaisa },
  },
];

/** ACC-02: every entry in the books, from documents and by hand. */
export function JournalEntries() {
  const router = useRouter();
  const { can, activeBranch } = useSession();
  const accounts = useChartAccounts();
  const screen = useListScreen<JournalEntryDto>({
    screen: "accounting.journals",
    path: "/journal-entries",
    queryKey: (query) => ledgerKeys.journals({ ...query, branch: activeBranch?.id ?? null }),
    sort: "-postedAt",
    filters: { sourceType: "", accountId: "", from: "", to: "" },
  });
  const { state, update } = screen;
  const addButton = can("journal.create") ? (
    <Button asChild>
      <Link href="/accounting/journals/new">
        <Plus aria-hidden />
        Manual entry
      </Link>
    </Button>
  ) : undefined;
  return (
    <>
      <PageHeader
        title="Journal entries"
        description="Every entry in the books: those the system posts for sales, purchases, payments and stock, and manual entries for the rest."
        breadcrumbs={[
          { label: "Chart of accounts", href: "/accounting/accounts" },
          { label: "Journal" },
        ]}
        primaryAction={addButton}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(entry) => entry.id}
        onOpen={(entry) => router.push(`/accounting/journals/${entry.id}`)}
        caption="Journal entries"
        exportName="journal-entries"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search number or memo",
            }}
            dateRange={{
              from: state.filters.from ?? "",
              to: state.filters.to ?? "",
              onChange: ({ from, to }) => update({ from, to }),
            }}
            filters={[
              {
                key: "sourceType",
                label: "From",
                value: state.filters.sourceType || "any",
                options: [
                  { value: "any", label: "Every source" },
                  ...Object.entries(JOURNAL_SOURCE_LABELS).map(([value, label]) => ({
                    value,
                    label,
                  })),
                ],
                onChange: (value) => update({ sourceType: value === "any" ? "" : value }),
              },
              {
                key: "accountId",
                label: "Account",
                value: state.filters.accountId || "any",
                options: [
                  { value: "any", label: "Every account" },
                  ...[...(accounts.data ?? [])]
                    .sort((a, b) => a.code.localeCompare(b.code, "en"))
                    .map((account) => ({
                      value: account.id,
                      label: `${account.code} · ${account.name}`,
                    })),
                ],
                onChange: (value) => update({ accountId: value === "any" ? "" : value }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(entry) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono font-medium">{entry.number}</span>
              <Money value={paisa(entry.totalPaisa)} className="font-medium" />
            </div>
            <span className="flex flex-wrap items-center gap-1 text-sm">
              {sourceLabel(entry.sourceType)}
              <EntryStateBadge entry={entry} />
            </span>
            <span className="line-clamp-2 text-sm text-muted-foreground">
              {formatDate(entry.businessDate)}
              {entry.memo ? ` · ${entry.memo}` : ""}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={BookOpen}
            title={screen.filtered ? "No entries match" : "No entries yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Entries appear as sales, purchases and payments are posted."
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

/** One entry: its lines, where it came from, and (for a manual one) its reversal. */
export function JournalEntryPage({ id }: { id: string }) {
  const holdActions = useLegalHoldActions();
  const { can } = useSession();
  const router = useRouter();
  const mutation = useLedgerMutation();
  const [reversing, setReversing] = useState(false);
  const entry = useQuery({
    queryKey: ledgerKeys.journal(id),
    queryFn: () => api.get<JournalEntryDto>(`/journal-entries/${id}`),
  });
  const crumbs = [{ label: "Journal", href: "/accounting/journals" }];
  if (entry.isPending) return <PageSkeleton />;
  if (entry.isError)
    return (
      <>
        <PageHeader title="Journal entry" breadcrumbs={crumbs} />
        <ErrorState error={entry.error} onRetry={() => void entry.refetch()} />
      </>
    );
  const data = entry.data;
  const manual = data.sourceType === "manual" && data.reversalOfId === null;
  const href = sourceHref(data);
  const debit = addPaisa(...data.lines.map((line) => paisa(line.debitPaisa)));
  const credit = addPaisa(...data.lines.map((line) => paisa(line.creditPaisa)));
  return (
    <>
      <DocumentPage
        title={<span className="font-mono">{data.number}</span>}
        breadcrumbs={[...crumbs, { label: data.number }]}
        status={
          <span className="flex flex-wrap items-center gap-2">
            <EntryStateBadge entry={data} />
            <LegalHoldBadge subjectType="document" subjectId={data.id} />
          </span>
        }
        facts={[
          { label: "Date", value: formatDate(data.businessDate) },
          { label: "From", value: sourceLabel(data.sourceType) },
          { label: "Amount", value: <Money value={paisa(data.totalPaisa)} /> },
        ]}
        actions={[
          ...(manual && !data.reversedById && can("journal.create")
            ? [
                {
                  label: "Reverse entry",
                  icon: Undo2,
                  destructive: true,
                  onSelect: () => setReversing(true),
                },
              ]
            : []),
          ...holdActions({
            subjectType: "document",
            documentType: "journal_entry",
            subject: { id: data.id, label: data.number },
          }),
        ]}
        tabs={[
          {
            value: "lines",
            label: "Lines",
            content: (
              <div className="flex flex-col gap-4">
                {data.reversedById ? (
                  <Alert tone="destructive" title="Reversed">
                    A reversing entry took this one out of the books.{" "}
                    <Link
                      href={`/accounting/journals/${data.reversedById}`}
                      className="font-medium underline"
                    >
                      Open the reversal
                    </Link>
                  </Alert>
                ) : null}
                {data.reversalOfId ? (
                  <Alert tone="info" title="A reversal">
                    This entry reverses{" "}
                    <Link
                      href={`/accounting/journals/${data.reversalOfId}`}
                      className="font-medium underline"
                    >
                      the original entry
                    </Link>
                    .
                  </Alert>
                ) : null}
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <caption className="sr-only">Lines of {data.number}</caption>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead>Account</TableHead>
                        <TableHead>Memo</TableHead>
                        <TableHead className="text-right">Debit</TableHead>
                        <TableHead className="text-right">Credit</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.lines.map((line) => (
                        <TableRow key={line.lineNo}>
                          <TableCell>
                            <span className="font-mono text-sm">{line.account.code}</span>{" "}
                            {line.account.name}
                            {line.costCentre ? (
                              <span className="block text-xs text-muted-foreground">
                                Cost centre {line.costCentre.code} · {line.costCentre.name}
                              </span>
                            ) : null}
                          </TableCell>
                          <TableCell className="text-sm">{line.memo ?? "—"}</TableCell>
                          <TableCell className="text-right">
                            {line.debitPaisa ? <Money value={paisa(line.debitPaisa)} /> : ""}
                          </TableCell>
                          <TableCell className="text-right">
                            {line.creditPaisa ? <Money value={paisa(line.creditPaisa)} /> : ""}
                          </TableCell>
                        </TableRow>
                      ))}
                      <TableRow className="bg-muted/50 hover:bg-muted/50">
                        <TableCell colSpan={2} className="font-medium">
                          Total
                        </TableCell>
                        <TableCell className="text-right font-medium">
                          <Money value={debit} />
                        </TableCell>
                        <TableCell className="text-right font-medium">
                          <Money value={credit} />
                        </TableCell>
                      </TableRow>
                    </TableBody>
                  </Table>
                </div>
              </div>
            ),
          },
          {
            value: "details",
            label: "Details",
            content: (
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                {[
                  [
                    "Branch",
                    data.branch ? `${data.branch.code} · ${data.branch.name}` : "Company level",
                  ],
                  ["Memo", data.memo ?? "—"],
                  [
                    "Document",
                    href ? (
                      <Link key="doc" href={href} className="font-medium hover:underline">
                        Open the {sourceLabel(data.sourceType).toLowerCase()}
                      </Link>
                    ) : (
                      sourceLabel(data.sourceType)
                    ),
                  ],
                  [
                    "Posted",
                    `${formatDateTime(data.postedAt)}${data.postedBy ? ` by ${data.postedBy.name}` : ""}`,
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
        timeline={{ entityType: "journal_entry", entityId: data.id }}
      />
      <ConfirmDialog
        open={reversing}
        onOpenChange={setReversing}
        title={`Reverse ${data.number}?`}
        description="A new entry with every debit and credit swapped is posted today. Both stay in the journal."
        confirmLabel="Reverse entry"
        destructive
        requireReason
        pending={mutation.isPending}
        onConfirm={(reason) =>
          mutation.mutate(
            { method: "post", path: `/journal-entries/${data.id}/reverse`, body: { reason } },
            {
              onSuccess: (saved) => {
                const reversal = saved as JournalEntryDto;
                toast.success(`${data.number} reversed by ${reversal.number}`);
                setReversing(false);
                router.push(`/accounting/journals/${reversal.id}`);
              },
              onError: (failure) => toast.error(errorMessage(failure)),
            },
          )
        }
      />
    </>
  );
}

/** ACC-05: a manual journal entry for what no document covers (depreciation, accruals …). */
export function JournalEntryNew() {
  const router = useRouter();
  const { me, activeBranch } = useSession();
  const mutation = useLedgerMutation();
  const accounts = useChartAccounts();
  const choices = journalAccounts(accounts.data ?? []);
  const profitAndLoss = (accountId: string) => {
    const type = choices.find((account) => account.id === accountId)?.type;
    return type === "income" || type === "expense";
  };
  const today = businessDateOf(new Date());
  const [id] = useState(() => uuidv7());
  const [date, setDate] = useState(today);
  const [branchId, setBranchId] = useState(activeBranch?.id ?? "");
  const [memo, setMemo] = useState("");
  const [lines, setLines] = useState<DraftLine[]>(() => [emptyLine(), emptyLine()]);
  // After the first try, problems follow the fields as they are corrected.
  const [tried, setTried] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const totals = journalTotals(lines);
  const setLine = (key: string, change: Partial<DraftLine>) =>
    setLines((current) =>
      current.map((line) => (line.key === key ? { ...line, ...change } : line)),
    );

  const problems: Record<string, string> = {};
  if (!memo.trim()) problems.memo = "Say what the entry is for";
  if (!date) problems.date = "Choose the date";
  const linesProblem = journalProblem(lines);
  if (linesProblem) problems.lines = linesProblem;
  const errors: Record<string, string> = tried ? problems : {};

  const submit = () => {
    setTried(true);
    if (Object.keys(problems).length > 0) return;
    setFormError(null);
    const used = lines.filter((line) => line.accountId);
    mutation
      .mutateAsync({
        method: "post",
        path: "/journal-entries",
        body: {
          id,
          businessDate: date,
          branchId: branchId || null,
          memo: memo.trim(),
          lines: used.map((line) => ({
            accountId: line.accountId,
            debitPaisa: line.debitPaisa ?? 0,
            creditPaisa: line.creditPaisa ?? 0,
            ...(line.memo.trim() ? { memo: line.memo.trim() } : {}),
            ...(line.costCentreId && profitAndLoss(line.accountId)
              ? { costCentreId: line.costCentreId }
              : {}),
          })),
        },
      })
      .then(
        (saved) => {
          const entry = saved as JournalEntryDto;
          toast.success(`${entry.number} posted`);
          router.push(`/accounting/journals/${entry.id}`);
        },
        (error: unknown) => setFormError(errorMessage(error)),
      );
  };

  return (
    <>
      <PageHeader
        title="Manual journal entry"
        description="For what no document records: depreciation, accrued bills, corrections between accounts. Stock, customer and supplier balances, drawers and store credit move only through their documents."
        breadcrumbs={[
          { label: "Journal", href: "/accounting/journals" },
          { label: "Manual entry" },
        ]}
      />
      <FormLayout
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        dirty={memo !== "" || totals.debit > 0 || totals.credit > 0}
        pending={mutation.isPending}
        submitLabel="Post entry"
        onCancel={() => router.push("/accounting/journals")}
        error={<FormError message={formError} />}
        stickyActions
      >
        <FormSection title="Entry">
          <Field id="journal-date" label="Date" required error={errors.date}>
            <Input
              id="journal-date"
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </Field>
          <Field
            id="journal-branch"
            label="Branch"
            hint="Company level needs a user of every branch"
          >
            <SelectControl
              id="journal-branch"
              value={branchId}
              onChange={setBranchId}
              placeholder="Branch"
              noneLabel="Company level"
              options={me.branches.map((branch) => ({
                value: branch.id,
                label: `${branch.code} · ${branch.name}`,
              }))}
            />
          </Field>
          <Field
            id="journal-memo"
            label="What it is for"
            required
            error={errors.memo}
            className="md:col-span-2"
          >
            <Input
              id="journal-memo"
              maxLength={300}
              value={memo}
              aria-invalid={errors.memo ? true : undefined}
              onChange={(event) => setMemo(event.target.value)}
              placeholder="e.g. Depreciation of the freezer, November"
            />
          </Field>
        </FormSection>
        <section className="flex flex-col gap-3" aria-labelledby="journal-lines-title">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div className="flex flex-col gap-1">
              <h2 id="journal-lines-title" className="text-base font-semibold">
                Lines
              </h2>
              <p className="text-sm text-muted-foreground">
                Each line is a debit or a credit. The two totals must match.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={lines.length >= 100}
              onClick={() => setLines((current) => [...current, emptyLine()])}
            >
              <Plus aria-hidden />
              Add line
            </Button>
          </div>
          {errors.lines ? (
            <p role="alert" className="text-sm text-destructive-strong">
              {errors.lines}
            </p>
          ) : null}
          <ol className="flex flex-col gap-3">
            {lines.map((line, index) => (
              <li
                key={line.key}
                className="grid grid-cols-[minmax(0,1fr)] gap-3 rounded-lg border p-3 md:grid-cols-[minmax(0,2fr)_9rem_9rem_minmax(0,1.2fr)_minmax(0,1.2fr)_auto] md:items-end"
              >
                <Field id={`line-account-${line.key}`} label={`Line ${index + 1} account`}>
                  <SelectControl
                    id={`line-account-${line.key}`}
                    value={line.accountId}
                    onChange={(accountId) => setLine(line.key, { accountId })}
                    placeholder={accounts.isPending ? "Loading…" : "Choose an account"}
                    options={choices.map((account) => ({
                      value: account.id,
                      label: `${account.code} · ${account.name}`,
                    }))}
                  />
                </Field>
                <Field id={`line-debit-${line.key}`} label="Debit">
                  <MoneyInput
                    id={`line-debit-${line.key}`}
                    value={line.debitPaisa}
                    onChange={(debitPaisa) =>
                      setLine(line.key, {
                        debitPaisa,
                        ...(debitPaisa && debitPaisa > 0 ? { creditPaisa: null } : {}),
                      })
                    }
                  />
                </Field>
                <Field id={`line-credit-${line.key}`} label="Credit">
                  <MoneyInput
                    id={`line-credit-${line.key}`}
                    value={line.creditPaisa}
                    onChange={(creditPaisa) =>
                      setLine(line.key, {
                        creditPaisa,
                        ...(creditPaisa && creditPaisa > 0 ? { debitPaisa: null } : {}),
                      })
                    }
                  />
                </Field>
                <Field id={`line-memo-${line.key}`} label="Line memo">
                  <Input
                    id={`line-memo-${line.key}`}
                    maxLength={200}
                    value={line.memo}
                    onChange={(event) => setLine(line.key, { memo: event.target.value })}
                  />
                </Field>
                <Field id={`line-centre-${line.key}`} label="Cost centre">
                  {profitAndLoss(line.accountId) ? (
                    <CostCentreSelect
                      id={`line-centre-${line.key}`}
                      value={line.costCentreId}
                      branchId={branchId || null}
                      onChange={(costCentreId) => setLine(line.key, { costCentreId })}
                    />
                  ) : (
                    <p className="flex h-10 items-center text-xs text-muted-foreground">
                      Income and expense lines only
                    </p>
                  )}
                </Field>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove line ${index + 1}`}
                  disabled={lines.length <= 2}
                  onClick={() =>
                    setLines((current) => current.filter((entry) => entry.key !== line.key))
                  }
                >
                  <Trash2 aria-hidden />
                </Button>
              </li>
            ))}
          </ol>
          <div
            className="flex flex-wrap justify-end gap-x-6 gap-y-1 rounded-lg bg-muted px-4 py-3 text-sm"
            aria-live="polite"
          >
            <span>
              Debits <Money value={totals.debit} className="font-semibold" />
            </span>
            <span>
              Credits <Money value={totals.credit} className="font-semibold" />
            </span>
            <span
              className={
                totals.difference === 0 ? "text-success-strong" : "text-destructive-strong"
              }
            >
              {totals.difference === 0 ? (
                "Balanced"
              ) : (
                <>
                  Out by <Money value={totals.outBy} className="font-semibold" />
                </>
              )}
            </span>
          </div>
        </section>
      </FormLayout>
    </>
  );
}
