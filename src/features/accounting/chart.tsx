"use client";

import {
  ACCOUNT_TYPES,
  accountCodeSchema,
  businessDateOf,
  uuidv7,
  type AccountDto,
  type AccountType,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookLock, Landmark, Lock, Pencil, Plus } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Field, FormError } from "@/components/form/field";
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
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useSession } from "@/features/auth/session";
import { useBusiness } from "@/features/settings/api";
import { errorMessage, isStale } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/cn";
import { queryKeys } from "@/lib/query";

export const ACCOUNT_TYPE_LABELS: Readonly<Record<AccountType, string>> = {
  asset: "Assets",
  liability: "Liabilities",
  equity: "Equity",
  income: "Income",
  expense: "Expenses",
};

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export const accountKeys = { all: ["accounts"] as const };

/** Sub-accounts step in by one level each (design tokens, no inline styles). */
const INDENT = ["", "pl-5", "pl-10", "pl-14", "pl-18"] as const;

export interface TreeRow {
  readonly account: AccountDto;
  readonly depth: number;
}

/**
 * The chart as the accountant reads it: each type in code order, sub-accounts under their
 * parent. An account whose parent is missing (or of another type) is shown at the top level.
 */
export function accountTree(
  accounts: readonly AccountDto[],
  options: { readonly includeInactive: boolean },
): Record<AccountType, TreeRow[]> {
  const shown = accounts.filter((account) => options.includeInactive || account.isActive);
  const byId = new Map(shown.map((account) => [account.id, account]));
  const children = new Map<string | null, AccountDto[]>();
  for (const account of shown) {
    const parent = account.parentId ? byId.get(account.parentId) : undefined;
    const key = parent && parent.type === account.type ? parent.id : null;
    children.set(key, [...(children.get(key) ?? []), account]);
  }
  for (const list of children.values()) list.sort((a, b) => a.code.localeCompare(b.code, "en"));
  const result = Object.fromEntries(ACCOUNT_TYPES.map((type) => [type, [] as TreeRow[]])) as Record<
    AccountType,
    TreeRow[]
  >;
  const visit = (account: AccountDto, depth: number, seen: Set<string>) => {
    if (seen.has(account.id)) return;
    seen.add(account.id);
    result[account.type].push({ account, depth });
    for (const child of children.get(account.id) ?? []) visit(child, depth + 1, seen);
  };
  const seen = new Set<string>();
  for (const root of children.get(null) ?? []) visit(root, 0, seen);
  return result;
}

/** Accounts an account may sit under: same type, not itself or anything below it. */
export function parentChoices(
  accounts: readonly AccountDto[],
  type: AccountType,
  self: AccountDto | null,
): AccountDto[] {
  const below = new Set<string>();
  if (self) {
    const stack = [self.id];
    while (stack.length > 0) {
      const id = stack.pop() ?? "";
      below.add(id);
      for (const account of accounts) if (account.parentId === id) stack.push(account.id);
    }
  }
  return accounts
    .filter((account) => account.type === type && account.isActive && !below.has(account.id))
    .sort((a, b) => a.code.localeCompare(b.code, "en"));
}

function useAccountMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { method: "post" | "patch"; path: string; body: unknown }) =>
      input.method === "post"
        ? api.post<AccountDto>(input.path, input.body)
        : api.patch<AccountDto>(input.path, input.body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: accountKeys.all }),
  });
}

