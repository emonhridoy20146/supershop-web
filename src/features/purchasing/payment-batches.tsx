"use client";

import {
  BANK_FILE_FORMAT_KEYS,
  BANK_FILE_FORMATS,
  paisa,
  PAYMENT_RAIL_LABELS,
  PAYMENT_RAILS,
  uuidv7,
  type BankFileFormatKey,
  type PaymentBatchDto,
  type PaymentBatchLineStatus,
  type PaymentBatchStatus,
  type PaymentUrgency,
  type RailLimits,
  type SupplierListItemDto,
  MAX_IMPORT_FILE_BYTES,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  Ban,
  CheckCircle2,
  Download,
  FileUp,
  Landmark,
  MessageSquareReply,
  Plus,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { EntityPicker, CREATE_SUPPLIER } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { approvedText, DocumentApprovalPanel } from "@/features/workflow/approvals";
import { stillAwaiting } from "@/features/workflow/model";
import { useSession } from "@/features/auth/session";
import { useCashAccounts } from "@/features/cash/api";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { fileSizeProblem } from "@/lib/file-limits";
import { api, ApiError } from "@/lib/api";
import { saveBlob } from "@/lib/download";
import { formatDate, formatDateTime } from "@/lib/format";
import { purchasingKeys } from "./api";
import {
  batchToday,
  missingPayees,
  railPreview,
  returnsBody,
  transfersProblem,
  type Answer,
  type DraftTransfer,
} from "./payment-batch-model";
import {
  approvalByMaker,
  SelfApprovalNote,
  selfApprovalSuffix,
} from "@/features/workflow/self-approval";
import { WithQuickCreate } from "@/features/quick-create/lazy-button";

const route = (id: string) => `/purchasing/payment-batches/${id}`;
const batchesKey = ["purchasing", "payment-batches"] as const;
const batchKey = (id: string) => [...batchesKey, "detail", id] as const;

const STATUS: Readonly<
  Record<
    PaymentBatchStatus,
    { label: string; tone: "neutral" | "info" | "warning" | "success" | "destructive" }
  >
> = {
  draft: { label: "Waiting for approval", tone: "warning" },
  approved: { label: "Approved", tone: "info" },
  exported: { label: "Sent to the bank", tone: "info" },
  settled: { label: "Settled", tone: "success" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

const LINE_STATUS: Readonly<
  Record<
    PaymentBatchLineStatus,
    { label: string; tone: "neutral" | "info" | "success" | "destructive" }
  >
> = {
  pending: { label: "Not sent", tone: "neutral" },
  sent: { label: "Sent", tone: "info" },
  paid: { label: "Paid", tone: "success" },
  returned: { label: "Returned", tone: "destructive" },
};

const RAIL_SHORT = { beftn: "BEFTN", rtgs: "RTGS", npsb: "NPSB" } as const;

export function BatchStatusBadge({ status }: { status: PaymentBatchStatus }) {
  return <Badge tone={STATUS[status].tone}>{STATUS[status].label}</Badge>;
}

function useBatchMutation<T>() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (run: () => Promise<T>) => run(),
    onSuccess: () =>
      Promise.all(
        [purchasingKeys.all, ["suppliers"], ["cash"], ["workflow"]].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}

/** How long fetched rail limits are reused: the owner changes them rarely. */
const RAIL_LIMITS_STALE_MS = 60_000;

/**
 * The rail limits in force (PAY-08; D-234: readable by whoever sees payment batches). Null while
 * they load or when they could not be read: the preview then says the rails are chosen when the
 * batch is prepared, rather than guess from defaults the owner may have changed.
 */
function useRailLimits(): RailLimits | null {
  const limits = useQuery({
    queryKey: [...purchasingKeys.all, "rail-limits"],
    queryFn: () => api.get<RailLimits>("/payment-batches/rail-limits"),
    staleTime: RAIL_LIMITS_STALE_MS,
  });
  return limits.data ?? null;
}

const columns: ColumnDef<PaymentBatchDto>[] = [
  {
    id: "number",
    header: "Batch",
    cell: ({ row }) => (
      <Link href={route(row.original.id)} className="font-mono font-medium hover:underline">
        {row.original.number}
      </Link>
    ),
    meta: { label: "Batch", csv: (row) => row.number },
  },
  {
    id: "account",
    header: "From",
    cell: ({ row }) => row.original.cashAccount.name,
    meta: { label: "From", csv: (row) => row.cashAccount.name },
  },
  {
    id: "valueDate",
    header: "Value date",
    cell: ({ row }) => (
      <span className="whitespace-nowrap tabular-nums">{formatDate(row.original.valueDate)}</span>
    ),
    meta: { label: "Value date", sortField: "valueDate", csv: (row) => row.valueDate },
  },
  {
    id: "lines",
    header: "Transfers",
    cell: ({ row }) => row.original.lines.length,
    meta: { label: "Transfers", align: "right", lowPriority: true, csv: (row) => row.lines.length },
  },
  {
    id: "total",
    header: "Total",
    cell: ({ row }) => <Money value={paisa(row.original.totalPaisa)} />,
    meta: { label: "Total", align: "right", csv: (row) => row.totalPaisa / 100 },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <BatchStatusBadge status={row.original.status} />,
    meta: { label: "Status", csv: (row) => row.status },
  },
];

/** PAY-08: supplier payment batches — prepared, approved by someone else, sent as the bank's file. */
export function PaymentBatchesList() {
  const router = useRouter();
  const { can } = useSession();
  const screen = useListScreen<PaymentBatchDto>({
    screen: "purchasing.payment-batches",
    path: "/payment-batches",
    queryKey: (query) => [...batchesKey, query],
    sort: "-createdAt",
    filters: { status: "" },
  });
  const { state, update } = screen;
  const add = can("payment_batch.manage") ? (
    <Button asChild>
      <Link href="/purchasing/payment-batches/new">
        <Plus aria-hidden />
        New batch
      </Link>
    </Button>
  ) : undefined;
  return (
    <>
      <PageHeader
        title="Payment batches"
        description="Many supplier transfers from one bank account in one bank file; each goes by BEFTN, RTGS or NPSB by its amount and urgency."
        primaryAction={add}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(row) => row.id}
        onOpen={(row) => router.push(route(row.id))}
        caption="Payment batches"
        exportName="payment-batches"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "",
                options: [
                  { value: "", label: "Any status" },
                  ...(Object.keys(STATUS) as PaymentBatchStatus[]).map((status) => ({
                    value: status,
                    label: STATUS[status].label,
                  })),
                ],
                onChange: (status) => update({ status }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(row) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono font-medium">{row.number}</span>
              <BatchStatusBadge status={row.status} />
            </div>
            <span className="text-sm text-muted-foreground">{row.cashAccount.name}</span>
            <span className="flex flex-wrap justify-between gap-x-2 text-sm text-muted-foreground">
              <span>
                {formatDate(row.valueDate)} · {row.lines.length} transfer
                {row.lines.length === 1 ? "" : "s"}
              </span>
              <Money value={paisa(row.totalPaisa)} className="text-foreground" />
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Landmark}
            title={screen.filtered ? "No batches match" : "No payment batches yet"}
            description={
              screen.filtered
                ? "Try another status or clear the filter."
                : "Pay many suppliers by bank transfer at once with one upload to the bank."
            }
            action={
              screen.filtered ? (
                <Button variant="outline" onClick={screen.clearFilters}>
                  Clear filters
                </Button>
              ) : (
                add
              )
            }
          />
        }
      />
    </>
  );
}

const searchSuppliers = async (q: string) =>
  (
    await api.list<SupplierListItemDto>("/suppliers", {
      query: { q, status: "active", pageSize: 20, sort: "name" },
    })
  ).data;

function newTransfer(): DraftTransfer {
  return { key: uuidv7(), supplier: null, amountPaisa: null, urgency: null };
}

/** PAY-08: a new batch — the bank account, the value date and one transfer per supplier. */
export function PaymentBatchNew() {
  const router = useRouter();
  const { activeBranch } = useSession();
  const mutation = useBatchMutation<PaymentBatchDto>();
  const limits = useRailLimits();
  const [id] = useState(uuidv7);
  const [today] = useState(batchToday);
  const [accountId, setAccountId] = useState("");
  const [valueDate, setValueDate] = useState(today);
  const [urgency, setUrgency] = useState<PaymentUrgency>("normal");
  const [note, setNote] = useState("");
  const [lines, setLines] = useState<DraftTransfer[]>(() => [newTransfer()]);
  const [problem, setProblem] = useState<string | null>(null);
  const accounts = useCashAccounts({ type: "bank", status: "active" });
  const usable = (accounts.data ?? []).filter(
    (account) => account.branch === null || account.branch.id === activeBranch?.id,
  );
  const preview = railPreview(lines, urgency, limits);
  const setLine = (key: string, patch: Partial<DraftTransfer>) =>
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  const dirty = lines.some((line) => line.supplier !== null) || accountId !== "";
  return (
    <>
      <PageHeader
        title="New payment batch"
        description={`Prepared at ${activeBranch ? `${activeBranch.code} · ${activeBranch.name}` : "the current branch"}. Someone else approves it before the bank file can be taken.`}
        breadcrumbs={[
          { label: "Payment batches", href: "/purchasing/payment-batches" },
          { label: "New" },
        ]}
      />
      <FormLayout
        dirty={dirty}
        pending={mutation.isPending}
        submitLabel="Prepare batch"
        onCancel={() => router.push("/purchasing/payment-batches")}
        error={<FormError message={problem} />}
        onSubmit={(event) => {
          event.preventDefault();
          if (!accountId) return setProblem("Choose the bank account the money leaves from");
          if (valueDate < today) return setProblem("The value date cannot be in the past");
          const lineProblem = transfersProblem(lines);
          if (lineProblem) return setProblem(lineProblem);
          setProblem(null);
          mutation.mutate(
            () =>
              api.post<PaymentBatchDto>("/payment-batches", {
                id,
                cashAccountId: accountId,
                valueDate,
                urgency,
                note: note.trim() || null,
                lines: lines.map((line) => ({
                  supplierId: line.supplier?.id ?? "",
                  amountPaisa: line.amountPaisa ?? 0,
                  ...(line.urgency ? { urgency: line.urgency } : {}),
                })),
              }),
            {
              onSuccess: (batch) => {
                toast.success(`Batch ${batch.number} prepared`);
                router.push(route(batch.id));
              },
              onError: (failure) => {
                if (failure instanceof ApiError && failure.rule === "PAYEE_ACCOUNT_MISSING") {
                  const names = missingPayees(failure.details, lines);
                  return setProblem(
                    `No bank account with a routing number on record for ${names.join(", ") || "some suppliers"}; add it on the supplier's page.`,
                  );
                }
                setProblem(errorMessage(failure));
              },
            },
          );
        }}
      >
        <FormSection title="From">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="batch-account" label="Bank account" required>
              <WithQuickCreate
                entity="cashAccount"
                onCreated={(created) => setAccountId(created.id)}
              >
                <SelectControl
                  id="batch-account"
                  value={accountId}
                  onChange={setAccountId}
                  placeholder={accounts.isPending ? "Loading…" : "Choose the bank account"}
                  options={usable.map((account) => ({
                    value: account.id,
                    label: `${account.name}${account.accountNo ? ` · ${account.accountNo}` : ""}`,
                  }))}
                />
              </WithQuickCreate>
            </Field>
            <Field id="batch-date" label="Value date" required hint="The day the bank should pay">
              <Input
                id="batch-date"
                type="date"
                min={today}
                value={valueDate}
                onChange={(event) => setValueDate(event.target.value || today)}
              />
            </Field>
            <Field
              id="batch-urgency"
              label="Urgency"
              hint="Urgent transfers go by RTGS or NPSB the same day."
            >
              <SelectControl
                id="batch-urgency"
                value={urgency}
                onChange={(value) => setUrgency(value as PaymentUrgency)}
                placeholder="Urgency"
                options={[
                  { value: "normal", label: "Normal" },
                  { value: "urgent", label: "Urgent" },
                ]}
              />
            </Field>
            <Field id="batch-note" label="Note" hint="Optional">
              <Input
                id="batch-note"
                value={note}
                maxLength={300}
                onChange={(event) => setNote(event.target.value)}
              />
            </Field>
          </div>
        </FormSection>
        <FormSection
          title="Transfers"
          description="One per supplier; the amount is set against their oldest open bills."
        >
          <ol className="flex flex-col gap-3" aria-label="Transfers">
            {lines.map((line, index) => {
              const rail = preview.rails.get(line.key);
              const prefix = `batch-line-${index + 1}`;
              return (
                <li
                  key={line.key}
                  className="grid gap-3 rounded-lg border p-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"
                >
                  <Field id={`${prefix}-supplier`} label={`Supplier ${index + 1}`} required>
                    <EntityPicker<SupplierListItemDto>
                      create={CREATE_SUPPLIER}
                      id={`${prefix}-supplier`}
                      value={null}
                      onChange={(supplier) =>
                        setLine(line.key, {
                          supplier: supplier
                            ? { id: supplier.id, code: supplier.code, name: supplier.name }
                            : null,
                          ...(supplier &&
                          line.amountPaisa === null &&
                          (supplier.balancePaisa ?? 0) > 0
                            ? { amountPaisa: paisa(supplier.balancePaisa ?? 0) }
                            : {}),
                        })
                      }
                      search={searchSuppliers}
                      getKey={(supplier) => supplier.id}
                      renderOption={(supplier) => (
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate">{supplier.name}</span>
                          <span className="text-xs text-muted-foreground">
                            <span className="font-mono">{supplier.code}</span>
                            {(supplier.balancePaisa ?? 0) > 0 ? (
                              <>
                                {" "}
                                · owed <Money value={paisa(supplier.balancePaisa ?? 0)} />
                              </>
                            ) : null}
                          </span>
                        </span>
                      )}
                      renderValue={(supplier) => supplier.name}
                      placeholder={line.supplier ? line.supplier.name : "Search supplier"}
                      queryKey={["payment-batch", "supplier-search"]}
                    />
                  </Field>
                  <Field
                    id={`${prefix}-amount`}
                    label="Amount"
                    required
                    hint={rail ? `By ${RAIL_SHORT[rail]}` : undefined}
                  >
                    <MoneyInput
                      id={`${prefix}-amount`}
                      value={line.amountPaisa}
                      onChange={(value) => setLine(line.key, { amountPaisa: value })}
                    />
                  </Field>
                  <Field id={`${prefix}-urgency`} label="Urgency">
                    <SelectControl
                      id={`${prefix}-urgency`}
                      value={line.urgency ?? ""}
                      onChange={(value) =>
                        setLine(line.key, {
                          urgency: value === "" ? null : (value as PaymentUrgency),
                        })
                      }
                      placeholder="As the batch"
                      noneLabel="As the batch"
                      options={[
                        { value: "normal", label: "Normal" },
                        { value: "urgent", label: "Urgent" },
                      ]}
                    />
                  </Field>
                  <div className="flex items-end">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={lines.length === 1}
                      onClick={() =>
                        setLines((current) => current.filter((entry) => entry.key !== line.key))
                      }
                      aria-label={`Remove transfer ${index + 1}`}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ol>
          <Button
            type="button"
            variant="outline"
            className="self-start"
            disabled={lines.length >= 500}
            onClick={() => setLines((current) => [...current, newTransfer()])}
          >
            <Plus aria-hidden />
            Add a supplier
          </Button>
          <RailSummary
            byRail={preview.byRail}
            totalPaisa={preview.totalPaisa}
            railsShown={limits !== null}
          />
        </FormSection>
      </FormLayout>
    </>
  );
}

function RailSummary({
  byRail,
  totalPaisa,
  railsShown = true,
}: {
  byRail: Readonly<
    Record<keyof typeof PAYMENT_RAIL_LABELS, { count: number; amountPaisa: number }>
  >;
  totalPaisa: number;
  /** False while the rail limits are not known: the rails are chosen on preparing. */
  railsShown?: boolean;
}) {
  return (
    <section aria-label="By rail" className="rounded-md border p-3 text-sm">
      {railsShown ? null : (
        <p className="mb-2 text-muted-foreground">
          Each transfer goes by RTGS, NPSB or BEFTN under the owner&apos;s rail limits; the rails
          are chosen when the batch is prepared.
        </p>
      )}
      <dl className="grid grid-cols-[1fr_auto_auto] gap-x-4 gap-y-1">
        {(railsShown ? PAYMENT_RAILS : []).map((rail) => (
          <div key={rail} className="contents">
            <dt className="text-muted-foreground">{PAYMENT_RAIL_LABELS[rail]}</dt>
            <dd className="text-right tabular-nums text-muted-foreground">{byRail[rail].count}</dd>
            <dd className="text-right">
              <Money value={paisa(byRail[rail].amountPaisa)} />
            </dd>
          </div>
        ))}
        <dt className="border-t pt-1 font-semibold">Total</dt>
        <dd className="border-t pt-1" />
        <dd className="border-t pt-1 text-right font-semibold">
          <Money value={paisa(totalPaisa)} />
        </dd>
      </dl>
    </section>
  );
}

type Dialogs = "approve" | "cancel" | "file" | "answer" | null;

/** PAY-08/09: one batch — approve, take the bank file, record the bank's answer. */
export function PaymentBatchPage({ id }: { id: string }) {
  const { can, me } = useSession();
  const batch = useQuery({
    queryKey: batchKey(id),
    queryFn: () => api.get<PaymentBatchDto>(`/payment-batches/${id}`),
  });
  const mutation = useBatchMutation<PaymentBatchDto>();
  const [open, setOpen] = useState<Dialogs>(null);
  const crumbs = [{ label: "Payment batches", href: "/purchasing/payment-batches" }];
  if (batch.isPending || batch.isError)
    return (
      <>
        <PageHeader title="Payment batch" breadcrumbs={crumbs} />
        {batch.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={batch.error} onRetry={() => void batch.refetch()} />
        )}
      </>
    );
  const data = batch.data;
  // D-272: the owner may approve their own batch (a self-approval); anyone else may not.
  const own = approvalByMaker(me, [data.createdBy?.id]);
  const mine = own.self && !own.allowed;
  const selfApproving = own.self && own.allowed;
  const canApprove = data.status === "draft" && can("payment_batch.approve") && !mine;
  const canFile =
    ["approved", "exported", "settled"].includes(data.status) && can("payment_batch.approve");
  const canAnswer = data.status === "exported" && can("payment_batch.manage");
  const canCancel =
    (data.status === "draft" || data.status === "approved") &&
    (can("payment_batch.manage") || can("payment_batch.approve"));
  const primary = canApprove ? (
    <Button onClick={() => setOpen("approve")}>
      <CheckCircle2 aria-hidden />
      Approve
    </Button>
  ) : canAnswer ? (
    <Button onClick={() => setOpen("answer")}>
      <MessageSquareReply aria-hidden />
      Record the bank&apos;s answer
    </Button>
  ) : canFile ? (
    <Button onClick={() => setOpen("file")}>
      <Download aria-hidden />
      Bank file
    </Button>
  ) : undefined;
  const fileIsPrimary = !canApprove && !canAnswer && canFile;
  return (
    <>
      <DocumentPage
        title={<span className="font-mono">{data.number}</span>}
        breadcrumbs={[...crumbs, { label: data.number }]}
        status={<BatchStatusBadge status={data.status} />}
        facts={[
          { label: "From", value: data.cashAccount.name },
          { label: "Branch", value: data.branch.code },
          { label: "Value date", value: formatDate(data.valueDate) },
          { label: "Total", value: <Money value={paisa(data.totalPaisa)} /> },
          ...(data.fileFormat
            ? [{ label: "File", value: BANK_FILE_FORMATS[data.fileFormat].label }]
            : []),
        ]}
        primaryAction={primary}
        actions={[
          ...(canFile && !fileIsPrimary
            ? [{ label: "Bank file", icon: Download, onSelect: () => setOpen("file") }]
            : []),
          ...(canCancel
            ? [
                {
                  label: "Cancel batch",
                  icon: Ban,
                  destructive: true,
                  onSelect: () => setOpen("cancel"),
                },
              ]
            : []),
        ]}
        tabs={[
          {
            value: "transfers",
            label: `Transfers (${data.lines.length})`,
            content: (
              <div className="flex flex-col gap-3">
                <DocumentApprovalPanel docType="payment_batch" refId={data.id} />
                {data.status === "draft" && selfApproving && can("payment_batch.approve") ? (
                  <SelfApprovalNote />
                ) : null}
                {data.status === "draft" && mine && can("payment_batch.approve") ? (
                  <Alert tone="info" title="Waiting for someone else">
                    You prepared this batch, so another approver signs it off.
                  </Alert>
                ) : data.status === "draft" && !can("payment_batch.approve") ? (
                  <Alert tone="info" title="Waiting for approval">
                    Someone who may approve payment batches signs it off; then the bank file can be
                    taken.
                  </Alert>
                ) : null}
                {data.status === "exported" ? (
                  <Alert tone="info" title="Sent to the bank">
                    When the bank answers, record which transfers were paid and which came back; a
                    returned transfer is voided and the bill is owed again.
                  </Alert>
                ) : null}
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <caption className="sr-only">Transfers</caption>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead>Reference</TableHead>
                        <TableHead>Supplier</TableHead>
                        <TableHead>Pay to</TableHead>
                        <TableHead>Rail</TableHead>
                        <TableHead className="text-right">Amount</TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.lines.map((line) => (
                        <TableRow key={line.id}>
                          <TableCell className="whitespace-nowrap font-mono text-xs">
                            {line.reference}
                          </TableCell>
                          <TableCell>
                            <Link
                              href={`/suppliers/${line.supplier.id}`}
                              className="flex min-w-32 flex-col hover:underline"
                            >
                              <span className="font-medium">{line.supplier.name}</span>
                              <span className="font-mono text-xs text-muted-foreground">
                                {line.supplier.code}
                              </span>
                            </Link>
                          </TableCell>
                          <TableCell>
                            <span className="flex min-w-40 flex-col text-xs">
                              <span>{line.payee.accountName}</span>
                              <span className="font-mono text-muted-foreground">
                                {line.payee.accountNo}
                              </span>
                              <span className="text-muted-foreground">
                                {line.payee.bankName}
                                {line.payee.branchName ? `, ${line.payee.branchName}` : ""}
                                {line.payee.routingNo ? ` · routing ${line.payee.routingNo}` : ""}
                              </span>
                            </span>
                          </TableCell>
                          <TableCell>
                            {RAIL_SHORT[line.rail]}
                            {line.urgency === "urgent" ? (
                              <span className="block text-xs text-muted-foreground">urgent</span>
                            ) : null}
                          </TableCell>
                          <TableCell className="text-right">
                            <Money value={paisa(line.amountPaisa)} />
                          </TableCell>
                          <TableCell>
                            <span className="flex flex-col items-start gap-1">
                              <Badge tone={LINE_STATUS[line.status].tone}>
                                {LINE_STATUS[line.status].label}
                              </Badge>
                              {line.returnReason ? (
                                <span className="text-xs text-muted-foreground">
                                  {line.returnReason}
                                </span>
                              ) : null}
                              {line.supplierPaymentId ? (
                                <Link
                                  href={`/purchasing/payments/${line.supplierPaymentId}`}
                                  className="text-xs hover:underline"
                                >
                                  Payment
                                </Link>
                              ) : null}
                            </span>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <RailSummary byRail={data.byRail} totalPaisa={data.totalPaisa} />
                {data.note ? (
                  <p className="text-sm text-muted-foreground">Note: {data.note}</p>
                ) : null}
                <ol
                  className="flex flex-col gap-1 text-sm text-muted-foreground"
                  aria-label="Progress"
                >
                  <li>
                    Prepared {formatDateTime(data.createdAt)}
                    {data.createdBy ? ` by ${data.createdBy.name}` : ""}
                  </li>
                  {data.approvedAt ? (
                    <li>
                      Approved {formatDateTime(data.approvedAt)}
                      {data.approvedBy
                        ? ` by ${data.approvedBy.name}${selfApprovalSuffix(data.createdBy, data.approvedBy)}`
                        : ""}
                    </li>
                  ) : null}
                  {data.exportedAt ? (
                    <li>Bank file taken {formatDateTime(data.exportedAt)}</li>
                  ) : null}
                </ol>
              </div>
            ),
          },
        ]}
        timeline={{ entityType: "payment_batch", entityId: data.id }}
      />
      <ConfirmDialog
        open={open === "approve"}
        onOpenChange={(next) => (next ? undefined : setOpen(null))}
        title={`Approve ${data.number}?`}
        description={`${data.lines.length} transfer${data.lines.length === 1 ? "" : "s"} totalling the amount below leave ${data.cashAccount.name} once the bank file is uploaded.`}
        confirmLabel="Approve"
        pending={mutation.isPending}
        onConfirm={() =>
          mutation.mutate(() => api.post<PaymentBatchDto>(`/payment-batches/${data.id}/approve`), {
            onSuccess: (result) => {
              setOpen(null);
              toast.success(approvedText(data.number, stillAwaiting(result, "draft")));
            },
            onError: (failure) =>
              toast.error(
                failure instanceof ApiError && failure.rule === "SELF_APPROVAL"
                  ? "You prepared this batch; someone else approves it."
                  : errorMessage(failure),
              ),
          })
        }
      />
      <ConfirmDialog
        open={open === "cancel"}
        onOpenChange={(next) => (next ? undefined : setOpen(null))}
        title={`Cancel ${data.number}?`}
        description="No money has moved; the batch is kept, marked cancelled."
        confirmLabel="Cancel batch"
        destructive
        pending={mutation.isPending}
        onConfirm={() =>
          mutation.mutate(() => api.post<PaymentBatchDto>(`/payment-batches/${data.id}/cancel`), {
            onSuccess: () => {
              setOpen(null);
              toast.success(`${data.number} cancelled`);
            },
            onError: (failure) => toast.error(errorMessage(failure)),
          })
        }
      />
      <Dialog open={open === "file"} onOpenChange={(next) => (next ? undefined : setOpen(null))}>
        <DialogContent>
          {open === "file" ? <FileForm batch={data} onDone={() => setOpen(null)} /> : null}
        </DialogContent>
      </Dialog>
      <Dialog open={open === "answer"} onOpenChange={(next) => (next ? undefined : setOpen(null))}>
        <DialogContent className="sm:max-w-2xl">
          {open === "answer" ? <AnswerForm batch={data} onDone={() => setOpen(null)} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function FileForm({ batch, onDone }: { batch: PaymentBatchDto; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [format, setFormat] = useState<BankFileFormatKey>(batch.fileFormat ?? "generic");
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const first = batch.status === "approved";
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setPending(true);
        setProblem(null);
        api
          .download(`/payment-batches/${batch.id}/file`, `${batch.number}.csv`, {
            query: { format },
          })
          .then(async ({ blob, fileName }) => {
            saveBlob(fileName, blob);
            toast.success(first ? `${batch.number} sent to the bank` : "Bank file downloaded");
            await queryClient.invalidateQueries({ queryKey: purchasingKeys.all });
            onDone();
          })
          .catch((failure: unknown) => setProblem(errorMessage(failure)))
          .finally(() => setPending(false));
      }}
    >
      <DialogHeader>
        <DialogTitle>Bank file for {batch.number}</DialogTitle>
        <DialogDescription>
          {first
            ? "Taking the file records each transfer as a supplier payment; upload it to the bank's portal."
            : "The same transfers again, in the layout chosen."}
        </DialogDescription>
      </DialogHeader>
      <Field
        id="batch-format"
        label="Layout"
        hint="Confirm the layout with your bank before the first upload."
      >
        <SelectControl
          id="batch-format"
          value={format}
          onChange={(value) => setFormat(value as BankFileFormatKey)}
          placeholder="Layout"
          options={BANK_FILE_FORMAT_KEYS.map((key) => ({
            value: key,
            label: BANK_FILE_FORMATS[key].label,
          }))}
        />
      </Field>
      <FormError message={problem} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending} aria-busy={pending}>
          <Download aria-hidden />
          {pending ? "Preparing…" : "Download"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function AnswerForm({ batch, onDone }: { batch: PaymentBatchDto; onDone: () => void }) {
  const mutation = useBatchMutation<{
    data: PaymentBatchDto;
    meta: { unknownReferences?: string[] } | undefined;
  }>();
  const sent = batch.lines.filter((line) => line.status === "sent");
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [file, setFile] = useState<File | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const done = (result: { meta: { unknownReferences?: string[] } | undefined }) => {
    const unknown = result.meta?.unknownReferences ?? [];
    if (unknown.length > 0)
      toast.warning(`Not in this batch: ${unknown.join(", ")}`, { duration: 10_000 });
    toast.success("The bank's answer is recorded");
    onDone();
  };
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setProblem(null);
        if (file) {
          const tooLarge = fileSizeProblem(file, MAX_IMPORT_FILE_BYTES);
          if (tooLarge) return setProblem(tooLarge);
          const form = new FormData();
          form.append("file", file);
          return mutation.mutate(
            () =>
              api.uploadWithMeta<PaymentBatchDto, { unknownReferences?: string[] }>(
                `/payment-batches/${batch.id}/returns/file`,
                form,
              ),
            { onSuccess: done, onError: (failure) => setProblem(errorMessage(failure)) },
          );
        }
        const body = returnsBody(sent, answers);
        if (typeof body === "string") return setProblem(body);
        mutation.mutate(
          () =>
            api.postWithMeta<PaymentBatchDto, { unknownReferences?: string[] }>(
              `/payment-batches/${batch.id}/returns`,
              body,
            ),
          { onSuccess: done, onError: (failure) => setProblem(errorMessage(failure)) },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>The bank&apos;s answer</DialogTitle>
        <DialogDescription>
          Upload the bank&apos;s return file, or mark each transfer below. A returned transfer is
          voided and the supplier is owed again.
        </DialogDescription>
      </DialogHeader>
      <Field
        id="batch-return-file"
        label="Return file"
        hint="CSV or Excel with the reference and status columns (and a reason for returns)."
      >
        <Input
          id="batch-return-file"
          type="file"
          accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        />
      </Field>
      {file ? null : (
        <ul
          className="flex max-h-80 flex-col divide-y overflow-y-auto rounded-md border"
          aria-label="Transfers sent"
        >
          {sent.map((line) => {
            const answer = answers[line.id] ?? { status: "", reason: "" };
            const set = (patch: Partial<Answer>) =>
              setAnswers((current) => ({ ...current, [line.id]: { ...answer, ...patch } }));
            return (
              <li key={line.id} className="flex flex-col gap-2 p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex min-w-0 flex-col">
                    <span className="font-medium">{line.supplier.name}</span>
                    <span className="font-mono text-xs text-muted-foreground">
                      {line.reference}
                    </span>
                  </span>
                  <Money value={paisa(line.amountPaisa)} />
                </div>
                <div className="grid gap-2 sm:grid-cols-[12rem_minmax(0,1fr)]">
                  <SelectControl
                    id={`answer-${line.id}`}
                    ariaLabel={`Answer for ${line.reference}`}
                    value={answer.status}
                    onChange={(value) => set({ status: value as Answer["status"] })}
                    placeholder="No answer yet"
                    noneLabel="No answer yet"
                    options={[
                      { value: "paid", label: "Paid" },
                      { value: "returned", label: "Returned" },
                    ]}
                  />
                  {answer.status === "returned" ? (
                    <Input
                      aria-label={`Reason for ${line.reference}`}
                      placeholder="The bank's reason, e.g. account closed"
                      value={answer.reason}
                      maxLength={200}
                      onChange={(event) => set({ reason: event.target.value })}
                    />
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <FormError message={problem} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          {file ? <FileUp aria-hidden /> : null}
          {mutation.isPending ? "Recording…" : file ? "Upload return file" : "Record answer"}
        </Button>
      </DialogFooter>
    </form>
  );
}
