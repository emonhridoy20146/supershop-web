"use client";

import {
  businessDateOf,
  paisa,
  uuidv7,
  type ChequeDirection,
  type ChequeDto,
  type ChequePartyType,
  type ChequeStatus,
  type CustomerDto,
  type Paisa,
  type SupplierListItemDto,
} from "@supershop/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Ban, CheckCircle2, FileWarning, Plus, ScrollText } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { EntityPicker, CREATE_CUSTOMER, CREATE_SUPPLIER } from "@/components/entity-picker";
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
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { cashAccountLabel, useCashAccounts } from "@/features/cash/api";
import { WithQuickCreate } from "@/features/quick-create/lazy-button";

export const CHEQUE_STATUS_LABELS: Readonly<Record<ChequeStatus, string>> = {
  pending: "Pending",
  cleared: "Cleared",
  bounced: "Bounced",
  cancelled: "Cancelled",
};
const STATUS_TONES: Readonly<
  Record<ChequeStatus, "warning" | "success" | "destructive" | "neutral">
> = { pending: "warning", cleared: "success", bounced: "destructive", cancelled: "neutral" };
const DIRECTION_LABELS: Readonly<Record<ChequeDirection, string>> = {
  issued: "Written by us",
  received: "Received",
};
const PARTY_LABELS: Readonly<Record<ChequePartyType, string>> = {
  supplier: "Supplier",
  customer: "Customer",
  other: "Someone else",
};

export const chequeKeys = { all: ["cheques"] as const };

/** A pending cheque whose date has passed: the bank should have it by now. */
export function isDue(cheque: Pick<ChequeDto, "status" | "dueDate">, today: string): boolean {
  return cheque.status === "pending" && cheque.dueDate <= today;
}

function useChequeMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { path: string; body: unknown }) =>
      api.post<ChequeDto>(input.path, input.body),
    onSuccess: () =>
      Promise.all(
        [chequeKeys.all, ["purchasing"]].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}

const searchSuppliers = async (q: string) =>
  (
    await api.list<SupplierListItemDto>("/suppliers", {
      query: { q, status: "active", pageSize: 20, sort: "name" },
    })
  ).data;
const searchCustomers = async (q: string) =>
  (await api.list<CustomerDto>("/customers", { query: { q, status: "active", pageSize: 20 } }))
    .data;

