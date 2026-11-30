"use client";

import {
  addPaisa,
  businessDateOf,
  CREDIT_AGEING_BUCKET_LABELS,
  CREDIT_AGEING_BUCKETS,
  formatBDT,
  formatTakaPlain,
  paisa,
  uuidv7,
  type CreditAccountDto,
  type CreditAgeingBucket,
  type CreditAgeingDto,
  type CreditAgeingRowDto,
  type CreditItemDto,
  type CreditOverdueItemDto,
  type Paisa,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { AlarmClock, FileDown } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { parseAsString, useQueryStates } from "nuqs";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { ReportLayout, type ReportColumn } from "@/components/report/report-layout";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { saveBlob } from "@/lib/download";
import { formatDate } from "@/lib/format";

const money = (value: number) => <Money value={paisa(value)} />;
const plain = (value: number) => formatTakaPlain(paisa(value));

/** Share of the money owed that is in the two oldest buckets (over 30 days), in whole percent. */
export function oldDebtShare(
  totals: Pick<CreditAgeingDto["totals"], "d31to60" | "over60" | "outstandingPaisa">,
): number {
  if (totals.outstandingPaisa <= 0) return 0;
  const old = addPaisa(paisa(totals.d31to60), paisa(totals.over60));
  return Math.round((old * 100) / totals.outstandingPaisa);
}

/** CRD-07: what each customer owes, by how old the bills are. */
export function CreditAgeing() {
  const { me } = useSession();
  const today = businessDateOf(new Date());
  const [filters, setFilters] = useQueryStates(
    {
      asOf: parseAsString.withDefault(today),
      branch: parseAsString.withDefault(""),
    },
    { history: "replace" },
  );
  const report = useQuery({
    queryKey: ["credit", "ageing", filters.asOf, filters.branch],
    queryFn: () =>
      api.get<CreditAgeingDto>("/credit-reports/ageing", {
        query: {
          asOf: filters.asOf,
          ...(filters.branch ? { branchId: filters.branch } : {}),
        },
      }),
  });
  const data = report.data;
  const bucketColumns: ReportColumn<CreditAgeingRowDto>[] = CREDIT_AGEING_BUCKETS.map(
    (bucket: CreditAgeingBucket) => ({
      id: bucket,
      header: CREDIT_AGEING_BUCKET_LABELS[bucket],
      align: "right" as const,
      cell: (row: CreditAgeingRowDto) => (row.buckets[bucket] ? money(row.buckets[bucket]) : "—"),
      csv: (row: CreditAgeingRowDto) => plain(row.buckets[bucket]),
      compare: (a: CreditAgeingRowDto, b: CreditAgeingRowDto) =>
        a.buckets[bucket] - b.buckets[bucket],
      total: data
        ? { display: money(data.totals[bucket]), csv: plain(data.totals[bucket]) }
        : undefined,
    }),
  );
  const columns: ReportColumn<CreditAgeingRowDto>[] = [
    {
      id: "customer",
      header: "Customer",
      cell: (row) => (
        <span className="flex flex-col">
          <span className="font-medium">{row.customer.name}</span>
          <span className="text-xs text-muted-foreground">
            {row.customer.code}
            {row.customer.phone ? ` · ${row.customer.phone}` : ""}
          </span>
        </span>
      ),
      csv: (row) => `${row.customer.code} ${row.customer.name}`,
      compare: (a, b) => a.customer.name.localeCompare(b.customer.name, "en"),
    },
    ...bucketColumns,
    {
      id: "overdue",
      header: "Overdue",
      align: "right",
      cell: (row) =>
        row.overduePaisa ? (
          <span className="font-medium text-destructive-strong">{money(row.overduePaisa)}</span>
        ) : (
          "—"
        ),
      csv: (row) => plain(row.overduePaisa),
      compare: (a, b) => a.overduePaisa - b.overduePaisa,
      total: data
        ? { display: money(data.totals.overduePaisa), csv: plain(data.totals.overduePaisa) }
        : undefined,
    },
    {
      id: "outstanding",
      header: "Owes",
      align: "right",
      cell: (row) => <span className="font-semibold">{money(row.outstandingPaisa)}</span>,
      csv: (row) => plain(row.outstandingPaisa),
      compare: (a, b) => a.outstandingPaisa - b.outstandingPaisa,
      total: data
        ? { display: money(data.totals.outstandingPaisa), csv: plain(data.totals.outstandingPaisa) }
        : undefined,
    },
  ];
  const branch = me.branches.find((entry) => entry.id === filters.branch);
  return (
    <ReportLayout<CreditAgeingRowDto>
      title="Credit ageing"
      description="What each customer owes, by how many days old the bills are. Overdue is what is past its due date."
      breadcrumbs={[{ label: "Credit", href: "/credit" }, { label: "Ageing" }]}
      filters={
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ageing-as-of">As of</Label>
            <Input
              id="ageing-as-of"
              type="date"
              value={filters.asOf}
              max={today}
              onChange={(event) => void setFilters({ asOf: event.target.value || today })}
              className="w-44"
            />
          </div>
          <FilterBar
            filters={[
              {
                key: "branch",
                label: "Bills made at",
                value: filters.branch || "any",
                options: [
                  { value: "any", label: "Every branch" },
                  ...me.branches.map((entry) => ({
                    value: entry.id,
                    label: `${entry.code} · ${entry.name}`,
                  })),
                ],
                onChange: (value) => void setFilters({ branch: value === "any" ? "" : value }),
              },
            ]}
          />
        </div>
      }
      figures={
        data
          ? [
              { label: "Customers owe", value: money(data.totals.outstandingPaisa) },
              {
                label: "Overdue",
                value: money(data.totals.overduePaisa),
                tone: data.totals.overduePaisa > 0 ? "negative" : "default",
              },
              {
                label: "Over 30 days old",
                value: `${oldDebtShare(data.totals)}%`,
                hint: "Share of what is owed",
              },
              { label: "Customers", value: String(data.rows.length) },
            ]
          : []
      }
      columns={columns}
      rows={data?.rows}
      rowKey={(row) => row.customer.id}
      rowHref={(row) => `/credit/${row.customer.id}`}
      loading={report.isPending}
      error={report.error}
      onRetry={() => void report.refetch()}
      empty={{
        title: "Nobody owes anything",
        description: "No customer has an unpaid credit bill.",
      }}
      exportName={`credit-ageing-${filters.asOf}`}
      period={`As of ${formatDate(filters.asOf)}`}
      scope={branch ? `Bills made at ${branch.code} · ${branch.name}` : "Every branch"}
    />
  );
}

const overdueColumns: ColumnDef<CreditOverdueItemDto>[] = [
  {
    id: "customer",
    header: "Customer",
    cell: ({ row }) => (
      <Link href={`/credit/${row.original.customer.id}`} className="flex flex-col hover:underline">
        <span className="font-medium">{row.original.customer.name}</span>
        <span className="text-xs text-muted-foreground">
          {row.original.customer.phone ?? row.original.customer.code}
        </span>
      </Link>
    ),
    meta: { label: "Customer", csv: (item) => item.customer.name },
  },
  {
    id: "bill",
    header: "Bill",
    cell: ({ row }) =>
      row.original.saleId ? (
        <Link href={`/sales/${row.original.saleId}`} className="font-mono hover:underline">
          {row.original.reference}
        </Link>
      ) : (
        <span className="font-mono">{row.original.reference}</span>
      ),
    meta: { label: "Bill", csv: (item) => item.reference },
  },
  {
    id: "date",
    header: "Bill date",
    cell: ({ row }) => (
      <span className="whitespace-nowrap">{formatDate(row.original.businessDate)}</span>
    ),
    meta: { label: "Bill date", lowPriority: true, csv: (item) => item.businessDate },
  },
  {
    id: "due",
    header: "Due",
    cell: ({ row }) => (
      <span className="whitespace-nowrap">{formatDate(row.original.dueDate)}</span>
    ),
    meta: { label: "Due", sortField: "dueDate", csv: (item) => item.dueDate },
  },
  {
    id: "late",
    header: "Days late",
    cell: ({ row }) => (
      <span className="font-medium text-destructive-strong">{row.original.daysOverdue}</span>
    ),
    meta: { label: "Days late", align: "right", csv: (item) => item.daysOverdue },
  },
  {
    id: "branch",
    header: "Branch",
    cell: ({ row }) => row.original.branch.code,
    meta: { label: "Branch", lowPriority: true, csv: (item) => item.branch.code },
  },
  {
    id: "outstanding",
    header: "Still owed",
    cell: ({ row }) => <Money value={paisa(row.original.outstandingPaisa)} />,
    meta: {
      label: "Still owed",
      align: "right",
      sortField: "outstandingPaisa",
      csv: (item) => item.outstandingPaisa,
    },
  },
];

/** CRD-07: every bill past its due date, oldest due first — the collection call list. */
export function CreditOverdue() {
  const router = useRouter();
  const { me } = useSession();
  const screen = useListScreen<CreditOverdueItemDto>({
    screen: "credit.overdue",
    path: "/credit-reports/overdue",
    queryKey: (query) => ["credit", "overdue", query],
    sort: "dueDate",
    filters: { minDaysOverdue: "1", branchId: "" },
  });
  const { state, update } = screen;
  const meta = screen.result.data?.meta;
  const owed =
    meta && "outstandingPaisa" in meta && typeof meta.outstandingPaisa === "number"
      ? meta.outstandingPaisa
      : null;
  return (
    <>
      <PageHeader
        title="Overdue bills"
        description="Credit bills past their due date, oldest first. Call the customer, or take a payment against the bill."
      />
      <div className="flex flex-col gap-4">
        {owed !== null && (meta?.total ?? 0) > 0 ? (
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {meta?.total} bill{meta?.total === 1 ? "" : "s"} overdue, still owing{" "}
            <Money value={paisa(owed)} className="font-semibold text-destructive-strong" />
          </p>
        ) : null}
        <DataTable
          {...screen.tableProps}
          columns={overdueColumns}
          getRowId={(item) => item.id}
          onOpen={(item) => router.push(`/credit/${item.customer.id}`)}
          caption="Overdue bills"
          exportName="overdue-bills"
          toolbar={
            <FilterBar
              filters={[
                {
                  key: "minDaysOverdue",
                  label: "Late by",
                  value: state.filters.minDaysOverdue || "1",
                  options: [
                    { value: "1", label: "Any days late" },
                    { value: "8", label: "More than a week" },
                    { value: "16", label: "More than 15 days" },
                    { value: "31", label: "More than 30 days" },
                    { value: "61", label: "More than 60 days" },
                  ],
                  onChange: (value) => update({ minDaysOverdue: value }),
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
          renderCard={(item) => (
            <div className="flex flex-col gap-1">
              <div className="flex items-start justify-between gap-2">
                <span className="font-medium">{item.customer.name}</span>
                <Money value={paisa(item.outstandingPaisa)} className="font-medium" />
              </div>
              <span className="font-mono text-sm">{item.reference}</span>
              <span className="text-sm text-destructive-strong">
                Due {formatDate(item.dueDate)} · {item.daysOverdue} days late
              </span>
            </div>
          )}
          empty={
            <EmptyState
              icon={AlarmClock}
              title={screen.filtered ? "Nothing that late" : "Nothing overdue"}
              description={
                screen.filtered
                  ? "Try a shorter delay or another branch."
                  : "Every credit bill is paid or not yet due."
              }
            />
          }
        />
      </div>
    </>
  );
}

/** CRD-09: the statement of a period as a PDF to print or send to the customer. */
export function StatementPdfButton({
  customerId,
  from,
  to,
}: {
  customerId: string;
  from: string;
  to: string;
}) {
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try {
      const { blob, fileName } = await api.download(
        `/credit-accounts/${customerId}/statement.pdf`,
        "statement.pdf",
        { query: { ...(from ? { from } : {}), ...(to ? { to } : {}) } },
      );
      saveBlob(fileName, blob);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button variant="outline" onClick={() => void download()} disabled={busy} aria-busy={busy}>
      <FileDown aria-hidden />
      {busy ? "Preparing…" : "Statement PDF"}
    </Button>
  );
}

/** The amounts chosen per bill, only those above zero. */
export function writeOffItems(
  chosen: Readonly<Record<string, Paisa | null>>,
): { itemId: string; amountPaisa: Paisa }[] {
  return Object.entries(chosen).flatMap(([itemId, amountPaisa]) =>
    amountPaisa && amountPaisa > 0 ? [{ itemId, amountPaisa }] : [],
  );
}

/** What is wrong with a partial write-off, or null. */
export function writeOffProblem(
  chosen: Readonly<Record<string, Paisa | null>>,
  open: readonly Pick<CreditItemDto, "id" | "reference" | "outstandingPaisa">[],
): string | null {
  const rows = writeOffItems(chosen);
  if (rows.length === 0) return "Choose the bills to write off";
  for (const row of rows) {
    const bill = open.find((item) => item.id === row.itemId);
    if (!bill) return "A chosen bill is no longer open";
    if (row.amountPaisa > bill.outstandingPaisa)
      return `${bill.reference}: more than is still owed`;
  }
  return null;
}

/** CRD-12: the owner writes off bad debt, the whole balance or chosen bills. */
export function WriteOffForm({
  account,
  onDone,
}: {
  account: CreditAccountDto;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const [id] = useState(() => uuidv7());
  const [everything, setEverything] = useState(true);
  const [chosen, setChosen] = useState<Record<string, Paisa | null>>({});
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const items = useQuery({
    queryKey: ["credit", "items", account.customer.id, { status: "open" }],
    queryFn: () =>
      api.list<CreditItemDto>(`/credit-accounts/${account.customer.id}/items`, {
        query: { status: "open", pageSize: 100 },
      }),
  });
  const open = items.data?.data ?? [];
  const chosenTotal = addPaisa(...writeOffItems(chosen).map((row) => row.amountPaisa));
  const mutation = useMutation({
    mutationFn: (body: unknown) =>
      api.post<{ written: number; created: boolean }>(
        `/credit-accounts/${account.customer.id}/write-off`,
        body,
      ),
    onSuccess: () =>
      Promise.all(
        [["credit"], ["customers"], ["accounts"], ["reports"]].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });

  const submit = () => {
    if (!reason.trim()) return setError("Say why the debt is written off");
    const problem = everything ? null : writeOffProblem(chosen, open);
    if (problem) return setError(problem);
    setError(null);
    mutation.mutate(
      { id, reason: reason.trim(), ...(everything ? {} : { items: writeOffItems(chosen) }) },
      {
        onSuccess: (result) => {
          toast.success(`${formatBDT(paisa(result.written))} written off`);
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
        <DialogTitle>Write off bad debt</DialogTitle>
        <DialogDescription>
          {account.customer.name} owes <Money value={paisa(account.balancePaisa)} />. What is
          written off leaves what they owe and goes to bad debts in the books. It cannot be undone
          here; a later payment is recorded as income.
        </DialogDescription>
      </DialogHeader>
      <FormError message={error} />
      <div className="flex items-start justify-between gap-3 rounded-md border p-3">
        <div className="flex flex-col gap-0.5">
          <Label htmlFor="write-off-all">Everything they owe</Label>
          <span className="text-xs text-muted-foreground">
            Switch off to choose the bills and amounts.
          </span>
        </div>
        <Switch id="write-off-all" checked={everything} onCheckedChange={setEverything} />
      </div>
      {everything ? null : items.isPending ? (
        <PageSkeleton rows={3} />
      ) : items.isError ? (
        <ErrorState error={items.error} onRetry={() => void items.refetch()} />
      ) : open.length === 0 ? (
        <Alert tone="info" title="No unpaid bills">
          Nothing is open to write off.
        </Alert>
      ) : (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">Bills</legend>
          <ul className="flex max-h-[40dvh] flex-col gap-2 overflow-auto">
            {open.map((item) => {
              const on = chosen[item.id] !== undefined;
              return (
                <li
                  key={item.id}
                  className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-md border p-3 sm:grid-cols-[auto_minmax(0,1fr)_9rem]"
                >
                  <Checkbox
                    aria-label={`Write off ${item.reference}`}
                    checked={on}
                    onCheckedChange={(checked) =>
                      setChosen((current) => {
                        const next = { ...current };
                        if (checked === true) next[item.id] = paisa(item.outstandingPaisa);
                        else delete next[item.id];
                        return next;
                      })
                    }
                  />
                  <span className="flex min-w-0 flex-col">
                    <span className="font-mono text-sm">{item.reference}</span>
                    <span className="text-xs text-muted-foreground">
                      Due {formatDate(item.dueDate)} · owes{" "}
                      <Money value={paisa(item.outstandingPaisa)} />
                      {item.daysOverdue > 0 ? ` · ${item.daysOverdue} days late` : ""}
                    </span>
                  </span>
                  {on ? (
                    <MoneyInput
                      aria-label={`Amount of ${item.reference} to write off`}
                      value={chosen[item.id] ?? null}
                      onChange={(value) =>
                        setChosen((current) => ({ ...current, [item.id]: value }))
                      }
                      className="col-span-2 sm:col-span-1"
                    />
                  ) : null}
                </li>
              );
            })}
          </ul>
          <p className="text-right text-sm">
            Writing off <Money value={chosenTotal} className="font-semibold" />
          </p>
        </fieldset>
      )}
      <Field id="write-off-reason" label="Reason" required>
        <Textarea
          id="write-off-reason"
          rows={2}
          maxLength={300}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="e.g. Customer left the area; no way to collect"
        />
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={mutation.isPending}>
          Cancel
        </Button>
        <Button
          type="submit"
          variant="destructive"
          disabled={mutation.isPending}
          aria-busy={mutation.isPending}
        >
          {mutation.isPending ? "Writing off…" : "Write off"}
        </Button>
      </DialogFooter>
    </form>
  );
}
