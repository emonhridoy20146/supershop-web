"use client";

import {
  businessDateOf,
  CASH_ACCOUNT_TYPE_LABELS,
  paisa,
  uuidv7,
  type GenerateRecurringResultDto,
  type Paisa,
  type RecurringExpenseDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { CalendarClock, Pencil, Plus, Repeat } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Field, FormError } from "@/components/form/field";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useSession } from "@/features/auth/session";
import { cashAccountLabel, useCashAccounts } from "@/features/cash/api";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { expenseKeys, useExpenseCategories, useLedgerMutation } from "./api";
import { WithQuickCreate } from "@/features/quick-create/lazy-button";

/** "1st", "2nd", "23rd": the day of the month an item falls on. */
export function ordinalDay(day: number): string {
  const tens = day % 100;
  if (tens >= 11 && tens <= 13) return `${day}th`;
  const suffixes: Readonly<Record<number, string>> = { 1: "st", 2: "nd", 3: "rd" };
  const suffix = suffixes[day % 10] ?? "th";
  return `${day}${suffix}`;
}

/** An active item whose next date has come is due: "Generate due now" will post it. */
export function isRecurringDue(
  item: Pick<RecurringExpenseDto, "isActive" | "nextDueOn">,
  today: string,
): boolean {
  return item.isActive && item.nextDueOn <= today;
}

/** What a generate run did, in one line. */
export function generateSummary(result: GenerateRecurringResultDto): string {
  const made =
    result.created === 0
      ? "Nothing was due"
      : `${result.created} expense${result.created === 1 ? "" : "s"} recorded`;
  return result.skipped.length === 0
    ? made
    : `${made}; ${result.skipped.length} could not be recorded`;
}

const DAYS = Array.from({ length: 28 }, (_, index) => index + 1);

