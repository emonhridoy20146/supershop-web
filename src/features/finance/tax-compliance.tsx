"use client";

import {
  formatPercentBp,
  paisa,
  uuidv7,
  WITHHOLDING_TYPES,
  type AdvanceTaxEntryDto,
  type AdvanceTaxSummaryDto,
  type Paisa,
  type SupplierListItemDto,
  type WithholdingReturnDto,
  type WithholdingType,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Download, FileCheck2, Landmark, MinusCircle, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { EntityPicker, CREATE_SUPPLIER } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useSession } from "@/features/auth/session";
import { searchSuppliers } from "@/features/procurement/api";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api, ApiError } from "@/lib/api";
import { saveBlob } from "@/lib/download";
import { formatDate } from "@/lib/format";
import { detailedError, financeKeys, useFinanceMutation } from "./common";
import { financeToday, fiscalQuarterOf, fiscalYearLabel, previousQuarter } from "./leases-model";
import { WITHHOLDING_SHORT, WITHHOLDING_TYPE_LABELS } from "./withholding-model";

const QUARTER_LABELS = {
  1: "Q1 · July–September",
  2: "Q2 · October–December",
  3: "Q3 · January–March",
  4: "Q4 · April–June",
} as const;

/** FIN-18: the quarterly VDS or TDS return — every amount withheld, its certificate and deposit. */
export function WithholdingReturnScreen() {
  const [today] = useState(financeToday);
  const due = previousQuarter(fiscalQuarterOf(today));
  const [type, setType] = useState<WithholdingType>("vds");
  const [year, setYear] = useState(due.fiscalYearStart);
  const [quarter, setQuarter] = useState<1 | 2 | 3 | 4>(due.quarter);
  const [downloading, setDownloading] = useState(false);
  const query = { type, fiscalYearStart: year, quarter };
  const data = useQuery({
    queryKey: financeKeys.list("withholding-return", query),
    queryFn: () =>
      api.get<WithholdingReturnDto>("/withholdings/quarterly-return", {
        query: { ...query, format: "json" },
      }),
  });
  const download = () => {
    setDownloading(true);
    api
      .download(
        "/withholdings/quarterly-return",
        `${WITHHOLDING_SHORT[type]}-return-${fiscalYearLabel(year)}-Q${quarter}.xlsx`,
        { query: { ...query, format: "xlsx" } },
      )
      .then(({ blob, fileName }) => saveBlob(fileName, blob))
      .catch((failure: unknown) => toast.error(detailedError(failure)))
      .finally(() => setDownloading(false));
  };
  const thisYear = fiscalQuarterOf(today).fiscalYearStart;
  return (
    <>
      <PageHeader
        title="Quarterly return"
        description="Every VDS or TDS amount withheld in the quarter with the supplier's BIN and TIN, its certificate and the challan it was deposited with; late deposits are marked."
        primaryAction={
          <Button
            variant="outline"
            onClick={download}
            disabled={downloading}
            aria-busy={downloading}
          >
            <Download aria-hidden />
            {downloading ? "Preparing…" : "Download (Excel)"}
          </Button>
        }
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Field id="return-type" label="Return">
          <SelectControl
            id="return-type"
            value={type}
            onChange={(value) => setType(value as WithholdingType)}
            placeholder="Return"
            options={WITHHOLDING_TYPES.map((value) => ({
              value,
              label: WITHHOLDING_TYPE_LABELS[value],
            }))}
          />
        </Field>
        <Field id="return-year" label="Tax year">
          <SelectControl
            id="return-year"
            value={String(year)}
            onChange={(value) => setYear(Number(value))}
            placeholder="Tax year"
            options={[0, 1, 2, 3].map((back) => ({
              value: String(thisYear - back),
              label: fiscalYearLabel(thisYear - back),
            }))}
          />
        </Field>
        <Field id="return-quarter" label="Quarter">
          <SelectControl
            id="return-quarter"
            value={String(quarter)}
            onChange={(value) => setQuarter(Number(value) as 1 | 2 | 3 | 4)}
            placeholder="Quarter"
            options={([1, 2, 3, 4] as const).map((value) => ({
              value: String(value),
              label: QUARTER_LABELS[value],
            }))}
          />
        </Field>
      </div>
      {data.isPending ? (
        <PageSkeleton rows={4} />
      ) : data.isError ? (
        <ErrorState error={data.error} onRetry={() => void data.refetch()} />
      ) : (
        <div className="flex flex-col gap-4">
          <section aria-label="Totals" className="grid gap-3 sm:grid-cols-4">
            {[
              ["Withheld", data.data.totals.amountPaisa],
              ["Deposited", data.data.totals.depositedPaisa],
              ["Not deposited", data.data.totals.undepositedPaisa],
            ].map(([label, amount]) => (
              <div key={label} className="rounded-lg border bg-card p-3">
                <p className="text-sm text-muted-foreground">{label}</p>
                <Money value={paisa(Number(amount))} className="text-lg font-semibold" />
              </div>
            ))}
            <div className="rounded-lg border bg-card p-3">
              <p className="text-sm text-muted-foreground">Deposited late</p>
              <p className="text-lg font-semibold tabular-nums">{data.data.totals.lateCount}</p>
            </div>
          </section>
          <p className="text-sm text-muted-foreground">
            {formatDate(data.data.from)} – {formatDate(data.data.to)}
          </p>
          {data.data.rows.length === 0 ? (
            <EmptyState
              icon={FileCheck2}
              title={`No ${WITHHOLDING_SHORT[type]} in this quarter`}
              description="Nothing was withheld from supplier payments in these months."
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <caption className="sr-only">
                  {WITHHOLDING_SHORT[type]} return {fiscalYearLabel(year)} Q{quarter}
                </caption>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Date</TableHead>
                    <TableHead>Supplier</TableHead>
                    <TableHead>Certificate</TableHead>
                    <TableHead className="text-right">Base</TableHead>
                    <TableHead className="text-right">Rate</TableHead>
                    <TableHead className="text-right">Withheld</TableHead>
                    <TableHead>Deposit</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.data.rows.map((row, index) => (
                    <TableRow key={`${row.certificateNo ?? "none"}-${index}`}>
                      <TableCell className="whitespace-nowrap tabular-nums">
                        {formatDate(row.businessDate)}
                      </TableCell>
                      <TableCell>
                        <span className="flex min-w-36 flex-col">
                          <span className="font-medium">{row.supplier.name}</span>
                          <span className="font-mono text-xs text-muted-foreground">
                            {[
                              row.supplier.bin ? `BIN ${row.supplier.bin}` : "No BIN",
                              row.supplier.tin ? `TIN ${row.supplier.tin}` : "No TIN",
                            ].join(" · ")}
                          </span>
                        </span>
                      </TableCell>
                      <TableCell className="whitespace-nowrap font-mono text-xs">
                        {row.certificateNo ?? "—"}
                      </TableCell>
                      <TableCell className="text-right">
                        <Money value={paisa(row.basePaisa)} />
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatPercentBp(row.rateBp)}%
                      </TableCell>
                      <TableCell className="text-right">
                        <Money value={paisa(row.amountPaisa)} />
                      </TableCell>
                      <TableCell>
                        <span className="flex min-w-36 flex-col items-start gap-1 text-xs">
                          {row.depositedOn ? (
                            <span>
                              {formatDate(row.depositedOn)}
                              {row.challanNo ? ` · challan ${row.challanNo}` : ""}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">Not deposited</span>
                          )}
                          <span className="text-muted-foreground">
                            due {formatDate(row.depositDueOn)}
                          </span>
                          {row.late ? <Badge tone="destructive">Late</Badge> : null}
                        </span>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      )}
    </>
  );
}

const KIND_LABELS = { collected: "Collected by supplier", adjusted: "Adjusted" } as const;

const columns: ColumnDef<AdvanceTaxEntryDto>[] = [
  {
    id: "businessDate",
    header: "Date",
    cell: ({ row }) => (
      <span className="whitespace-nowrap tabular-nums">
        {formatDate(row.original.businessDate)}
      </span>
    ),
    meta: { label: "Date", sortField: "businessDate", csv: (entry) => entry.businessDate },
  },
  {
    id: "kind",
    header: "Entry",
    cell: ({ row }) =>
      row.original.kind === "collected" ? (
        <Badge tone="info">{KIND_LABELS.collected}</Badge>
      ) : (
        <Badge tone="success">{KIND_LABELS.adjusted}</Badge>
      ),
    meta: { label: "Entry", csv: (entry) => entry.kind },
  },
  {
    id: "supplier",
    header: "Supplier",
    cell: ({ row }) => row.original.supplier?.name ?? "—",
    meta: { label: "Supplier", csv: (entry) => entry.supplier?.name ?? "" },
  },
  {
    id: "reference",
    header: "Reference",
    cell: ({ row }) => (
      <span className="flex min-w-32 flex-col">
        <span className="font-mono text-sm">{row.original.reference}</span>
        {row.original.note ? (
          <span className="text-xs text-muted-foreground">{row.original.note}</span>
        ) : null}
      </span>
    ),
    meta: { label: "Reference", lowPriority: true, csv: (entry) => entry.reference },
  },
  {
    id: "branch",
    header: "Branch",
    cell: ({ row }) => row.original.branch?.code ?? "Business-wide",
    meta: { label: "Branch", lowPriority: true, csv: (entry) => entry.branch?.code ?? "" },
  },
  {
    id: "amount",
    header: "Amount",
    cell: ({ row }) => (
      <Money
        value={paisa(
          row.original.kind === "adjusted" ? -row.original.amountPaisa : row.original.amountPaisa,
        )}
      />
    ),
    meta: {
      label: "Amount",
      align: "right",
      csv: (entry) => (entry.kind === "adjusted" ? -entry.amountPaisa : entry.amountPaisa) / 100,
    },
  },
];

/** FIN-20: advance tax suppliers collected from the business, kept until adjusted against tax. */
export function AdvanceTaxScreen() {
  const { can } = useSession();
  const [dialog, setDialog] = useState<"record" | "adjust" | null>(null);
  const summary = useQuery({
    queryKey: financeKeys.list("advance-tax-summary", {}),
    queryFn: () => api.get<AdvanceTaxSummaryDto>("/advance-tax/summary"),
    retry: (count, error) => !(error instanceof ApiError && error.status === 403) && count < 2,
  });
  const everyBranch = summary.isSuccess;
  const screen = useListScreen<AdvanceTaxEntryDto>({
    screen: "accounting.advance-tax",
    path: "/advance-tax",
    queryKey: (query) => financeKeys.list("advance-tax", query),
    sort: "-businessDate",
    filters: { kind: "", from: "", to: "" },
  });
  const { state, update } = screen;
  const record = can("withholding.manage") ? (
    <Button onClick={() => setDialog("record")}>
      <Plus aria-hidden />
      Record advance tax
    </Button>
  ) : undefined;
  return (
    <>
      <PageHeader
        title="Advance tax"
        description="Advance income tax a supplier charged on its bill (imports, commercial supply) is an asset until it is adjusted against the business's tax in a return or assessment."
        primaryAction={record}
        actions={
          can("withholding.manage") && everyBranch
            ? [
                {
                  label: "Adjust against tax",
                  icon: MinusCircle,
                  onSelect: () => setDialog("adjust"),
                },
              ]
            : []
        }
      />
      {summary.isSuccess ? (
        <section aria-label="Advance tax balance" className="mb-4 grid gap-3 sm:grid-cols-3">
          {(
            [
              ["Collected by suppliers", summary.data.collectedPaisa],
              ["Adjusted against tax", summary.data.adjustedPaisa],
              ["Still to adjust", summary.data.balancePaisa],
            ] as const
          ).map(([label, amount]) => (
            <div key={label} className="rounded-lg border bg-card p-3">
              <p className="text-sm text-muted-foreground">{label}</p>
              <Money value={paisa(amount)} className="text-lg font-semibold" />
            </div>
          ))}
        </section>
      ) : summary.isError &&
        !(summary.error instanceof ApiError && summary.error.status === 403) ? (
        <div className="mb-4">
          <ErrorState error={summary.error} onRetry={() => void summary.refetch()} />
        </div>
      ) : null}
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(entry) => entry.id}
        caption="Advance tax"
        exportName="advance-tax"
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
                label: "Entry",
                value: state.filters.kind ?? "",
                options: [
                  { value: "", label: "Collected and adjusted" },
                  { value: "collected", label: KIND_LABELS.collected },
                  { value: "adjusted", label: KIND_LABELS.adjusted },
                ],
                onChange: (kind) => update({ kind }),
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
              <span className="font-medium">{entry.supplier?.name ?? KIND_LABELS[entry.kind]}</span>
              <Money
                value={paisa(entry.kind === "adjusted" ? -entry.amountPaisa : entry.amountPaisa)}
              />
            </div>
            <span className="text-sm text-muted-foreground">
              {formatDate(entry.businessDate)} · {KIND_LABELS[entry.kind]} · {entry.reference}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Landmark}
            title={screen.filtered ? "No entries match" : "No advance tax recorded"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Record the advance tax a supplier shows on its bill, so it can be claimed back against tax."
            }
            action={
              screen.filtered ? (
                <Button variant="outline" onClick={screen.clearFilters}>
                  Clear filters
                </Button>
              ) : (
                record
              )
            }
          />
        }
      />
      <Dialog open={dialog !== null} onOpenChange={(open) => (open ? undefined : setDialog(null))}>
        <DialogContent>
          {dialog === "record" ? (
            <RecordForm onDone={() => setDialog(null)} />
          ) : dialog === "adjust" ? (
            <AdjustForm
              balancePaisa={summary.data?.balancePaisa ?? 0}
              onDone={() => setDialog(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function RecordForm({ onDone }: { onDone: () => void }) {
  const { me, activeBranch } = useSession();
  const mutation = useFinanceMutation<AdvanceTaxEntryDto>();
  const [id] = useState(uuidv7);
  const [today] = useState(financeToday);
  const [supplier, setSupplier] = useState<SupplierListItemDto | null>(null);
  const [branchId, setBranchId] = useState(activeBranch?.id ?? "");
  const [amount, setAmount] = useState<Paisa | null>(null);
  const [date, setDate] = useState(today);
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!supplier) return setProblem("Choose the supplier who charged it");
        if (!branchId) return setProblem("Choose the branch the bill belongs to");
        if (amount === null || amount <= 0) return setProblem("Enter the amount");
        if (reference.trim() === "")
          return setProblem("Enter the supplier's invoice or challan no.");
        setProblem(null);
        mutation.mutate(
          {
            method: "post",
            path: "/advance-tax",
            body: {
              id,
              supplierId: supplier.id,
              branchId,
              amountPaisa: amount,
              businessDate: date,
              goodsReceiptId: null,
              reference: reference.trim(),
              note: note.trim() || null,
            },
          },
          {
            onSuccess: () => {
              toast.success("Advance tax recorded");
              onDone();
            },
            onError: (failure) => setProblem(detailedError(failure)),
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Record advance tax</DialogTitle>
        <DialogDescription>
          What the supplier charged as advance tax on its bill; it is added to what the supplier is
          owed and held as an asset.
        </DialogDescription>
      </DialogHeader>
      <Field id="advance-supplier" label="Supplier" required>
        <EntityPicker<SupplierListItemDto>
          create={CREATE_SUPPLIER}
          id="advance-supplier"
          value={supplier}
          onChange={setSupplier}
          search={searchSuppliers}
          getKey={(entry) => entry.id}
          renderOption={(entry) => (
            <span className="flex min-w-0 flex-col">
              <span className="truncate">{entry.name}</span>
              <span className="font-mono text-xs text-muted-foreground">{entry.code}</span>
            </span>
          )}
          renderValue={(entry) => `${entry.code} · ${entry.name}`}
          placeholder="Search supplier"
          queryKey={["advance-tax", "supplier-search"]}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="advance-branch" label="Branch" required>
          <SelectControl
            id="advance-branch"
            value={branchId}
            onChange={setBranchId}
            placeholder="Branch"
            options={(me?.branches ?? []).map((branch) => ({
              value: branch.id,
              label: `${branch.code} · ${branch.name}`,
            }))}
          />
        </Field>
        <Field id="advance-date" label="Date" required>
          <Input
            id="advance-date"
            type="date"
            max={today}
            value={date}
            onChange={(event) => setDate(event.target.value || today)}
          />
        </Field>
        <Field id="advance-amount" label="Amount" required>
          <MoneyInput id="advance-amount" value={amount} onChange={setAmount} />
        </Field>
        <Field id="advance-reference" label="Invoice or challan no." required>
          <Input
            id="advance-reference"
            value={reference}
            maxLength={60}
            onChange={(event) => setReference(event.target.value)}
          />
        </Field>
      </div>
      <Field id="advance-note" label="Note" hint="Optional">
        <Input
          id="advance-note"
          value={note}
          maxLength={300}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      <FormError message={problem} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          {mutation.isPending ? "Recording…" : "Record"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function AdjustForm({ balancePaisa, onDone }: { balancePaisa: number; onDone: () => void }) {
  const mutation = useFinanceMutation<AdvanceTaxEntryDto>();
  const [id] = useState(uuidv7);
  const [today] = useState(financeToday);
  const [amount, setAmount] = useState<Paisa | null>(null);
  const [date, setDate] = useState(today);
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (amount === null || amount <= 0) return setProblem("Enter the amount adjusted");
        if (amount > balancePaisa)
          return setProblem("That is more than the advance tax still to adjust");
        if (reference.trim() === "") return setProblem("Enter the return or assessment reference");
        setProblem(null);
        mutation.mutate(
          {
            method: "post",
            path: "/advance-tax/adjustments",
            body: {
              id,
              amountPaisa: amount,
              businessDate: date,
              reference: reference.trim(),
              note: note.trim() || null,
            },
          },
          {
            onSuccess: () => {
              toast.success("Adjustment recorded");
              onDone();
            },
            onError: (failure) =>
              setProblem(
                failure instanceof ApiError && failure.rule === "ADVANCE_TAX_EXCEEDED"
                  ? "That is more than the advance tax still to adjust"
                  : detailedError(failure),
              ),
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Adjust against tax</DialogTitle>
        <DialogDescription>
          Advance tax claimed in the business&apos;s income tax return or assessment; it reduces the
          tax payable. <Money value={paisa(balancePaisa)} /> is still to adjust.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="adjust-amount" label="Amount" required>
          <MoneyInput id="adjust-amount" value={amount} onChange={setAmount} />
        </Field>
        <Field id="adjust-date" label="Date" required>
          <Input
            id="adjust-date"
            type="date"
            max={today}
            value={date}
            onChange={(event) => setDate(event.target.value || today)}
          />
        </Field>
      </div>
      <Field
        id="adjust-reference"
        label="Return or assessment"
        required
        hint="e.g. IT-11GA 2025-26"
      >
        <Input
          id="adjust-reference"
          value={reference}
          maxLength={60}
          onChange={(event) => setReference(event.target.value)}
        />
      </Field>
      <Field id="adjust-note" label="Note" hint="Optional">
        <Input
          id="adjust-note"
          value={note}
          maxLength={300}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      <FormError message={problem} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          {mutation.isPending ? "Recording…" : "Adjust"}
        </Button>
      </DialogFooter>
    </form>
  );
}
