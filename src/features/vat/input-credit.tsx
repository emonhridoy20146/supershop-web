"use client";

import {
  businessDateOf,
  INPUT_CREDIT_STATUS_LABELS,
  INPUT_CREDIT_STATUSES,
  paisa,
  uuidv7,
  VAT_ADJUSTMENT_REASON_LABELS,
  type InputCreditProblem,
  type InputCreditRowDto,
  type InputCreditStatus,
  type InputCreditTotalsDto,
  type VatAdjustmentDto,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { BookOpen, FileCheck2, Scale, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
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
import { useListScreen } from "@/features/settings/list-screen";
import { formatDate } from "@/lib/format";
import { useVatMutation, vatKeys } from "./api";

export const INPUT_CREDIT_PROBLEM_LABELS: Readonly<Record<InputCreditProblem, string>> = {
  no_mushak: "No Mushak-6.3 from the supplier",
  bin_missing: "Supplier has no BIN",
  bin_mismatch: "Supplier BIN does not check out",
  not_recoverable: "VAT not recoverable on these goods",
  bank_payment_due: "Must be paid through a bank",
  bank_payment_missing: "Was not paid through a bank in time",
};

const STATUS_TONE: Readonly<
  Record<InputCreditStatus, "success" | "warning" | "destructive" | "info" | "neutral">
> = {
  claimed: "success",
  at_risk: "warning",
  taken_back: "destructive",
  claimable_late: "info",
  late_claimed: "success",
  expired: "destructive",
  blocked: "warning",
  not_recoverable: "neutral",
};

/** The totals the list adds to its paging meta. */
export function inputCreditTotals(meta: object | undefined): InputCreditTotalsDto | null {
  if (!meta || !("totals" in meta)) return null;
  const totals: unknown = (meta as Record<string, unknown>).totals;
  return typeof totals === "object" && totals !== null && "claimedVatPaisa" in totals
    ? (totals as InputCreditTotalsDto)
    : null;
}

/** Days until a date (negative once past). */
export function daysUntil(date: string, today: string): number {
  return Math.round(
    (new Date(`${date}T00:00:00Z`).getTime() - new Date(`${today}T00:00:00Z`).getTime()) /
      86_400_000,
  );
}

function StatusBadge({ status }: { status: InputCreditStatus }) {
  return <Badge tone={STATUS_TONE[status]}>{INPUT_CREDIT_STATUS_LABELS[status]}</Badge>;
}

function LateClaimForm({ row, onDone }: { row: InputCreditRowDto; onDone: () => void }) {
  const mutation = useVatMutation();
  const today = businessDateOf(new Date());
  const [id] = useState(() => uuidv7());
  const [mushakNo, setMushakNo] = useState(row.mushakNo ?? "");
  const [mushakDate, setMushakDate] = useState(row.mushakDate ?? row.goodsReceipt.businessDate);
  const [reason, setReason] = useState("Mushak-6.3 received after the purchase was posted");
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    if (!mushakNo.trim()) return setError("Enter the Mushak-6.3 number");
    if (!mushakDate) return setError("Enter the Mushak-6.3 date");
    if (!reason.trim()) return setError("Say why it is claimed late");
    setError(null);
    mutation.mutate(
      {
        path: `/vat/input-credit/${row.goodsReceipt.id}/claim`,
        body: { id, mushakNo: mushakNo.trim(), mushakDate, reason: reason.trim() },
      },
      {
        onSuccess: (saved) => {
          const adjustment = saved as VatAdjustmentDto;
          toast.success(`${adjustment.number}: input VAT claimed`);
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
        <DialogTitle>Claim input VAT late</DialogTitle>
        <DialogDescription>
          <Money value={paisa(row.vatPaisa)} /> on {row.goodsReceipt.number ?? "the receipt"} from{" "}
          {row.supplier.name}, claimed as a decreasing adjustment in this month&apos;s return. The
          deadline is {formatDate(row.claimDeadline)}.
        </DialogDescription>
      </DialogHeader>
      <FormError message={error} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="claim-mushak" label="Mushak-6.3 number" required>
          <Input
            id="claim-mushak"
            maxLength={50}
            value={mushakNo}
            onChange={(event) => setMushakNo(event.target.value)}
          />
        </Field>
        <Field id="claim-mushak-date" label="Mushak-6.3 date" required>
          <Input
            id="claim-mushak-date"
            type="date"
            max={today}
            value={mushakDate}
            onChange={(event) => setMushakDate(event.target.value)}
          />
        </Field>
      </div>
      <Field id="claim-reason" label="Reason" required>
        <Input
          id="claim-reason"
          maxLength={300}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={mutation.isPending}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          {mutation.isPending ? "Claiming…" : "Claim input VAT"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** VAT-15/16: every purchase's input VAT — claimed, at risk, blocked or taken back — and why. */
export function InputCreditTracker() {
  const { can, me } = useSession();
  const today = businessDateOf(new Date());
  const [target, setTarget] = useState<InputCreditRowDto | null>(null);
  const [open, setOpen] = useState(false);
  const screen = useListScreen<InputCreditRowDto>({
    screen: "vat.input-credit",
    path: "/vat/input-credit",
    queryKey: (query) => [...vatKeys.all, "input-credit", query],
    sort: "-businessDate",
    filters: { status: "", branchId: "", from: "", to: "" },
  });
  const { state, update } = screen;
  const totals = inputCreditTotals(screen.result.data?.meta);
  const mayClaim = can("vat.adjust");

  const columns: ColumnDef<InputCreditRowDto>[] = [
    {
      id: "receipt",
      header: "Purchase",
      cell: ({ row }) => (
        <span className="flex flex-col">
          <Link
            href={`/purchasing/receipts/${row.original.goodsReceipt.id}`}
            className="font-mono hover:underline"
          >
            {row.original.goodsReceipt.number ?? "—"}
          </Link>
          <span className="text-xs text-muted-foreground">
            {formatDate(row.original.goodsReceipt.businessDate)} · {row.original.branch.code}
          </span>
        </span>
      ),
      meta: {
        label: "Purchase",
        sortField: "businessDate",
        csv: (entry) => entry.goodsReceipt.number ?? "",
      },
    },
    {
      id: "supplier",
      header: "Supplier",
      cell: ({ row }) => (
        <span className="flex flex-col">
          <span>{row.original.supplier.name}</span>
          <span className="font-mono text-xs text-muted-foreground">
            {row.original.supplierBin ? `BIN ${row.original.supplierBin}` : "No BIN"}
            {row.original.mushakNo ? ` · Mushak ${row.original.mushakNo}` : ""}
          </span>
        </span>
      ),
      meta: { label: "Supplier", csv: (entry) => entry.supplier.name },
    },
    {
      id: "status",
      header: "Input VAT",
      cell: ({ row }) => (
        <span className="flex flex-col items-start gap-1">
          <StatusBadge status={row.original.status} />
          {row.original.problems.map((problem) => (
            <span key={problem} className="text-xs text-muted-foreground">
              {INPUT_CREDIT_PROBLEM_LABELS[problem]}
            </span>
          ))}
        </span>
      ),
      meta: {
        label: "Input VAT",
        csv: (entry) =>
          `${entry.status}${entry.problems.length ? ` (${entry.problems.join(", ")})` : ""}`,
      },
    },
    {
      id: "bank",
      header: "Bank payment",
      cell: ({ row }) => {
        const bank = row.original.bankPayment;
        if (!bank.required) return <span className="text-muted-foreground">Not needed</span>;
        const left = bank.dueDate ? daysUntil(bank.dueDate, today) : null;
        return (
          <span className="flex flex-col text-sm">
            <span>
              <Money value={paisa(bank.bankPaidPaisa)} /> of{" "}
              <Money value={paisa(bank.requiredPaisa)} />
            </span>
            {bank.dueDate ? (
              <span
                className={
                  left !== null && left < 0
                    ? "text-xs text-destructive-strong"
                    : "text-xs text-muted-foreground"
                }
              >
                by {formatDate(bank.dueDate)}
                {left !== null && left >= 0 ? ` · ${left} day${left === 1 ? "" : "s"} left` : ""}
              </span>
            ) : null}
          </span>
        );
      },
      meta: {
        label: "Bank payment",
        lowPriority: true,
        csv: (entry) =>
          entry.bankPayment.required
            ? `${entry.bankPayment.bankPaidPaisa}/${entry.bankPayment.requiredPaisa}`
            : "",
      },
    },
    {
      id: "vat",
      header: "VAT",
      cell: ({ row }) => (
        <span className="flex flex-col items-end">
          <Money value={paisa(row.original.vatPaisa)} />
          {row.original.claimedVatPaisa !== row.original.vatPaisa ? (
            <span className="text-xs text-muted-foreground">
              claimed <Money value={paisa(row.original.claimedVatPaisa)} />
            </span>
          ) : null}
        </span>
      ),
      meta: { label: "VAT", align: "right", csv: (entry) => entry.vatPaisa },
    },
    ...(mayClaim
      ? [
          {
            id: "action",
            header: () => <span className="sr-only">Actions</span>,
            cell: ({ row }: { row: { original: InputCreditRowDto } }) =>
              row.original.status === "claimable_late" ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setTarget(row.original);
                    setOpen(true);
                  }}
                >
                  <FileCheck2 aria-hidden />
                  Claim late
                  <span className="sr-only"> {row.original.goodsReceipt.number}</span>
                </Button>
              ) : null,
            meta: { label: "Actions", csv: () => "" },
          } satisfies ColumnDef<InputCreditRowDto>,
        ]
      : []),
  ];

  return (
    <>
      <PageHeader
        title="Input credit"
        description="Input VAT on each purchase: claimed, at risk until it is paid through a bank, blocked for a missing Mushak-6.3 or BIN, or taken back. A blocked claim can still be made, late, until its deadline."
      />
      <div className="flex flex-col gap-4">
        {totals ? (
          <dl
            className="grid grid-cols-2 gap-3 rounded-lg border bg-card p-4 text-sm lg:grid-cols-4"
            aria-label="Input VAT totals"
          >
            {[
              ["Claimed", totals.claimedVatPaisa],
              ["At risk (bank payment due)", totals.atRiskVatPaisa],
              ["Blocked", totals.blockedVatPaisa],
              ["Taken back", totals.takenBackVatPaisa],
            ].map(([label, value]) => (
              <div key={String(label)} className="flex flex-col gap-0.5">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="text-lg font-semibold">
                  <Money value={paisa(Number(value))} />
                </dd>
              </div>
            ))}
          </dl>
        ) : null}
        <DataTable
          {...screen.tableProps}
          columns={columns}
          getRowId={(entry) => entry.goodsReceipt.id}
          caption="Input credit"
          exportName="input-credit"
          toolbar={
            <FilterBar
              dateRange={{
                from: state.filters.from ?? "",
                to: state.filters.to ?? "",
                onChange: ({ from, to }) => update({ from, to }),
              }}
              filters={[
                {
                  key: "status",
                  label: "Status",
                  value: state.filters.status || "any",
                  options: [
                    { value: "any", label: "Any status" },
                    ...INPUT_CREDIT_STATUSES.map((status) => ({
                      value: status,
                      label: INPUT_CREDIT_STATUS_LABELS[status],
                    })),
                  ],
                  onChange: (value) => update({ status: value === "any" ? "" : value }),
                },
                {
                  key: "branchId",
                  label: "Branch",
                  value: state.filters.branchId || "any",
                  options: [
                    { value: "any", label: "Every branch" },
                    ...me.branches.map((branch) => ({
                      value: branch.id,
                      label: `${branch.code} · ${branch.name}`,
                    })),
                  ],
                  onChange: (value) => update({ branchId: value === "any" ? "" : value }),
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
                <span className="font-mono font-medium">{entry.goodsReceipt.number ?? "—"}</span>
                <Money value={paisa(entry.vatPaisa)} className="font-medium" />
              </div>
              <span className="text-sm">{entry.supplier.name}</span>
              <span className="flex flex-wrap items-center gap-2">
                <StatusBadge status={entry.status} />
                {entry.problems.map((problem) => (
                  <span key={problem} className="text-xs text-muted-foreground">
                    {INPUT_CREDIT_PROBLEM_LABELS[problem]}
                  </span>
                ))}
              </span>
              {mayClaim && entry.status === "claimable_late" ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="self-start"
                  onClick={() => {
                    setTarget(entry);
                    setOpen(true);
                  }}
                >
                  <FileCheck2 aria-hidden />
                  Claim late
                </Button>
              ) : null}
            </div>
          )}
          empty={
            <EmptyState
              icon={ShieldCheck}
              title={screen.filtered ? "Nothing matches" : "No purchases with VAT yet"}
              description={
                screen.filtered
                  ? "Try other filters or clear them."
                  : "Posted goods receipts with VAT appear here with their input credit."
              }
            />
          }
        />
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="md:max-w-xl">
          {target ? (
            <LateClaimForm
              key={target.goodsReceipt.id}
              row={target}
              onDone={() => setOpen(false)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

const adjustmentColumns: ColumnDef<VatAdjustmentDto>[] = [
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
    id: "kind",
    header: "Kind",
    cell: ({ row }) => (
      <span className="flex flex-col items-start gap-1">
        <Badge tone={row.original.kind === "increasing" ? "warning" : "success"}>
          {row.original.kind === "increasing" ? "Increasing (pay more)" : "Decreasing (pay less)"}
        </Badge>
        <span className="text-xs text-muted-foreground">
          {VAT_ADJUSTMENT_REASON_LABELS[row.original.reason]}
        </span>
      </span>
    ),
    meta: { label: "Kind", csv: (entry) => `${entry.kind} ${entry.reason}` },
  },
  {
    id: "receipt",
    header: "Purchase",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <Link
          href={`/purchasing/receipts/${row.original.goodsReceipt.id}`}
          className="font-mono hover:underline"
        >
          {row.original.goodsReceipt.number ?? "—"}
        </Link>
        <span className="text-xs text-muted-foreground">{row.original.supplier.name}</span>
      </span>
    ),
    meta: { label: "Purchase", csv: (entry) => entry.goodsReceipt.number ?? "" },
  },
  {
    id: "by",
    header: "By",
    cell: ({ row }) => row.original.createdBy?.name ?? "Daily check",
    meta: { label: "By", lowPriority: true, csv: (entry) => entry.createdBy?.name ?? "system" },
  },
  {
    id: "vat",
    header: "VAT",
    cell: ({ row }) => <Money value={paisa(row.original.vatPaisa)} />,
    meta: { label: "VAT", align: "right", csv: (entry) => entry.vatPaisa },
  },
  {
    id: "journal",
    header: "Journal",
    cell: ({ row }) => (
      <Link
        href={`/accounting/journals/${row.original.journalEntryId}`}
        className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
      >
        <BookOpen className="size-4" aria-hidden />
        Entry
      </Link>
    ),
    meta: { label: "Journal", csv: (entry) => entry.journalEntryId },
  },
];

/** VAT-16: increasing adjustments (input credit taken back) and decreasing ones (late claims). */
export function VatAdjustments() {
  const { me } = useSession();
  const screen = useListScreen<VatAdjustmentDto>({
    screen: "vat.adjustments",
    path: "/vat/adjustments",
    queryKey: (query) => [...vatKeys.all, "adjustments", query],
    sort: "-businessDate",
    filters: { kind: "", branchId: "", from: "", to: "" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="VAT adjustments"
        description="Increasing adjustments take input VAT back when a purchase above the limit was not paid through a bank in time; decreasing ones claim input VAT late. Both go into the month's 9.1 return."
      />
      <DataTable
        {...screen.tableProps}
        columns={adjustmentColumns}
        getRowId={(entry) => entry.id}
        caption="VAT adjustments"
        exportName="vat-adjustments"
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
                value: state.filters.kind || "any",
                options: [
                  { value: "any", label: "Both" },
                  { value: "increasing", label: "Increasing" },
                  { value: "decreasing", label: "Decreasing" },
                ],
                onChange: (value) => update({ kind: value === "any" ? "" : value }),
              },
              {
                key: "branchId",
                label: "Branch",
                value: state.filters.branchId || "any",
                options: [
                  { value: "any", label: "Every branch" },
                  ...me.branches.map((branch) => ({
                    value: branch.id,
                    label: `${branch.code} · ${branch.name}`,
                  })),
                ],
                onChange: (value) => update({ branchId: value === "any" ? "" : value }),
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
              <Money value={paisa(entry.vatPaisa)} className="font-medium" />
            </div>
            <span className="text-sm">
              {entry.kind === "increasing" ? "Increasing" : "Decreasing"} ·{" "}
              {VAT_ADJUSTMENT_REASON_LABELS[entry.reason]}
            </span>
            <span className="text-sm text-muted-foreground">
              {formatDate(entry.businessDate)} · {entry.supplier.name}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Scale}
            title={screen.filtered ? "Nothing matches" : "No VAT adjustments"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Adjustments appear when input VAT is taken back or claimed late."
            }
          />
        }
      />
    </>
  );
}