function AccountForm({
  accounts,
  account,
  onDone,
}: {
  accounts: readonly AccountDto[];
  account: AccountDto | null;
  onDone: () => void;
}) {
  const mutation = useAccountMutation();
  const [id] = useState(() => uuidv7());
  const [code, setCode] = useState(account?.code ?? "");
  const [name, setName] = useState(account?.name ?? "");
  const [type, setType] = useState<AccountType>(account?.type ?? "expense");
  const [parentId, setParentId] = useState(account?.parentId ?? "");
  const [active, setActive] = useState(account?.isActive ?? true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const parents = parentChoices(accounts, type, account);
  const system = account?.systemKey != null;

  const submit = () => {
    const problems: Record<string, string> = {};
    const parsedCode = accountCodeSchema.safeParse(code);
    if (!parsedCode.success) problems.code = "Use 3 to 8 digits";
    else if (accounts.some((entry) => entry.code === parsedCode.data && entry.id !== account?.id))
      problems.code = "Another account has this code";
    if (!name.trim()) problems.name = "Name the account";
    setErrors(problems);
    if (Object.keys(problems).length > 0) return;
    const request = account
      ? {
          method: "patch" as const,
          path: `/accounts/${account.id}`,
          body: {
            ...(code.trim() !== account.code ? { code: code.trim() } : {}),
            ...(name.trim() !== account.name ? { name: name.trim() } : {}),
            ...((parentId || null) !== account.parentId ? { parentId: parentId || null } : {}),
            ...(active !== account.isActive ? { isActive: active } : {}),
            ifUnmodifiedSince: account.updatedAt,
          },
        }
      : {
          method: "post" as const,
          path: "/accounts",
          body: { id, code: code.trim(), name: name.trim(), type, parentId: parentId || null },
        };
    if (account && Object.keys(request.body).length === 1) return onDone();
    mutation.mutate(request, {
      onSuccess: (saved) => {
        toast.success(
          account ? `${saved.code} · ${saved.name} saved` : `${saved.code} · ${saved.name} added`,
        );
        onDone();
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
        <DialogTitle>
          {account ? `Edit ${account.code} · ${account.name}` : "Add an account"}
        </DialogTitle>
        <DialogDescription>
          {account
            ? "The type cannot change: entries already posted depend on it."
            : "For example a new expense head (electricity, rent of a branch) or a bank account."}
        </DialogDescription>
      </DialogHeader>
      <FormError message={formError} />
      <div className="grid gap-4 sm:grid-cols-[8rem_minmax(0,1fr)]">
        <Field id="account-code" label="Code" required error={errors.code}>
          <Input
            id="account-code"
            inputMode="numeric"
            maxLength={8}
            value={code}
            aria-invalid={errors.code ? true : undefined}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
            className="font-mono tabular-nums"
          />
        </Field>
        <Field id="account-name" label="Name" required error={errors.name}>
          <Input
            id="account-name"
            maxLength={120}
            value={name}
            aria-invalid={errors.name ? true : undefined}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="account-type" label="Type" hint={account ? "Fixed once created" : undefined}>
          <SelectControl
            id="account-type"
            value={type}
            disabled={account !== null}
            onChange={(value) => {
              setType(value as AccountType);
              setParentId("");
            }}
            placeholder="Type"
            options={ACCOUNT_TYPES.map((value) => ({ value, label: ACCOUNT_TYPE_LABELS[value] }))}
          />
        </Field>
        <Field id="account-parent" label="Under" hint="Optional: groups it in the chart">
          <SelectControl
            id="account-parent"
            value={parentId}
            onChange={setParentId}
            placeholder="Top level"
            noneLabel="Top level"
            options={parents.map((entry) => ({
              value: entry.id,
              label: `${entry.code} · ${entry.name}`,
            }))}
          />
        </Field>
      </div>
      {account ? (
        <div className="flex items-start justify-between gap-3 rounded-md border p-3">
          <div className="flex flex-col gap-0.5">
            <Label htmlFor="account-active">In use</Label>
            <span className="text-xs text-muted-foreground">
              {system
                ? "Automatic postings use this account; it cannot be switched off."
                : "Switched off, it keeps its history but takes no new entries."}
            </span>
          </div>
          <Switch
            id="account-active"
            checked={active}
            disabled={system}
            onCheckedChange={setActive}
          />
        </div>
      ) : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={mutation.isPending}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          {mutation.isPending ? "Saving…" : account ? "Save" : "Add account"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function PeriodForm({ onDone }: { onDone: () => void }) {
  const business = useBusiness();
  const queryClient = useQueryClient();
  const [lockDate, setLockDate] = useState(business.data?.periodLockDate ?? "");
  const [month, setMonth] = useState(String(business.data?.fiscalYearStartMonth ?? 7));
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (body: unknown) => api.patch<unknown>("/accounting-period", body),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.business }),
        queryClient.invalidateQueries({ queryKey: queryKeys.me }),
      ]),
  });
  const today = businessDateOf(new Date());
  const submit = () => {
    const problems: Record<string, string> = {};
    if (lockDate && lockDate >= today) problems.lockDate = "Lock only days that are over";
    if (!reason.trim()) problems.reason = "Say why (kept in the audit log)";
    setErrors(problems);
    if (Object.keys(problems).length > 0 || !business.data) return;
    const body = {
      ...((lockDate || null) !== business.data.periodLockDate
        ? { periodLockDate: lockDate || null }
        : {}),
      ...(Number(month) !== business.data.fiscalYearStartMonth
        ? { fiscalYearStartMonth: Number(month) }
        : {}),
      reason: reason.trim(),
    };
    if (Object.keys(body).length === 1) return onDone();
    save.mutate(body, {
      onSuccess: () => {
        toast.success(lockDate ? `Books closed up to ${formatDate(lockDate)}` : "Books open");
        onDone();
      },
      onError: (error) => setFormError(errorMessage(error)),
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
        <DialogTitle>Accounting period</DialogTitle>
        <DialogDescription>
          Nothing can be posted on or before the lock date: corrections then go into an open day
          (docs/07 §13). Opening a locked period again is recorded in the audit log.
        </DialogDescription>
      </DialogHeader>
      <FormError message={formError} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          id="period-lock"
          label="Books closed up to"
          hint="Empty: nothing is locked"
          error={errors.lockDate}
        >
          <Input
            id="period-lock"
            type="date"
            value={lockDate}
            max={today}
            aria-invalid={errors.lockDate ? true : undefined}
            onChange={(event) => setLockDate(event.target.value)}
          />
        </Field>
        <Field id="period-month" label="Financial year starts">
          <SelectControl
            id="period-month"
            value={month}
            onChange={setMonth}
            placeholder="Month"
            options={MONTHS.map((label, index) => ({
              value: String(index + 1),
              label: `1 ${label}`,
            }))}
          />
        </Field>
      </div>
      <Field id="period-reason" label="Reason" required error={errors.reason}>
        <Input
          id="period-reason"
          maxLength={300}
          value={reason}
          aria-invalid={errors.reason ? true : undefined}
          onChange={(event) => setReason(event.target.value)}
          placeholder="e.g. October accounts checked and filed"
        />
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={save.isPending}>
          Cancel
        </Button>
        <Button type="submit" disabled={save.isPending} aria-busy={save.isPending}>
          {save.isPending ? "Saving…" : "Save"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** ACC-01 and ORG-09: the chart of accounts and the period lock. */
export function ChartOfAccounts() {
  const { can } = useSession();
  const business = useBusiness();
  const accounts = useQuery({
    queryKey: accountKeys.all,
    queryFn: () => api.get<AccountDto[]>("/accounts"),
  });
  const [includeInactive, setIncludeInactive] = useState(false);
  // The account stays set while the dialog closes, so its title is there to the end.
  const [editing, setTarget] = useState<AccountDto | "new" | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const setEditing = (next: AccountDto | "new") => {
    setTarget(next);
    setEditOpen(true);
  };
  const [period, setPeriod] = useState(false);
  const tree = useMemo(
    () => accountTree(accounts.data ?? [], { includeInactive }),
    [accounts.data, includeInactive],
  );
  const manage = can("account.manage");
  const inactiveCount = (accounts.data ?? []).filter((account) => !account.isActive).length;

  return (
    <>
      <PageHeader
        title="Chart of accounts"
        description="Where every taka is booked. Sales, purchases, stock and cash post here by themselves; add the heads your shop needs."
        primaryAction={
          manage ? (
            <Button onClick={() => setEditing("new")}>
              <Plus aria-hidden />
              Add account
            </Button>
          ) : undefined
        }
        actions={[
          ...(can("period_lock.update")
            ? [{ label: "Accounting period", icon: BookLock, onSelect: () => setPeriod(true) }]
            : []),
        ]}
      />
      <div className="flex flex-col gap-4">
        {business.data ? (
          <Card>
            <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
              <span className="flex items-center gap-2 text-sm">
                <Lock className="size-4 text-muted-foreground" aria-hidden />
                {business.data.periodLockDate ? (
                  <>
                    Books closed up to <strong>{formatDate(business.data.periodLockDate)}</strong>
                  </>
                ) : (
                  "No period is locked"
                )}
                <span className="text-muted-foreground">
                  · financial year from 1 {MONTHS[business.data.fiscalYearStartMonth - 1] ?? "July"}
                </span>
              </span>
              {can("report.accounting") ? (
                <Button asChild variant="outline" size="sm">
                  <Link href="/reports/trial_balance">
                    <Landmark aria-hidden />
                    Trial balance
                  </Link>
                </Button>
              ) : null}
            </CardContent>
          </Card>
        ) : null}
        {accounts.isPending ? (
          <PageSkeleton />
        ) : accounts.isError ? (
          <ErrorState error={accounts.error} onRetry={() => void accounts.refetch()} />
        ) : accounts.data.length === 0 ? (
          <EmptyState
            icon={Landmark}
            title="No accounts yet"
            description="The standard chart is created when the server is set up; ask an administrator to run the seed."
          />
        ) : (
          <>
            {inactiveCount > 0 ? (
              <div className="flex items-center gap-2">
                <Switch
                  id="show-inactive"
                  checked={includeInactive}
                  onCheckedChange={setIncludeInactive}
                />
                <Label htmlFor="show-inactive" className="font-normal">
                  Show {inactiveCount} switched-off account{inactiveCount === 1 ? "" : "s"}
                </Label>
              </div>
            ) : null}
            <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-2">
              {ACCOUNT_TYPES.map((type) => (
                <Card key={type}>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">{ACCOUNT_TYPE_LABELS[type]}</CardTitle>
                  </CardHeader>
                  <CardContent className="p-0">
                    {tree[type].length === 0 ? (
                      <p className="px-6 pb-4 text-sm text-muted-foreground">No accounts.</p>
                    ) : (
                      <ul className="divide-y" aria-label={ACCOUNT_TYPE_LABELS[type]}>
                        {tree[type].map(({ account, depth }) => (
                          <li
                            key={account.id}
                            className="flex items-center gap-3 px-4 py-2 sm:px-6"
                          >
                            <span
                              className={cn(
                                "flex min-w-0 flex-1 items-baseline gap-3",
                                INDENT[Math.min(depth, INDENT.length - 1)],
                              )}
                            >
                              <span className="font-mono text-sm tabular-nums text-muted-foreground">
                                {account.code}
                              </span>
                              <span
                                className={
                                  account.isActive
                                    ? "truncate"
                                    : "truncate text-muted-foreground line-through"
                                }
                              >
                                {account.name}
                              </span>
                            </span>
                            {account.systemKey ? <Badge tone="neutral">Automatic</Badge> : null}
                            {!account.isActive ? <Badge tone="warning">Off</Badge> : null}
                            {manage ? (
                              <Button
                                variant="ghost"
                                size="icon"
                                aria-label={`Edit ${account.code} ${account.name}`}
                                onClick={() => setEditing(account)}
                              >
                                <Pencil aria-hidden />
                              </Button>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
            {!manage ? (
              <Alert tone="info" title="Read only">
                Adding or changing accounts needs the “Manage the chart of accounts” permission.
              </Alert>
            ) : null}
          </>
        )}
      </div>
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent>
          {editing !== null && accounts.data ? (
            <AccountForm
              key={editing === "new" ? "new" : editing.id}
              accounts={accounts.data}
              account={editing === "new" ? null : editing}
              onDone={() => setEditOpen(false)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
      <Dialog open={period} onOpenChange={setPeriod}>
        <DialogContent>
          <PeriodForm onDone={() => setPeriod(false)} />
        </DialogContent>
      </Dialog>
    </>
  );
}
