"use client";

import {
  businessDateOf,
  paisa,
  uuidv7,
  type AccrualRunDto,
  type DebitNoteDto,
  type Paisa,
  type RebateAccrualDto,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { CalendarCheck, HandCoins, Receipt } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { procurementKeys, useActiveSuppliers, useProcurementMutation } from "./api";
import { debitNoteRoute } from "./debit-note-route";
import { accrualPeriods, periodText, TERM_TYPE_LABELS } from "./trade-model";

function settled(accrual: RebateAccrualDto) {
  return accrual.outstandingPaisa === 0;
}

function AccrualStatus({ accrual }: { accrual: RebateAccrualDto }) {
  if (settled(accrual)) return <StatusBadge status="completed" label="Settled" />;
  if (accrual.settledPaisa > 0) return <StatusBadge status="approved" label="Part settled" />;
  return <StatusBadge status="pending" label="Open" />;
}

/** SRM-04: rebates and fees earned from suppliers, accrued per period and settled by debit note. */
export function RebatesScreen() {
  const { can } = useSession();
  const router = useRouter();
  const suppliers = useActiveSuppliers();
  const [running, setRunning] = useState(false);
  const [open, setOpen] = useState<RebateAccrualDto | null>(null);
  const screen = useListScreen<RebateAccrualDto>({
    screen: "purchasing.rebates",
    path: "/rebates",
    queryKey: (query) => procurementKeys.trade("rebates", query),
    sort: "-periodTo",
    filters: { supplierId: "", open: "" },
  });
  const { state, update } = screen;
  const columns: ColumnDef<RebateAccrualDto>[] = [
    {
      id: "supplier",
      header: "Supplier",
      cell: ({ row }) => (
        <Link
          href={`/suppliers/${row.original.supplier.id}`}
          className="font-medium hover:underline"
          onClick={(event) => event.stopPropagation()}
        >
          {row.original.supplier.name}
        </Link>
      ),
      meta: { label: "Supplier", csv: (entry) => entry.supplier.name },
    },
    {
      id: "term",
      header: "Term",
      cell: ({ row }) => (
        <span className="flex flex-col">
          <span>{row.original.term.name}</span>
          <span className="text-xs text-muted-foreground">
            {TERM_TYPE_LABELS[row.original.term.type]}
          </span>
        </span>
      ),
      meta: { label: "Term", csv: (entry) => entry.term.name },
    },
    {
      id: "period",
      header: "Period",
      cell: ({ row }) => periodText(row.original.periodFrom, row.original.periodTo),
      meta: {
        label: "Period",
        sortField: "periodTo",
        csv: (entry) => `${entry.periodFrom} to ${entry.periodTo}`,
      },
    },
    {
      id: "basis",
      header: "Purchases",
      cell: ({ row }) =>
        row.original.term.type === "volume_rebate" ? (
          <Money value={paisa(row.original.basisPaisa)} />
        ) : (
          "—"
        ),
      meta: {
        label: "Purchases",
        align: "right",
        lowPriority: true,
        csv: (entry) => entry.basisPaisa / 100,
      },
    },
    {
      id: "amount",
      header: "Earned",
      cell: ({ row }) => <Money value={paisa(row.original.amountPaisa)} />,
      meta: { label: "Earned", align: "right", csv: (entry) => entry.amountPaisa / 100 },
    },
    {
      id: "outstanding",
      header: "Still due",
      cell: ({ row }) => (
        <Money value={paisa(row.original.outstandingPaisa)} className="font-medium" />
      ),
      meta: { label: "Still due", align: "right", csv: (entry) => entry.outstandingPaisa / 100 },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => <AccrualStatus accrual={row.original} />,
      meta: {
        label: "Status",
        csv: (entry) =>
          settled(entry) ? "Settled" : entry.settledPaisa > 0 ? "Part settled" : "Open",
      },
    },
  ];
  return (
    <>
      <PageHeader
        title="Rebates and fees"
        description="What suppliers owe under their trade terms, accrued for each month, quarter or year and settled with a debit note."
        primaryAction={
          can("rebate.settle") ? (
            <Button onClick={() => setRunning(true)}>
              <CalendarCheck aria-hidden />
              Accrue a period
            </Button>
          ) : undefined
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(entry) => entry.id}
        onOpen={setOpen}
        caption="Rebate and fee accruals"
        exportName="rebates"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "open",
                label: "Settlement",
                value: state.filters.open || "any",
                options: [
                  { value: "any", label: "Open and settled" },
                  { value: "true", label: "Still due" },
                ],
                onChange: (value) => update({ open: value === "any" ? "" : value }),
              },
              {
                key: "supplierId",
                label: "Supplier",
                value: state.filters.supplierId || "any",
                options: [
                  { value: "any", label: "Any supplier" },
                  ...(suppliers.data ?? []).map((supplier) => ({
                    value: supplier.id,
                    label: supplier.name,
                  })),
                ],
                onChange: (value) => update({ supplierId: value === "any" ? "" : value }),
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
              <span className="font-medium">{entry.supplier.name}</span>
              <AccrualStatus accrual={entry} />
            </div>
            <span className="text-sm">
              {entry.term.name} · {periodText(entry.periodFrom, entry.periodTo)}
            </span>
            <span className="text-sm">
              Earned <Money value={paisa(entry.amountPaisa)} /> · still due{" "}
              <Money value={paisa(entry.outstandingPaisa)} className="font-medium" />
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={HandCoins}
            title={screen.filtered ? "No accruals match" : "Nothing accrued yet"}
            description="Accruals run by themselves on the 1st of each month; add trade terms on a supplier's page first."
          />
        }
      />
      <Dialog open={running} onOpenChange={setRunning}>
        <DialogContent className="sm:max-w-lg">
          {running ? <AccrueForm onDone={() => setRunning(false)} /> : null}
        </DialogContent>
      </Dialog>
      <Dialog open={open !== null} onOpenChange={(next) => (next ? null : setOpen(null))}>
        <DialogContent className="sm:max-w-lg">
          {open ? (
            <AccrualDetail
              key={open.id}
              accrual={open}
              onDone={() => setOpen(null)}
              onDebitNote={(note) => {
                setOpen(null);
                router.push(debitNoteRoute(note.id));
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function AccrueForm({ onDone }: { onDone: () => void }) {
  const suppliers = useActiveSuppliers();
  const periods = useMemo(() => accrualPeriods(businessDateOf(new Date())), []);
  const [period, setPeriod] = useState(periods[0]?.value ?? "");
  const [supplierId, setSupplierId] = useState("");
  const [result, setResult] = useState<AccrualRunDto | null>(null);
  const mutation = useProcurementMutation<AccrualRunDto>();
  const chosen = periods.find((entry) => entry.value === period);
  if (result)
    return (
      <div className="flex flex-col gap-4">
        <DialogHeader>
          <DialogTitle>
            {result.accrued.length === 0
              ? "Nothing new to accrue"
              : `${result.accrued.length} accrual${result.accrued.length === 1 ? "" : "s"} made`}
          </DialogTitle>
          <DialogDescription>
            {chosen?.label}
            {result.skipped > 0
              ? ` · ${result.skipped} term${result.skipped === 1 ? " was" : "s were"} already accrued or earned nothing`
              : ""}
          </DialogDescription>
        </DialogHeader>
        {result.accrued.length > 0 ? (
          <ul className="flex flex-col divide-y rounded-md border text-sm" aria-label="Accrued">
            {result.accrued.map((accrual) => (
              <li key={accrual.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 p-3">
                <span className="min-w-0 flex-1 basis-48">
                  {accrual.supplier.name}
                  <span className="block text-xs text-muted-foreground">{accrual.term.name}</span>
                </span>
                <Money value={paisa(accrual.amountPaisa)} className="font-medium" />
              </li>
            ))}
          </ul>
        ) : null}
        <DialogFooter>
          <Button onClick={onDone}>Done</Button>
        </DialogFooter>
      </div>
    );
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!chosen) return;
        mutation.mutate(
          {
            method: "post",
            path: "/rebates/accrue",
            body: {
              periodFrom: chosen.from,
              periodTo: chosen.to,
              ...(supplierId ? { supplierId } : {}),
            },
          },
          { onSuccess: setResult },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Accrue a period</DialogTitle>
        <DialogDescription>
          Works out volume rebates on the period&apos;s purchases and books the fees due, once per
          term and period. This runs by itself on the 1st; run it here for a period it missed or a
          term added late.
        </DialogDescription>
      </DialogHeader>
      <Field id="accrue-period" label="Period" required>
        <SelectControl
          id="accrue-period"
          value={period}
          onChange={setPeriod}
          placeholder="Choose a period"
          options={periods.map((entry) => ({ value: entry.value, label: entry.label }))}
        />
      </Field>
      <Field
        id="accrue-supplier"
        label="Supplier"
        hint="Leave as all suppliers unless only one needs it"
      >
        <SelectControl
          id="accrue-supplier"
          value={supplierId}
          onChange={setSupplierId}
          placeholder="All suppliers"
          noneLabel="All suppliers"
          options={(suppliers.data ?? []).map((supplier) => ({
            value: supplier.id,
            label: supplier.name,
          }))}
        />
      </Field>
      <FormError message={mutation.isError ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          Accrue
        </Button>
      </DialogFooter>
    </form>
  );
}

function AccrualDetail({
  accrual,
  onDone,
  onDebitNote,
}: {
  accrual: RebateAccrualDto;
  onDone: () => void;
  onDebitNote: (note: DebitNoteDto) => void;
}) {
  const { can } = useSession();
  const mutation = useProcurementMutation<{ accrual: RebateAccrualDto; debitNote: DebitNoteDto }>();
  const [id] = useState(uuidv7);
  const [amount, setAmount] = useState<Paisa | null>(paisa(accrual.outstandingPaisa));
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const canSettle = can("rebate.settle") && accrual.outstandingPaisa > 0;
  const purchases: [string, ReactNode][] =
    accrual.term.type === "volume_rebate"
      ? [["Net purchases", <Money key="b" value={paisa(accrual.basisPaisa)} />]]
      : [];
  const facts: [string, ReactNode][] = [
    ["Term", `${accrual.term.name} (${TERM_TYPE_LABELS[accrual.term.type]})`],
    ["Period", periodText(accrual.periodFrom, accrual.periodTo)],
    ...purchases,
    ["Earned", <Money key="a" value={paisa(accrual.amountPaisa)} />],
    ["Settled", <Money key="s" value={paisa(accrual.settledPaisa)} />],
    [
      "Still due",
      <Money key="o" value={paisa(accrual.outstandingPaisa)} className="font-medium" />,
    ],
  ];
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (amount === null || amount <= 0) return setProblem("Enter the amount to settle");
        if (amount > accrual.outstandingPaisa) return setProblem("More than is still due");
        setProblem(null);
        mutation.mutate(
          {
            method: "post",
            path: `/rebates/${accrual.id}/settle`,
            body: { id, amountPaisa: amount, note: note.trim() || null },
          },
          {
            onSuccess: (settledWith) => {
              toast.success(`Debit note ${settledWith.debitNote.number} raised`);
              onDebitNote(settledWith.debitNote);
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>{accrual.supplier.name}</DialogTitle>
        <DialogDescription>
          {canSettle
            ? "Settle with a debit note: it is taken off what we owe the supplier."
            : settled(accrual)
              ? "Fully settled."
              : "Waiting to be settled."}
        </DialogDescription>
      </DialogHeader>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        {facts.map(([label, value]) => (
          <div key={label} className="flex flex-col">
            <dt className="text-muted-foreground">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {canSettle ? (
        <>
          <Field id="settle-amount" label="Amount to settle" required>
            <MoneyInput id="settle-amount" value={amount} onChange={setAmount} />
          </Field>
          <Field id="settle-note" label="Note" hint="Optional; printed on the debit note">
            <Textarea
              id="settle-note"
              value={note}
              maxLength={300}
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>
        </>
      ) : null}
      <FormError message={problem ?? (mutation.isError ? errorMessage(mutation.error) : null)} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          {canSettle ? "Cancel" : "Close"}
        </Button>
        {canSettle ? (
          <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
            <Receipt aria-hidden />
            Raise debit note
          </Button>
        ) : null}
      </DialogFooter>
    </form>
  );
}
