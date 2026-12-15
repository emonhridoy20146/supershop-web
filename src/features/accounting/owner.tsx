"use client";

import {
  businessDateOf,
  CASH_ACCOUNT_TYPE_LABELS,
  paisa,
  uuidv7,
  type OwnerTransactionDto,
  type OwnerTransactionType,
  type Paisa,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { HandCoins, Plus } from "lucide-react";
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
import { cashAccountLabel, useCashAccounts } from "@/features/cash/api";
import { ledgerKeys, useLedgerMutation } from "@/features/expenses/api";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { formatDate } from "@/lib/format";
import { WithQuickCreate } from "@/features/quick-create/lazy-button";

export const OWNER_TYPE_LABELS: Readonly<Record<OwnerTransactionType, string>> = {
  drawing: "Drawing",
  capital: "Capital put in",
};

function TypeBadge({ type }: { type: OwnerTransactionType }) {
  return <Badge tone={type === "capital" ? "success" : "warning"}>{OWNER_TYPE_LABELS[type]}</Badge>;
}

function OwnerForm({ onDone }: { onDone: () => void }) {
  const { activeBranch } = useSession();
  const mutation = useLedgerMutation();
  const accounts = useCashAccounts(activeBranch ? { branchId: activeBranch.id } : {});
  // Drawer cash moves through the shift: drawings and capital use the safe, a bank or a wallet.
  const usable = (accounts.data ?? []).filter(
    (account) => account.type !== "till" && account.isActive,
  );
  const today = businessDateOf(new Date());
  const [id] = useState(() => uuidv7());
  const [type, setType] = useState<OwnerTransactionType>("drawing");
  const [accountId, setAccountId] = useState("");
  const [amount, setAmount] = useState<Paisa | null>(null);
  const [date, setDate] = useState(today);
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const account = usable.find((entry) => entry.id === accountId);

  const submit = () => {
    const problems: Record<string, string> = {};
    if (!account) problems.account = "Choose the account";
    if (amount === null || amount <= 0) problems.amount = "Enter the amount";
    else if (
      type === "drawing" &&
      account &&
      account.type !== "bank" &&
      amount > account.balancePaisa
    )
      problems.amount = "More than the account holds";
    setErrors(problems);
    if (Object.keys(problems).length > 0 || amount === null) return;
    setFormError(null);
    mutation.mutate(
      {
        method: "post",
        path: "/owner-transactions",
        body: {
          id,
          type,
          cashAccountId: accountId,
          amountPaisa: amount,
          businessDate: date,
          ...(note.trim() ? { note: note.trim() } : {}),
        },
      },
      {
        onSuccess: () => {
          toast.success(type === "drawing" ? "Drawing recorded" : "Capital recorded");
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
        <DialogTitle>
          {type === "drawing" ? "Record an owner drawing" : "Record capital put in"}
        </DialogTitle>
        <DialogDescription>
          Money the owner takes out of the business, or puts into it. It moves the owner&apos;s
          equity, not the profit.
        </DialogDescription>
      </DialogHeader>
      <FormError message={formError} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="owner-type" label="Kind">
          <SelectControl
            id="owner-type"
            value={type}
            onChange={(value) => setType(value as OwnerTransactionType)}
            placeholder="Kind"
            options={[
              { value: "drawing", label: "Drawing (taken out)" },
              { value: "capital", label: "Capital (put in)" },
            ]}
          />
        </Field>
        <Field
          id="owner-account"
          label={type === "drawing" ? "Taken from" : "Paid into"}
          required
          error={errors.account}
          hint={
            account ? (
              <>
                Holds <Money value={paisa(account.balancePaisa)} />
              </>
            ) : undefined
          }
        >
          <WithQuickCreate entity="cashAccount" onCreated={(created) => setAccountId(created.id)}>
            <SelectControl
              id="owner-account"
              value={accountId}
              onChange={setAccountId}
              placeholder={accounts.isPending ? "Loading…" : "Choose an account"}
              options={usable.map((entry) => ({
                value: entry.id,
                label: `${cashAccountLabel(entry)} (${CASH_ACCOUNT_TYPE_LABELS[entry.type].toLowerCase()})`,
              }))}
              invalid={Boolean(errors.account)}
            />
          </WithQuickCreate>
        </Field>
        <Field id="owner-amount" label="Amount" required error={errors.amount}>
          <MoneyInput id="owner-amount" value={amount} onChange={setAmount} />
        </Field>
        <Field id="owner-date" label="Date">
          <Input
            id="owner-date"
            type="date"
            value={date}
            max={today}
            onChange={(event) => setDate(event.target.value || today)}
          />
        </Field>
      </div>
      <Field id="owner-note" label="Note">
        <Input
          id="owner-note"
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
          {mutation.isPending ? "Saving…" : "Record"}
        </Button>
      </DialogFooter>
    </form>
  );
}

const columns: ColumnDef<OwnerTransactionDto>[] = [
  {
    id: "number",
    header: "Number",
    cell: ({ row }) => <span className="font-mono whitespace-nowrap">{row.original.number}</span>,
    meta: { label: "Number", csv: (entry) => entry.number },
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
    id: "type",
    header: "Kind",
    cell: ({ row }) => <TypeBadge type={row.original.type} />,
    meta: { label: "Kind", csv: (entry) => entry.type },
  },
  {
    id: "account",
    header: "Account",
    cell: ({ row }) => row.original.cashAccount.name,
    meta: { label: "Account", csv: (entry) => entry.cashAccount.name },
  },
  {
    id: "note",
    header: "Note",
    cell: ({ row }) => row.original.note ?? "—",
    meta: { label: "Note", lowPriority: true, csv: (entry) => entry.note ?? "" },
  },
  {
    id: "by",
    header: "Recorded by",
    cell: ({ row }) => row.original.createdBy?.name ?? "—",
    meta: { label: "Recorded by", lowPriority: true, csv: (entry) => entry.createdBy?.name ?? "" },
  },
  {
    id: "amount",
    header: "Amount",
    cell: ({ row }) => <Money value={paisa(row.original.amountPaisa)} />,
    meta: {
      label: "Amount",
      align: "right",
      sortField: "amountPaisa",
      csv: (entry) => entry.amountPaisa,
    },
  },
];

/** ACC-04: money the owner takes out (drawings) or puts in (capital). */
export function OwnerTransactions() {
  const { can, activeBranch } = useSession();
  const [open, setOpen] = useState(false);
  const screen = useListScreen<OwnerTransactionDto>({
    screen: "accounting.owner",
    path: "/owner-transactions",
    queryKey: (query) => ledgerKeys.owner({ ...query, branch: activeBranch?.id ?? null }),
    sort: "-businessDate",
    filters: { type: "", from: "", to: "" },
  });
  const { state, update } = screen;
  const addButton = can("drawing.create") ? (
    <Button onClick={() => setOpen(true)}>
      <Plus aria-hidden />
      Drawing or capital
    </Button>
  ) : undefined;
  return (
    <>
      <PageHeader
        title="Owner drawings and capital"
        description="What the owner took out of the business for personal use, and the money put in. Both change the owner's equity, not the profit."
        primaryAction={addButton}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(entry) => entry.id}
        caption="Owner drawings and capital"
        exportName="owner-transactions"
        toolbar={
          <FilterBar
            dateRange={{
              from: state.filters.from ?? "",
              to: state.filters.to ?? "",
              onChange: ({ from, to }) => update({ from, to }),
            }}
            filters={[
              {
                key: "type",
                label: "Kind",
                value: state.filters.type || "any",
                options: [
                  { value: "any", label: "Both" },
                  { value: "drawing", label: "Drawings" },
                  { value: "capital", label: "Capital" },
                ],
                onChange: (value) => update({ type: value === "any" ? "" : value }),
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
              <Money value={paisa(entry.amountPaisa)} className="font-medium" />
            </div>
            <span className="flex flex-wrap items-center gap-2 text-sm">
              <TypeBadge type={entry.type} />
              {entry.cashAccount.name}
            </span>
            <span className="text-sm text-muted-foreground">
              {formatDate(entry.businessDate)}
              {entry.note ? ` · ${entry.note}` : ""}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={HandCoins}
            title={screen.filtered ? "Nothing matches" : "No drawings or capital yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Record money the owner takes for personal use, or puts into the shop."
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
          <OwnerForm onDone={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  );
}
