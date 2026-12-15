"use client";

import {
  businessDateOf,
  CASH_ACCOUNT_TYPE_LABELS,
  paisa,
  uuidv7,
  type CashAccountDto,
  type CashTransferDto,
  type Paisa,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { ArrowLeftRight, ArrowRight, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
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
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { formatDate } from "@/lib/format";
import { cashAccountLabel, cashKeys, useCashAccounts, useCashMutation } from "./api";
import { WithQuickCreate } from "@/features/quick-create/lazy-button";

/** The till is never a side of a transfer: drawer cash moves through the shift (D-101). */
export function transferAccounts(accounts: readonly CashAccountDto[]): CashAccountDto[] {
  return accounts.filter((account) => account.type !== "till" && account.isActive);
}

/** A safe or till into a bank account is a deposit (PAY-04). */
export function isDeposit(
  from: Pick<CashAccountDto, "type"> | undefined,
  to: Pick<CashAccountDto, "type"> | undefined,
): boolean {
  return Boolean(
    from && to && (from.type === "safe" || from.type === "till") && to.type === "bank",
  );
}

function TransferForm({ onDone }: { onDone: () => void }) {
  const { activeBranch } = useSession();
  const mutation = useCashMutation();
  // Transfers stay within the acting branch or company-wide accounts (D-101).
  const accounts = useCashAccounts(activeBranch ? { branchId: activeBranch.id } : {});
  const usable = transferAccounts(accounts.data ?? []);
  const [id] = useState(() => uuidv7());
  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [amount, setAmount] = useState<Paisa | null>(null);
  const [date, setDate] = useState(businessDateOf(new Date()));
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const from = usable.find((account) => account.id === fromId);
  const to = usable.find((account) => account.id === toId);
  const deposit = isDeposit(from, to);
  const options = (exclude: string) =>
    usable
      .filter((account) => account.id !== exclude)
      .map((account) => ({
        value: account.id,
        label: `${cashAccountLabel(account)} (${CASH_ACCOUNT_TYPE_LABELS[account.type].toLowerCase()})`,
      }));

  const submit = () => {
    const problems: Record<string, string> = {};
    if (!from) problems.from = "Where the money comes from";
    if (!to) problems.to = "Where it goes";
    if (amount === null || amount <= 0) problems.amount = "Enter the amount";
    else if (from && from.type !== "bank" && amount > from.balancePaisa)
      problems.amount = "More than the account holds";
    setErrors(problems);
    if (Object.keys(problems).length > 0) return;
    mutation.mutate(
      {
        method: "post",
        path: "/cash-transfers",
        body: {
          id,
          fromAccountId: fromId,
          toAccountId: toId,
          amountPaisa: amount,
          businessDate: date,
          ...(reference.trim() ? { reference: reference.trim() } : {}),
          ...(note.trim() ? { note: note.trim() } : {}),
        },
      },
      {
        onSuccess: () => {
          toast.success(deposit ? "Deposit recorded" : "Transfer recorded");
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
        <DialogTitle>{deposit ? "Bank deposit" : "Move money"}</DialogTitle>
        <DialogDescription>
          Between the safe, bank accounts and wallets. Cash leaves a counter drawer through the
          shift (cash drop), not here.
        </DialogDescription>
      </DialogHeader>
      <FormError message={formError} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          id="transfer-from"
          label="From"
          required
          error={errors.from}
          hint={
            from ? (
              <>
                Holds <Money value={paisa(from.balancePaisa)} />
              </>
            ) : undefined
          }
        >
          <WithQuickCreate entity="cashAccount" onCreated={(created) => setFromId(created.id)}>
            <SelectControl
              id="transfer-from"
              value={fromId}
              onChange={setFromId}
              placeholder={accounts.isPending ? "Loading…" : "Choose an account"}
              options={options(toId)}
              invalid={Boolean(errors.from)}
            />
          </WithQuickCreate>
        </Field>
        <Field id="transfer-to" label="To" required error={errors.to}>
          <WithQuickCreate entity="cashAccount" onCreated={(created) => setToId(created.id)}>
            <SelectControl
              id="transfer-to"
              value={toId}
              onChange={setToId}
              placeholder={accounts.isPending ? "Loading…" : "Choose an account"}
              options={options(fromId)}
              invalid={Boolean(errors.to)}
            />
          </WithQuickCreate>
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="transfer-amount" label="Amount" required error={errors.amount}>
          <MoneyInput id="transfer-amount" value={amount} onChange={setAmount} />
        </Field>
        <Field id="transfer-date" label="Date">
          <Input
            id="transfer-date"
            type="date"
            value={date}
            max={businessDateOf(new Date())}
            onChange={(event) => setDate(event.target.value)}
          />
        </Field>
      </div>
      <Field
        id="transfer-reference"
        label={deposit ? "Deposit slip number" : "Reference"}
        hint="Bank transaction or slip number"
      >
        <Input
          id="transfer-reference"
          maxLength={80}
          value={reference}
          onChange={(event) => setReference(event.target.value)}
        />
      </Field>
      <Field id="transfer-note" label="Note">
        <Input
          id="transfer-note"
          maxLength={300}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={mutation.isPending}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          {deposit ? "Record deposit" : "Move money"}
        </Button>
      </DialogFooter>
    </form>
  );
}

const columns: ColumnDef<CashTransferDto>[] = [
  {
    id: "number",
    header: "Number",
    cell: ({ row }) => <span className="font-mono whitespace-nowrap">{row.original.number}</span>,
    meta: { label: "Number", csv: (transfer) => transfer.number },
  },
  {
    id: "date",
    header: "Date",
    cell: ({ row }) => (
      <span className="whitespace-nowrap">{formatDate(row.original.businessDate)}</span>
    ),
    meta: { label: "Date", sortField: "businessDate", csv: (transfer) => transfer.businessDate },
  },
  {
    id: "route",
    header: "From → to",
    cell: ({ row }) => (
      <span className="flex flex-wrap items-center gap-1">
        {row.original.from.name}
        <ArrowRight className="size-3.5 text-muted-foreground" aria-label="to" />
        {row.original.to.name}
        {row.original.isDeposit ? <Badge tone="info">Deposit</Badge> : null}
      </span>
    ),
    meta: {
      label: "From → to",
      csv: (transfer) => `${transfer.from.name} -> ${transfer.to.name}`,
    },
  },
  {
    id: "reference",
    header: "Reference",
    cell: ({ row }) => row.original.reference ?? "—",
    meta: { label: "Reference", lowPriority: true, csv: (transfer) => transfer.reference ?? "" },
  },
  {
    id: "amount",
    header: "Amount",
    cell: ({ row }) => <Money value={paisa(row.original.amountPaisa)} />,
    meta: {
      label: "Amount",
      align: "right",
      sortField: "amountPaisa",
      csv: (transfer) => transfer.amountPaisa,
    },
  },
];

/** PAY-03/04: money moved between the safe, banks and wallets, deposits marked. */
export function CashTransfers() {
  const { can, activeBranch } = useSession();
  const [open, setOpen] = useState(false);
  const screen = useListScreen<CashTransferDto>({
    screen: "cash.transfers",
    path: "/cash-transfers",
    queryKey: (query) => [
      ...cashKeys.all,
      "transfers",
      { ...query, branch: activeBranch?.id ?? null },
    ],
    sort: "-createdAt",
    filters: { kind: "all", from: "", to: "" },
  });
  const { state, update } = screen;
  const addButton = can("cash_transfer.create") ? (
    <Button onClick={() => setOpen(true)}>
      <Plus aria-hidden />
      Transfer or deposit
    </Button>
  ) : undefined;
  return (
    <>
      <PageHeader
        title="Transfers and deposits"
        description="Money moved between the safe, bank accounts and wallets. Cash from the safe into a bank is a deposit."
        primaryAction={addButton}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(transfer) => transfer.id}
        caption="Transfers and deposits"
        exportName="cash-transfers"
        toolbar={
          <FilterBar
            dateRange={{
              from: state.filters.from ?? "",
              to: state.filters.to ?? "",
              onChange: ({ from, to }) => update({ from, to }),
            }}
            filters={[
              {
                key: "kind",
                label: "Kind",
                value: state.filters.kind ?? "all",
                options: [
                  { value: "all", label: "Every transfer" },
                  { value: "deposit", label: "Bank deposits only" },
                ],
                onChange: (kind) => update({ kind }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(transfer) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono font-medium">{transfer.number}</span>
              <Money value={paisa(transfer.amountPaisa)} className="font-medium" />
            </div>
            <span className="text-sm">
              {transfer.from.name} → {transfer.to.name}
              {transfer.isDeposit ? " · deposit" : ""}
            </span>
            <span className="text-sm text-muted-foreground">
              {formatDate(transfer.businessDate)}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={ArrowLeftRight}
            title={screen.filtered ? "No transfers match" : "No transfers yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Record a bank deposit from the safe, or money moved between accounts."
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
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="md:max-w-xl">
          <TransferForm onDone={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  );
}