function RecurringForm({ item, onDone }: { item: RecurringExpenseDto | null; onDone: () => void }) {
  const { activeBranch } = useSession();
  const mutation = useLedgerMutation();
  const categories = useExpenseCategories();
  const branchId = item?.branch.id ?? activeBranch?.id;
  const accounts = useCashAccounts(branchId ? { branchId } : {});
  // A recurring expense is posted without a cashier at the drawer: never from a till.
  const usable = (accounts.data ?? []).filter(
    (account) => account.type !== "till" && account.isActive,
  );
  const [id] = useState(() => uuidv7());
  const [categoryId, setCategoryId] = useState(item?.category.id ?? "");
  const [amount, setAmount] = useState<Paisa | null>(item ? paisa(item.amountPaisa) : null);
  const [day, setDay] = useState(String(item?.dayOfMonth ?? 1));
  const [accountId, setAccountId] = useState(item?.cashAccount.id ?? "");
  const [payee, setPayee] = useState(item?.payee ?? "");
  const [note, setNote] = useState(item?.note ?? "");
  const [active, setActive] = useState(item?.isActive ?? true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const categoryChoices = (categories.data ?? []).filter(
    (category) => category.isActive || category.id === item?.category.id,
  );

  const submit = () => {
    const problems: Record<string, string> = {};
    if (!categoryId) problems.category = "Choose the category";
    if (amount === null || amount <= 0) problems.amount = "Enter the amount";
    if (!accountId) problems.account = "Choose where the money comes from";
    setErrors(problems);
    if (Object.keys(problems).length > 0 || amount === null) return;
    setFormError(null);
    const dayOfMonth = Number(day);
    const body = item
      ? {
          ...(categoryId !== item.category.id ? { categoryId } : {}),
          ...(amount !== item.amountPaisa ? { amountPaisa: amount } : {}),
          ...(dayOfMonth !== item.dayOfMonth ? { dayOfMonth } : {}),
          ...(accountId !== item.cashAccount.id ? { cashAccountId: accountId } : {}),
          ...(payee.trim() !== (item.payee ?? "") ? { payee: payee.trim() || null } : {}),
          ...(note.trim() !== (item.note ?? "") ? { note: note.trim() || null } : {}),
          ...(active !== item.isActive ? { isActive: active } : {}),
        }
      : {
          id,
          categoryId,
          amountPaisa: amount,
          dayOfMonth,
          cashAccountId: accountId,
          ...(payee.trim() ? { payee: payee.trim() } : {}),
          ...(note.trim() ? { note: note.trim() } : {}),
        };
    if (item && Object.keys(body).length === 0) return onDone();
    mutation.mutate(
      item
        ? { method: "patch", path: `/recurring-expenses/${item.id}`, body }
        : { method: "post", path: "/recurring-expenses", body },
      {
        onSuccess: () => {
          toast.success(item ? "Recurring expense saved" : "Recurring expense added");
          onDone();
        },
        onError: (error) => setFormError(errorMessage(error)),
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
        <DialogTitle>{item ? `Edit ${item.category.name}` : "Add a recurring expense"}</DialogTitle>
        <DialogDescription>
          Recorded every month on its day at{" "}
          {item
            ? `${item.branch.code} · ${item.branch.name}`
            : activeBranch
              ? `${activeBranch.code} · ${activeBranch.name}`
              : "the acting branch"}
          , paid from the safe, a bank account or a wallet.
        </DialogDescription>
      </DialogHeader>
      <FormError message={formError} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="recurring-category" label="Category" required error={errors.category}>
          <WithQuickCreate
            entity="expenseCategory"
            onCreated={(created) => setCategoryId(created.id)}
          >
            <SelectControl
              id="recurring-category"
              value={categoryId}
              onChange={setCategoryId}
              placeholder={categories.isPending ? "Loading…" : "Choose a category"}
              options={categoryChoices.map((category) => ({
                value: category.id,
                label: category.name,
              }))}
              invalid={Boolean(errors.category)}
            />
          </WithQuickCreate>
        </Field>
        <Field id="recurring-amount" label="Amount each month" required error={errors.amount}>
          <MoneyInput id="recurring-amount" value={amount} onChange={setAmount} />
        </Field>
        <Field id="recurring-day" label="Day of the month" hint="1 to 28, so every month has it">
          <SelectControl
            id="recurring-day"
            value={day}
            onChange={setDay}
            placeholder="Day"
            options={DAYS.map((value) => ({ value: String(value), label: ordinalDay(value) }))}
          />
        </Field>
        <Field id="recurring-account" label="Paid from" required error={errors.account}>
          <WithQuickCreate entity="cashAccount" onCreated={(created) => setAccountId(created.id)}>
            <SelectControl
              id="recurring-account"
              value={accountId}
              onChange={setAccountId}
              placeholder={accounts.isPending ? "Loading…" : "Choose an account"}
              options={usable.map((account) => ({
                value: account.id,
                label: `${cashAccountLabel(account)} (${CASH_ACCOUNT_TYPE_LABELS[account.type].toLowerCase()})`,
              }))}
              invalid={Boolean(errors.account)}
            />
          </WithQuickCreate>
        </Field>
      </div>
      <Field id="recurring-payee" label="Paid to">
        <Input
          id="recurring-payee"
          maxLength={120}
          value={payee}
          onChange={(event) => setPayee(event.target.value)}
          placeholder="e.g. the landlord"
        />
      </Field>
      <Field id="recurring-note" label="Note">
        <Input
          id="recurring-note"
          maxLength={500}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      {item ? (
        <div className="flex items-start justify-between gap-3 rounded-md border p-3">
          <div className="flex flex-col gap-0.5">
            <Label htmlFor="recurring-active">Active</Label>
            <span className="text-xs text-muted-foreground">
              Paused, it is not recorded until switched on again.
            </span>
          </div>
          <Switch id="recurring-active" checked={active} onCheckedChange={setActive} />
        </div>
      ) : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={mutation.isPending}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          {mutation.isPending ? "Saving…" : item ? "Save" : "Add recurring expense"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** ACC-03: rent, electricity and the like, recorded every month on their day. */
export function RecurringExpenses() {
  const { can, me, activeBranch } = useSession();
  const mutation = useLedgerMutation();
  const today = businessDateOf(new Date());
  const [status, setStatus] = useState<"active" | "inactive" | "all">("active");
  const [branch, setBranch] = useState(activeBranch?.id ?? "all");
  const query = { status, ...(branch !== "all" ? { branchId: branch } : {}) };
  const items = useQuery({
    queryKey: expenseKeys.recurring(query),
    queryFn: () => api.get<RecurringExpenseDto[]>("/recurring-expenses", { query }),
  });
  const [target, setTarget] = useState<RecurringExpenseDto | "new" | null>(null);
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<GenerateRecurringResultDto | null>(null);
  const manage = can("expense.manage");
  const rows = items.data ?? [];
  const due = rows.filter((item) => isRecurringDue(item, today));
  const names = new Map(
    rows.map((item) => [item.id, `${item.category.name} · ${item.branch.code}`]),
  );
  const edit = (next: RecurringExpenseDto | "new") => {
    setTarget(next);
    setOpen(true);
  };
  const generate = () =>
    mutation.mutate(
      {
        method: "post",
        path: "/recurring-expenses/generate",
        body: branch !== "all" ? { branchId: branch } : {},
      },
      {
        onSuccess: (data) => {
          const outcome = data as GenerateRecurringResultDto;
          setResult(outcome);
          if (outcome.skipped.length === 0) toast.success(generateSummary(outcome));
          else toast.warning(generateSummary(outcome));
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    );

  return (
    <>
      <PageHeader
        title="Recurring expenses"
        description="Monthly payments the shop makes. Each is recorded on its day by the nightly run, or now with Generate due."
        primaryAction={
          manage ? (
            <Button onClick={() => edit("new")}>
              <Plus aria-hidden />
              Add recurring expense
            </Button>
          ) : undefined
        }
        actions={
          manage
            ? [
                {
                  label: "Generate due now",
                  icon: CalendarClock,
                  disabled: mutation.isPending,
                  onSelect: generate,
                },
              ]
            : []
        }
      />
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="w-full sm:w-72">
            <SelectControl
              id="recurring-branch-filter"
              ariaLabel="Branch"
              value={branch}
              onChange={setBranch}
              placeholder="Branch"
              options={[
                { value: "all", label: "Every branch" },
                ...me.branches.map((entry) => ({
                  value: entry.id,
                  label: `${entry.code} · ${entry.name}`,
                })),
              ]}
            />
          </div>
          <div className="w-full sm:w-48">
            <SelectControl
              id="recurring-status-filter"
              ariaLabel="Status"
              value={status}
              onChange={(value) => setStatus(value as typeof status)}
              placeholder="Status"
              options={[
                { value: "active", label: "Active" },
                { value: "inactive", label: "Paused" },
                { value: "all", label: "Any status" },
              ]}
            />
          </div>
        </div>
        {due.length > 0 && manage ? (
          <Alert tone="warning" title={`${due.length} due and not yet recorded`}>
            The nightly run records them; to record them now, use Generate due now.
          </Alert>
        ) : null}
        {result && result.skipped.length > 0 ? (
          <Alert tone="destructive" title={generateSummary(result)}>
            <ul className="list-disc pl-5">
              {result.skipped.map((entry) => (
                <li key={entry.recurringId}>
                  {names.get(entry.recurringId) ?? "An item"}: {entry.reason}
                </li>
              ))}
            </ul>
          </Alert>
        ) : null}
        {items.isPending ? (
          <PageSkeleton />
        ) : items.isError ? (
          <ErrorState error={items.error} onRetry={() => void items.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={Repeat}
            title={status === "active" ? "No recurring expenses" : "None here"}
            description="Add rent, electricity, internet and other monthly payments once; they are recorded every month."
          />
        ) : (
          <>
            <ul className="flex flex-col gap-2 md:hidden" aria-label="Recurring expenses">
              {rows.map((item) => (
                <li key={item.id} className="flex flex-col gap-1 rounded-lg border p-3">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-medium">{item.category.name}</span>
                    <Money value={paisa(item.amountPaisa)} className="font-medium" />
                  </div>
                  <span className="text-sm text-muted-foreground">
                    {ordinalDay(item.dayOfMonth)} of each month · {item.cashAccount.name} ·{" "}
                    {item.branch.code}
                  </span>
                  <span className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <RecurringState item={item} today={today} />
                    {manage ? (
                      <Button variant="outline" size="sm" onClick={() => edit(item)}>
                        <Pencil aria-hidden />
                        Edit
                      </Button>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto rounded-lg border md:block">
              <Table>
                <caption className="sr-only">Recurring expenses</caption>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Category</TableHead>
                    <TableHead>Paid to</TableHead>
                    <TableHead>Day</TableHead>
                    <TableHead>Paid from</TableHead>
                    <TableHead>Last recorded</TableHead>
                    <TableHead>Next</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    {manage ? (
                      <TableHead className="w-12">
                        <span className="sr-only">Actions</span>
                      </TableHead>
                    ) : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell>
                        <span className="flex flex-col">
                          <span className="font-medium">{item.category.name}</span>
                          <span className="text-xs text-muted-foreground">{item.branch.code}</span>
                        </span>
                      </TableCell>
                      <TableCell>{item.payee ?? "—"}</TableCell>
                      <TableCell>{ordinalDay(item.dayOfMonth)}</TableCell>
                      <TableCell>{item.cashAccount.name}</TableCell>
                      <TableCell className="whitespace-nowrap">
                        {item.lastGeneratedOn ? formatDate(item.lastGeneratedOn) : "—"}
                      </TableCell>
                      <TableCell>
                        <RecurringState item={item} today={today} />
                      </TableCell>
                      <TableCell className="text-right">
                        <Money value={paisa(item.amountPaisa)} />
                      </TableCell>
                      {manage ? (
                        <TableCell>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Edit ${item.category.name}`}
                            onClick={() => edit(item)}
                          >
                            <Pencil aria-hidden />
                          </Button>
                        </TableCell>
                      ) : null}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="md:max-w-xl">
          {target ? (
            <RecurringForm
              key={target === "new" ? "new" : target.id}
              item={target === "new" ? null : target}
              onDone={() => setOpen(false)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function RecurringState({ item, today }: { item: RecurringExpenseDto; today: string }) {
  if (!item.isActive) return <Badge tone="neutral">Paused</Badge>;
  if (isRecurringDue(item, today))
    return <Badge tone="warning">Due {formatDate(item.nextDueOn)}</Badge>;
  return <span className="whitespace-nowrap text-sm">{formatDate(item.nextDueOn)}</span>;
}
