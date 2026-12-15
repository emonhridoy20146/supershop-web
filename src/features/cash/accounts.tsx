"use client";

import {
  addPaisa,
  CASH_ACCOUNT_TYPE_LABELS,
  CASH_ACCOUNT_TYPES,
  paisa,
  uuidv7,
  type CashAccountDto,
  type CashAccountType,
  type Paisa,
} from "@supershop/shared";
import { Landmark, Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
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
import { errorMessage, isStale } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useCashAccounts, useCashMutation } from "./api";

/** Each type's accounts in name order, with the type's total (the server's balances, added). */
export function groupByType(accounts: readonly CashAccountDto[]) {
  return CASH_ACCOUNT_TYPES.map((type) => {
    const rows = accounts
      .filter((account) => account.type === type)
      .sort((a, b) => a.name.localeCompare(b.name, "en"));
    return {
      type,
      rows,
      totalPaisa: addPaisa(...rows.map((account) => paisa(account.balancePaisa))),
    };
  }).filter((group) => group.rows.length > 0);
}

export function CashAccountForm({
  account,
  onDone,
  onSaved,
}: {
  account: CashAccountDto | null;
  onDone: () => void;
  /** A new record, once added (the "+" quick-create picks it, 05 §6a). */
  onSaved?: (created: { id: string; name: string }) => void;
}) {
  const { me, activeBranch } = useSession();
  const mutation = useCashMutation();
  const [id] = useState(() => uuidv7());
  const [type, setType] = useState<"bank" | "mfs">(account?.type === "mfs" ? "mfs" : "bank");
  const [name, setName] = useState(account?.name ?? "");
  const [branchId, setBranchId] = useState(
    account ? (account.branch?.id ?? "") : (activeBranch?.id ?? ""),
  );
  const [bankName, setBankName] = useState(account?.bankName ?? "");
  const [accountNo, setAccountNo] = useState(account?.accountNo ?? "");
  const [opening, setOpening] = useState<Paisa | null>(null);
  const [active, setActive] = useState(account?.isActive ?? true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const fixed = account !== null && (account.type === "till" || account.type === "safe");
  const showsBank = (account?.type ?? type) === "bank";

  const submit = () => {
    const problems: Record<string, string> = {};
    if (!name.trim()) problems.name = "Name the account";
    if (showsBank && !bankName.trim() && !fixed) problems.bankName = "Which bank";
    if (accountNo.trim() && !/^[0-9A-Za-z -]{3,30}$/.test(accountNo.trim()))
      problems.accountNo = "3–30 letters or digits";
    setErrors(problems);
    if (Object.keys(problems).length > 0) return;
    const request = account
      ? {
          method: "patch" as const,
          path: `/cash-accounts/${account.id}`,
          body: {
            ...(name.trim() !== account.name ? { name: name.trim() } : {}),
            ...(showsBank && (bankName.trim() || null) !== account.bankName
              ? { bankName: bankName.trim() || null }
              : {}),
            ...((accountNo.trim() || null) !== account.accountNo
              ? { accountNo: accountNo.trim() || null }
              : {}),
            ...(active !== account.isActive ? { isActive: active } : {}),
            ifUnmodifiedSince: account.updatedAt,
          },
        }
      : {
          method: "post" as const,
          path: "/cash-accounts",
          body: {
            id,
            type,
            name: name.trim(),
            branchId: branchId || null,
            ...(type === "bank" ? { bankName: bankName.trim() } : {}),
            ...(accountNo.trim() ? { accountNo: accountNo.trim() } : {}),
            ...(opening ? { openingBalancePaisa: opening } : {}),
          },
        };
    if (account && Object.keys(request.body).length === 1) return onDone();
    mutation.mutate(request, {
      onSuccess: () => {
        toast.success(account ? `${name.trim()} saved` : `${name.trim()} added`);
        if (!account) onSaved?.({ id, name: name.trim() });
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
          {account ? `Edit ${account.name}` : "Add a bank account or wallet"}
        </DialogTitle>
        <DialogDescription>
          {account
            ? fixed
              ? "Every branch keeps its counter tills and safe; only the name can change."
              : "An account still holding money cannot be switched off."
            : "Each gets its own ledger account, so its balance is exact. Money already in it is recorded as the owner's capital."}
        </DialogDescription>
      </DialogHeader>
      <FormError message={formError} />
      {account ? null : (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="cash-type" label="Kind">
            <SelectControl
              id="cash-type"
              value={type}
              onChange={(value) => setType(value as "bank" | "mfs")}
              placeholder="Kind"
              options={[
                { value: "bank", label: CASH_ACCOUNT_TYPE_LABELS.bank },
                { value: "mfs", label: CASH_ACCOUNT_TYPE_LABELS.mfs },
              ]}
            />
          </Field>
          <Field
            id="cash-branch"
            label="Belongs to"
            hint="Company-wide accounts need a user of every branch"
          >
            <SelectControl
              id="cash-branch"
              value={branchId}
              onChange={setBranchId}
              placeholder="Branch"
              noneLabel="The whole company"
              options={me.branches.map((branch) => ({
                value: branch.id,
                label: `${branch.code} · ${branch.name}`,
              }))}
            />
          </Field>
        </div>
      )}
      <Field id="cash-name" label="Name" required error={errors.name}>
        <Input
          id="cash-name"
          maxLength={80}
          value={name}
          aria-invalid={errors.name ? true : undefined}
          onChange={(event) => setName(event.target.value)}
          placeholder={type === "bank" ? "e.g. City Bank current" : "e.g. bKash merchant 017…"}
        />
      </Field>
      {fixed ? null : (
        <div className="grid gap-4 sm:grid-cols-2">
          {showsBank ? (
            <Field id="cash-bank" label="Bank" required error={errors.bankName}>
              <Input
                id="cash-bank"
                maxLength={80}
                value={bankName}
                aria-invalid={errors.bankName ? true : undefined}
                onChange={(event) => setBankName(event.target.value)}
              />
            </Field>
          ) : null}
          <Field
            id="cash-number"
            label={showsBank ? "Account number" : "Wallet number"}
            error={errors.accountNo}
          >
            <Input
              id="cash-number"
              maxLength={30}
              value={accountNo}
              aria-invalid={errors.accountNo ? true : undefined}
              onChange={(event) => setAccountNo(event.target.value)}
              className="font-mono"
            />
          </Field>
        </div>
      )}
      {account ? null : (
        <Field id="cash-opening" label="Holds today" hint="Leave empty for a new, empty account">
          <MoneyInput id="cash-opening" value={opening} onChange={setOpening} />
        </Field>
      )}
      {account && !fixed ? (
        <div className="flex items-start justify-between gap-3 rounded-md border p-3">
          <div className="flex flex-col gap-0.5">
            <Label htmlFor="cash-active">In use</Label>
            <span className="text-xs text-muted-foreground">
              Switched off, it keeps its history but takes no new money.
            </span>
          </div>
          <Switch id="cash-active" checked={active} onCheckedChange={setActive} />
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

/** PAY-03: the tills, safe, bank accounts and wallets the branch uses, with what each holds. */
export function CashAccounts() {
  const { can, me, activeBranch } = useSession();
  const [showOff, setShowOff] = useState(false);
  const [branch, setBranch] = useState(activeBranch?.id ?? "all");
  const accounts = useCashAccounts({
    status: showOff ? "all" : "active",
    ...(branch !== "all" ? { branchId: branch } : {}),
  });
  const [target, setTarget] = useState<CashAccountDto | "new" | null>(null);
  const [open, setOpen] = useState(false);
  const edit = (next: CashAccountDto | "new") => {
    setTarget(next);
    setOpen(true);
  };
  const manage = can("cash_account.manage");
  const groups = groupByType(accounts.data ?? []);

  return (
    <>
      <PageHeader
        title="Cash and bank accounts"
        description="Where the money is: the counter tills and safe of each branch, and the bank accounts and wallets it pays from and into."
        primaryAction={
          manage ? (
            <Button onClick={() => edit("new")}>
              <Plus aria-hidden />
              Add account
            </Button>
          ) : undefined
        }
      />
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <div className="w-full sm:w-72">
            <SelectControl
              id="cash-branch-filter"
              ariaLabel="Branch"
              value={branch}
              onChange={setBranch}
              placeholder="Branch"
              options={[
                { value: "all", label: "Every branch" },
                ...me.branches.map((entry) => ({
                  value: entry.id,
                  label: `${entry.code} · ${entry.name} and company-wide`,
                })),
              ]}
            />
          </div>
          <div className="flex items-center gap-2">
            <Switch id="cash-show-off" checked={showOff} onCheckedChange={setShowOff} />
            <Label htmlFor="cash-show-off" className="font-normal">
              Show switched-off accounts
            </Label>
          </div>
        </div>
        {accounts.isPending ? (
          <PageSkeleton />
        ) : accounts.isError ? (
          <ErrorState error={accounts.error} onRetry={() => void accounts.refetch()} />
        ) : groups.length === 0 ? (
          <EmptyState
            icon={Landmark}
            title="No accounts"
            description="Each branch gets its tills and safe when it is created; add the bank accounts and wallets you use."
          />
        ) : (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-2">
            {groups.map((group) => (
              <Card key={group.type}>
                <CardHeader className="flex-row items-baseline justify-between gap-2 pb-2">
                  <CardTitle className="text-base">
                    {CASH_ACCOUNT_TYPE_LABELS[group.type as CashAccountType]}
                  </CardTitle>
                  <Money value={group.totalPaisa} className="font-semibold" />
                </CardHeader>
                <CardContent className="p-0">
                  <ul className="divide-y" aria-label={CASH_ACCOUNT_TYPE_LABELS[group.type]}>
                    {group.rows.map((account) => (
                      <li key={account.id} className="flex items-center gap-3 px-4 py-3 sm:px-6">
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="flex flex-wrap items-center gap-2">
                            <span className="truncate font-medium">{account.name}</span>
                            {!account.isActive ? <Badge tone="warning">Off</Badge> : null}
                          </span>
                          <span className="truncate text-xs text-muted-foreground">
                            {[
                              account.branch
                                ? `${account.branch.code} · ${account.branch.name}`
                                : "Company-wide",
                              account.bankName,
                              account.accountNo,
                              `ledger ${account.ledgerAccount.code}`,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        </span>
                        <Money value={paisa(account.balancePaisa)} className="font-medium" />
                        {manage ? (
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Edit ${account.name}`}
                            onClick={() => edit(account)}
                          >
                            <Pencil aria-hidden />
                          </Button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          {target ? (
            <CashAccountForm
              key={target === "new" ? "new" : target.id}
              account={target === "new" ? null : target}
              onDone={() => setOpen(false)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