/** PAY-06: a cheque received from a customer, or written outside a supplier payment. */
function RecordChequeForm({ onDone }: { onDone: () => void }) {
  const mutation = useChequeMutation();
  const today = businessDateOf(new Date());
  const [id] = useState(() => uuidv7());
  const [direction, setDirection] = useState<ChequeDirection>("received");
  const [partyType, setPartyType] = useState<ChequePartyType>("customer");
  const [party, setParty] = useState<{ id: string; name: string } | null>(null);
  const [partyName, setPartyName] = useState("");
  const [bank, setBank] = useState("");
  const [number, setNumber] = useState("");
  const [amount, setAmount] = useState<Paisa | null>(null);
  const [issueDate, setIssueDate] = useState(today);
  const [dueDate, setDueDate] = useState(today);
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const submit = () => {
    const problems: Record<string, string> = {};
    if (partyType !== "other" && !party) problems.party = `Choose the ${partyType}`;
    if (partyType === "other" && !partyName.trim()) problems.party = "Who is it from or to?";
    if (!bank.trim()) problems.bank = "Which bank";
    if (!/^[0-9A-Za-z-]{4,20}$/.test(number.trim())) problems.number = "4–20 letters or digits";
    if (amount === null || amount <= 0) problems.amount = "Enter the amount";
    if (!issueDate) problems.issueDate = "When it was written";
    if (!dueDate || dueDate < issueDate) problems.dueDate = "On or after the day it was written";
    setErrors(problems);
    if (Object.keys(problems).length > 0) return;
    mutation.mutate(
      {
        path: "/cheques",
        body: {
          id,
          direction,
          partyType,
          partyId: partyType === "other" ? null : (party?.id ?? null),
          partyName: partyType === "other" ? partyName.trim() : (party?.name ?? ""),
          bank: bank.trim(),
          number: number.trim(),
          amountPaisa: amount,
          issueDate,
          dueDate,
          cashAccountId: null,
          ...(note.trim() ? { note: note.trim() } : {}),
        },
      },
      {
        onSuccess: () => {
          toast.success(`Cheque ${number.trim()} recorded`);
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
        <DialogTitle>Record a cheque</DialogTitle>
        <DialogDescription>
          For cheques received from customers or written outside a supplier payment. Recording one
          posts nothing; the money moves with the payment or collection it settles.
        </DialogDescription>
      </DialogHeader>
      <FormError message={formError} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="cheque-direction" label="Cheque">
          <SelectControl
            id="cheque-direction"
            value={direction}
            onChange={(value) => setDirection(value as ChequeDirection)}
            placeholder="Cheque"
            options={(["received", "issued"] as const).map((value) => ({
              value,
              label: DIRECTION_LABELS[value],
            }))}
          />
        </Field>
        <Field id="cheque-party-type" label={direction === "received" ? "From" : "To"}>
          <SelectControl
            id="cheque-party-type"
            value={partyType}
            onChange={(value) => {
              setPartyType(value as ChequePartyType);
              setParty(null);
            }}
            placeholder="Party"
            options={(["customer", "supplier", "other"] as const).map((value) => ({
              value,
              label: PARTY_LABELS[value],
            }))}
          />
        </Field>
      </div>
      <Field
        id="cheque-party"
        label={partyType === "other" ? "Name" : PARTY_LABELS[partyType]}
        required
        error={errors.party}
      >
        {partyType === "other" ? (
          <Input
            id="cheque-party"
            maxLength={120}
            value={partyName}
            onChange={(event) => setPartyName(event.target.value)}
          />
        ) : partyType === "supplier" ? (
          <EntityPicker<SupplierListItemDto>
            create={CREATE_SUPPLIER}
            id="cheque-party"
            value={null}
            onChange={(value) => setParty(value ? { id: value.id, name: value.name } : null)}
            search={searchSuppliers}
            getKey={(value) => value.id}
            renderOption={(value) => value.name}
            renderValue={(value) => value.name}
            placeholder={party?.name ?? "Search suppliers"}
            queryKey={["suppliers", "picker"]}
            invalid={Boolean(errors.party)}
          />
        ) : (
          <EntityPicker<CustomerDto>
            create={CREATE_CUSTOMER}
            id="cheque-party"
            value={null}
            onChange={(value) => setParty(value ? { id: value.id, name: value.name } : null)}
            search={searchCustomers}
            getKey={(value) => value.id}
            renderOption={(value) => `${value.name} · ${value.code}`}
            renderValue={(value) => value.name}
            placeholder={party?.name ?? "Search name or phone"}
            queryKey={["customers", "picker"]}
            invalid={Boolean(errors.party)}
          />
        )}
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field id="cheque-bank" label="Bank" required error={errors.bank}>
          <Input
            id="cheque-bank"
            maxLength={80}
            value={bank}
            onChange={(event) => setBank(event.target.value)}
            placeholder="e.g. Sonali Bank"
          />
        </Field>
        <Field id="cheque-number" label="Cheque number" required error={errors.number}>
          <Input
            id="cheque-number"
            maxLength={20}
            value={number}
            onChange={(event) => setNumber(event.target.value)}
            className="font-mono"
          />
        </Field>
        <Field id="cheque-amount" label="Amount" required error={errors.amount}>
          <MoneyInput id="cheque-amount" value={amount} onChange={setAmount} />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="cheque-issue" label="Written on" required error={errors.issueDate}>
          <Input
            id="cheque-issue"
            type="date"
            value={issueDate}
            onChange={(event) => setIssueDate(event.target.value)}
          />
        </Field>
        <Field
          id="cheque-due"
          label="Cheque date"
          hint="The day it can be cashed"
          required
          error={errors.dueDate}
        >
          <Input
            id="cheque-due"
            type="date"
            value={dueDate}
            min={issueDate || undefined}
            onChange={(event) => setDueDate(event.target.value)}
          />
        </Field>
      </div>
      <Field id="cheque-note" label="Note">
        <Input
          id="cheque-note"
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
          Record cheque
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Cleared, bounced or cancelled: the bank's answer, with a note. */
function StatusForm({
  cheque,
  status,
  onDone,
}: {
  cheque: ChequeDto;
  status: Exclude<ChequeStatus, "pending">;
  onDone: () => void;
}) {
  const mutation = useChequeMutation();
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const needsAccount = status === "cleared" && !cheque.cashAccount;
  const { activeBranch } = useSession();
  const banks = useCashAccounts(
    { type: "bank", ...(activeBranch ? { branchId: activeBranch.id } : {}) },
    { enabled: needsAccount },
  );
  const [bankId, setBankId] = useState("");
  const effects: Record<typeof status, string> = {
    cleared:
      cheque.direction === "issued"
        ? "The bank has paid it."
        : `The money is in ${cheque.cashAccount?.name ?? "the bank"}.`,
    bounced: cheque.supplierPaymentId
      ? "The supplier payment it made is voided: the supplier is owed again."
      : "The bank refused it. Settle the debt another way.",
    cancelled: cheque.supplierPaymentId
      ? "The supplier payment it made is voided: the supplier is owed again."
      : "The cheque will not be presented.",
  };
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (needsAccount && !bankId) return setError("Choose the bank account it cleared through");
        mutation.mutate(
          {
            path: `/cheques/${cheque.id}/status`,
            body: {
              status,
              ...(needsAccount ? { cashAccountId: bankId } : {}),
              ...(note.trim() ? { note: note.trim() } : {}),
            },
          },
          {
            onSuccess: () => {
              toast.success(
                `Cheque ${cheque.number} ${CHEQUE_STATUS_LABELS[status].toLowerCase()}`,
              );
              onDone();
            },
            onError: (failure) => setError(errorMessage(failure)),
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>
          {CHEQUE_STATUS_LABELS[status]}: {cheque.bank} {cheque.number}
        </DialogTitle>
        <DialogDescription>
          <Money value={paisa(cheque.amountPaisa)} /> · {cheque.partyName}. {effects[status]}
        </DialogDescription>
      </DialogHeader>
      <FormError message={error} />
      {needsAccount ? (
        <Field
          id="cheque-bank-account"
          label={cheque.direction === "received" ? "Paid into" : "Paid from"}
          required
          hint={
            banks.data && banks.data.length === 0
              ? "No bank account is set up: add one under Cash and bank → Accounts."
              : undefined
          }
        >
          <WithQuickCreate entity="cashAccount" onCreated={(created) => setBankId(created.id)}>
            <SelectControl
              id="cheque-bank-account"
              value={bankId}
              onChange={setBankId}
              placeholder={banks.isPending ? "Loading…" : "Choose a bank account"}
              options={(banks.data ?? []).map((account) => ({
                value: account.id,
                label: cashAccountLabel(account),
              }))}
            />
          </WithQuickCreate>
        </Field>
      ) : null}
      <Field id="cheque-status-note" label="Note">
        <Input
          id="cheque-status-note"
          maxLength={300}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder={status === "bounced" ? "e.g. Insufficient funds" : undefined}
        />
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={mutation.isPending}>
          Cancel
        </Button>
        <Button
          type="submit"
          variant={status === "cleared" ? "default" : "destructive"}
          disabled={mutation.isPending}
          aria-busy={mutation.isPending}
        >
          Mark {CHEQUE_STATUS_LABELS[status].toLowerCase()}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** PAY-06: every cheque written and received, by the date it can be cashed. */
export function ChequeRegister() {
  const { can, activeBranch } = useSession();
  const today = businessDateOf(new Date());
  const [recording, setRecording] = useState(false);
  // The target stays set while the dialog closes, so its title is there to the end.
  const [changing, setTarget] = useState<{
    cheque: ChequeDto;
    status: Exclude<ChequeStatus, "pending">;
  } | null>(null);
  const [statusOpen, setStatusOpen] = useState(false);
  const setChanging = (next: { cheque: ChequeDto; status: Exclude<ChequeStatus, "pending"> }) => {
    setTarget(next);
    setStatusOpen(true);
  };
  const screen = useListScreen<ChequeDto>({
    screen: "accounting.cheques",
    path: "/cheques",
    queryKey: (query) => [...chequeKeys.all, { ...query, branch: activeBranch?.id ?? null }],
    sort: "dueDate",
    filters: { direction: "", status: "pending", dueFrom: "", dueTo: "" },
  });
  const { state, update } = screen;
  const manage = can("cheque.manage");

  const columns: ColumnDef<ChequeDto>[] = [
    {
      id: "due",
      header: "Cheque date",
      cell: ({ row }) => (
        <span
          className={
            isDue(row.original, today)
              ? "font-medium whitespace-nowrap text-warning-strong"
              : "whitespace-nowrap"
          }
        >
          {formatDate(row.original.dueDate)}
        </span>
      ),
      meta: { label: "Cheque date", sortField: "dueDate", csv: (cheque) => cheque.dueDate },
    },
    {
      id: "cheque",
      header: "Cheque",
      cell: ({ row }) => (
        <span className="flex flex-col">
          <span className="font-mono">{row.original.number}</span>
          <span className="text-xs text-muted-foreground">{row.original.bank}</span>
        </span>
      ),
      meta: { label: "Cheque", csv: (cheque) => `${cheque.bank} ${cheque.number}` },
    },
    {
      id: "direction",
      header: "Kind",
      cell: ({ row }) => DIRECTION_LABELS[row.original.direction],
      meta: { label: "Kind", lowPriority: true, csv: (cheque) => cheque.direction },
    },
    {
      id: "party",
      header: "From / to",
      cell: ({ row }) =>
        row.original.supplierPaymentId ? (
          <Link
            href={`/purchasing/payments/${row.original.supplierPaymentId}`}
            className="hover:underline"
          >
            {row.original.partyName}
          </Link>
        ) : (
          row.original.partyName
        ),
      meta: { label: "From / to", csv: (cheque) => cheque.partyName },
    },
    {
      id: "amount",
      header: "Amount",
      cell: ({ row }) => <Money value={paisa(row.original.amountPaisa)} />,
      meta: {
        label: "Amount",
        align: "right",
        sortField: "amountPaisa",
        csv: (cheque) => cheque.amountPaisa,
      },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => (
        <Badge tone={STATUS_TONES[row.original.status]}>
          {CHEQUE_STATUS_LABELS[row.original.status]}
        </Badge>
      ),
      meta: { label: "Status", csv: (cheque) => cheque.status },
    },
    ...(manage
      ? [
          {
            id: "actions",
            header: () => <span className="sr-only">Actions</span>,
            cell: ({ row }: { row: { original: ChequeDto } }) =>
              row.original.status === "pending" ? (
                <span className="flex justify-end gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Cleared: cheque ${row.original.number}`}
                    onClick={() => setChanging({ cheque: row.original, status: "cleared" })}
                  >
                    <CheckCircle2 aria-hidden />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Bounced: cheque ${row.original.number}`}
                    onClick={() => setChanging({ cheque: row.original, status: "bounced" })}
                  >
                    <FileWarning aria-hidden />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Cancel cheque ${row.original.number}`}
                    onClick={() => setChanging({ cheque: row.original, status: "cancelled" })}
                  >
                    <Ban aria-hidden />
                  </Button>
                </span>
              ) : null,
            meta: { label: "Actions", csv: () => "" },
          } satisfies ColumnDef<ChequeDto>,
        ]
      : []),
  ];

  const addButton = manage ? (
    <Button onClick={() => setRecording(true)}>
      <Plus aria-hidden />
      Record cheque
    </Button>
  ) : undefined;

  return (
    <>
      <PageHeader
        title="Cheque register"
        description="Cheques written to suppliers and received from customers, by the day they can be cashed. Mark each one when the bank clears, bounces or it is cancelled."
        primaryAction={addButton}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(cheque) => cheque.id}
        caption="Cheques"
        exportName="cheques"
        toolbar={
          <FilterBar
            dateRange={{
              from: state.filters.dueFrom ?? "",
              to: state.filters.dueTo ?? "",
              onChange: ({ from, to }) => update({ dueFrom: from, dueTo: to }),
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status || "any",
                options: [
                  { value: "any", label: "Any status" },
                  ...(Object.keys(CHEQUE_STATUS_LABELS) as ChequeStatus[]).map((value) => ({
                    value,
                    label: CHEQUE_STATUS_LABELS[value],
                  })),
                ],
                onChange: (value) => update({ status: value === "any" ? "" : value }),
              },
              {
                key: "direction",
                label: "Kind",
                value: state.filters.direction || "any",
                options: [
                  { value: "any", label: "Written and received" },
                  { value: "issued", label: DIRECTION_LABELS.issued },
                  { value: "received", label: DIRECTION_LABELS.received },
                ],
                onChange: (value) => update({ direction: value === "any" ? "" : value }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(cheque) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono font-medium">
                {cheque.bank} {cheque.number}
              </span>
              <Badge tone={STATUS_TONES[cheque.status]}>
                {CHEQUE_STATUS_LABELS[cheque.status]}
              </Badge>
            </div>
            <span className="text-sm">
              {DIRECTION_LABELS[cheque.direction]} · {cheque.partyName}
            </span>
            <span className="flex flex-wrap items-center justify-between gap-x-2 text-sm text-muted-foreground">
              <span
                className={isDue(cheque, today) ? "font-medium text-warning-strong" : undefined}
              >
                Dated {formatDate(cheque.dueDate)}
              </span>
              <Money value={paisa(cheque.amountPaisa)} className="text-foreground" />
            </span>
            {manage && cheque.status === "pending" ? (
              <span className="flex flex-wrap gap-2 pt-1">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setChanging({ cheque, status: "cleared" })}
                >
                  Cleared
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setChanging({ cheque, status: "bounced" })}
                >
                  Bounced
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setChanging({ cheque, status: "cancelled" })}
                >
                  Cancel
                </Button>
              </span>
            ) : null}
          </div>
        )}
        empty={
          <EmptyState
            icon={ScrollText}
            title={screen.filtered ? "No cheques match" : "No cheques yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Cheques written for supplier payments appear here by themselves; record received ones by hand."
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
      <Dialog open={recording} onOpenChange={setRecording}>
        <DialogContent className="md:max-w-2xl">
          {/* The content mounts each time the dialog opens, so the form starts empty. */}
          <RecordChequeForm onDone={() => setRecording(false)} />
        </DialogContent>
      </Dialog>
      <Dialog open={statusOpen} onOpenChange={setStatusOpen}>
        <DialogContent>
          {changing ? (
            <StatusForm
              key={`${changing.cheque.id}-${changing.status}`}
              cheque={changing.cheque}
              status={changing.status}
              onDone={() => setStatusOpen(false)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
