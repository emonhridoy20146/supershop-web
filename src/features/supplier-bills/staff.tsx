"use client";

import {
  AGEING_BUCKET_LABELS,
  AGEING_BUCKETS,
  BILL_MATCH_STATUSES,
  paisa,
  SUPPLIER_INVOICE_STATUSES,
  type GoodsReceiptDto,
  type ReceivingOutcomeDto,
  type SupplierAgeingDto,
  type SupplierBillDto,
  type SupplierInvoiceDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  CheckCircle2,
  Download,
  FileText,
  MessageSquareWarning,
  Plus,
  ReceiptText,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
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
import { EdiSourceLink } from "@/features/edi/source-link";
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { api, ApiError } from "@/lib/api";
import { saveBlob } from "@/lib/download";
import { formatDate, formatDateTime } from "@/lib/format";
import {
  AgeingCards,
  ExpectedPayment,
  InvoiceFacts,
  InvoiceForm,
  InvoiceStatusBadge,
  MatchCell,
  ReceivingOutcomeCard,
} from "./components";
import {
  INVOICE_SOURCE_LABELS,
  INVOICE_SOURCE_PHRASES,
  INVOICE_STATUS,
  MATCH_STATUS,
} from "./model";
import { LegalHoldBadge } from "@/features/legal-holds/held-badge";
import { useLegalHoldActions } from "@/features/legal-holds/hold-link";

const keys = {
  all: ["supplier-bills"] as const,
  bills: (query: object) => ["supplier-bills", "bills", query] as const,
  ageing: ["supplier-bills", "ageing"] as const,
  invoices: (query: object) => ["supplier-bills", "invoices", query] as const,
  invoice: (id: string) => ["supplier-bills", "invoice", id] as const,
  outcome: (receiptId: string) => ["supplier-bills", "outcome", receiptId] as const,
};
const invoiceRoute = (id: string) => `/purchasing/invoices/${id}`;

function useBillsMutation<T>() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (run: () => Promise<T>) => run(),
    onSuccess: () =>
      Promise.all(
        [keys.all, ["purchasing"], ["suppliers"]].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}

const billColumns: ColumnDef<SupplierBillDto>[] = [
  {
    id: "receipt",
    header: "Bill",
    cell: ({ row }) => (
      <Link
        href={`/purchasing/receipts/${row.original.goodsReceipt.id}`}
        className="flex min-w-28 flex-col hover:underline"
      >
        <span className="font-mono font-medium">{row.original.goodsReceipt.number}</span>
        <span className="text-xs text-muted-foreground">
          {formatDate(row.original.goodsReceipt.businessDate)}
          {row.original.goodsReceipt.purchaseOrderNumber
            ? ` · ${row.original.goodsReceipt.purchaseOrderNumber}`
            : ""}
        </span>
      </Link>
    ),
    meta: { label: "Bill", csv: (row) => row.goodsReceipt.number },
  },
  {
    id: "supplier",
    header: "Supplier",
    cell: ({ row }) => (
      <span className="flex min-w-32 flex-col">
        <span className="font-medium">{row.original.supplier.name}</span>
        <span className="text-xs text-muted-foreground">{row.original.branch.code}</span>
      </span>
    ),
    meta: { label: "Supplier", csv: (row) => row.supplier.name },
  },
  {
    id: "dueDate",
    header: "Due",
    cell: ({ row }) => (
      <span className="flex flex-col whitespace-nowrap">
        <span className="tabular-nums">{formatDate(row.original.dueDate)}</span>
        {row.original.daysOverdue > 0 ? (
          <span className="text-xs text-destructive-strong">
            {row.original.daysOverdue} day{row.original.daysOverdue === 1 ? "" : "s"} overdue
          </span>
        ) : null}
      </span>
    ),
    meta: { label: "Due", sortField: "dueDate", csv: (row) => row.dueDate },
  },
  {
    id: "open",
    header: "Open",
    cell: ({ row }) => <Money value={paisa(row.original.openPaisa)} />,
    meta: { label: "Open", align: "right", csv: (row) => row.openPaisa / 100 },
  },
  {
    id: "match",
    header: "Match",
    cell: ({ row }) => <MatchCell match={row.original.match} />,
    meta: { label: "Match", csv: (row) => row.match.status },
  },
  {
    id: "invoice",
    header: "Invoice",
    cell: ({ row }) =>
      row.original.invoice ? (
        <Link
          href={invoiceRoute(row.original.invoice.id)}
          className="flex flex-col items-start gap-1 hover:underline"
        >
          <span className="font-mono text-xs">{row.original.invoice.invoiceNo}</span>
          <InvoiceStatusBadge status={row.original.invoice.status} />
        </Link>
      ) : (
        <span className="text-muted-foreground">—</span>
      ),
    meta: { label: "Invoice", lowPriority: true, csv: (row) => row.invoice?.invoiceNo ?? "" },
  },
  {
    id: "expected",
    header: "Expected payment",
    cell: ({ row }) => <ExpectedPayment bill={row.original} />,
    meta: {
      label: "Expected payment",
      lowPriority: true,
      csv: (row) => row.expectedPaymentDate ?? "",
    },
  },
];

/** SUP-08: open bills with their three-way match, ageing by credit term and expected payment. */
export function SupplierBillsScreen() {
  const router = useRouter();
  const screen = useListScreen<SupplierBillDto>({
    screen: "purchasing.bills",
    path: "/supplier-bills",
    queryKey: (query) => keys.bills(query),
    sort: "dueDate",
    filters: { open: "true", bucket: "", match: "", supplierId: "" },
  });
  const { state, update } = screen;
  const supplierId = state.filters.supplierId ?? "";
  const supplierName = screen.tableProps.rows?.[0]?.supplier.name;
  const ageing = useQuery({
    queryKey: [...keys.ageing, supplierId],
    queryFn: () =>
      api.get<SupplierAgeingDto>("/supplier-bills/ageing", {
        query: supplierId ? { supplierId } : {},
      }),
  });
  return (
    <>
      <PageHeader
        title="Bills and matching"
        description="Every supplier bill checked three ways — order, receipt and the supplier's invoice — with its age against the credit term and when it is expected to be paid."
      />
      <div className="mb-4">
        {ageing.isPending ? (
          <PageSkeleton rows={1} />
        ) : ageing.isError ? (
          <ErrorState error={ageing.error} onRetry={() => void ageing.refetch()} />
        ) : (
          <AgeingCards ageing={ageing.data} />
        )}
      </div>
      {supplierId ? (
        <p className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          <span>
            Bills of <span className="font-medium">{supplierName ?? "one supplier"}</span> only.
          </span>
          <Button variant="outline" size="sm" onClick={() => update({ supplierId: "" })}>
            Every supplier
          </Button>
        </p>
      ) : null}
      <DataTable
        {...screen.tableProps}
        columns={billColumns}
        getRowId={(row) => row.goodsReceipt.id}
        onOpen={(row) => router.push(`/purchasing/receipts/${row.goodsReceipt.id}`)}
        caption="Supplier bills"
        exportName="supplier-bills"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "open",
                label: "Open",
                value: state.filters.open ?? "true",
                options: [
                  { value: "true", label: "Open bills" },
                  { value: "false", label: "Every bill" },
                ],
                onChange: (open) => update({ open }),
              },
              {
                key: "bucket",
                label: "Age",
                value: state.filters.bucket ?? "",
                options: [
                  { value: "", label: "Any age" },
                  ...AGEING_BUCKETS.map((bucket) => ({
                    value: bucket,
                    label: AGEING_BUCKET_LABELS[bucket],
                  })),
                ],
                onChange: (bucket) => update({ bucket }),
              },
              {
                key: "match",
                label: "Match",
                value: state.filters.match ?? "",
                options: [
                  { value: "", label: "Any match" },
                  ...BILL_MATCH_STATUSES.map((status) => ({
                    value: status,
                    label: MATCH_STATUS[status].label,
                  })),
                ],
                onChange: (match) => update({ match }),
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
              <span className="font-mono font-medium">{row.goodsReceipt.number}</span>
              <Money value={paisa(row.openPaisa)} />
            </div>
            <span className="text-sm">{row.supplier.name}</span>
            <span className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
              <span>
                due {formatDate(row.dueDate)}
                {row.daysOverdue > 0 ? ` · ${row.daysOverdue} days overdue` : ""}
              </span>
              <MatchCell match={row.match} />
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={ReceiptText}
            title={screen.filtered ? "No bills match" : "No open bills"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Posted goods receipts that are not fully paid appear here."
            }
          />
        }
      />
    </>
  );
}

const invoiceColumns: ColumnDef<SupplierInvoiceDto>[] = [
  {
    id: "invoiceNo",
    header: "Invoice",
    cell: ({ row }) => (
      <Link href={invoiceRoute(row.original.id)} className="flex min-w-28 flex-col hover:underline">
        <span className="font-mono font-medium">{row.original.invoiceNo}</span>
        <span className="text-xs text-muted-foreground">
          {formatDate(row.original.invoiceDate)}
        </span>
      </Link>
    ),
    meta: { label: "Invoice", sortField: "invoiceDate", csv: (row) => row.invoiceNo },
  },
  {
    id: "supplier",
    header: "Supplier",
    cell: ({ row }) => row.original.supplier.name,
    meta: { label: "Supplier", csv: (row) => row.supplier.name },
  },
  {
    id: "receipt",
    header: "Receipt",
    cell: ({ row }) => (
      <span className="font-mono text-sm">{row.original.goodsReceipt.number}</span>
    ),
    meta: { label: "Receipt", lowPriority: true, csv: (row) => row.goodsReceipt.number },
  },
  {
    id: "total",
    header: "Total",
    cell: ({ row }) => <Money value={paisa(row.original.totalPaisa)} />,
    meta: { label: "Total", align: "right", csv: (row) => row.totalPaisa / 100 },
  },
  {
    id: "difference",
    header: "Against receipt",
    cell: ({ row }) =>
      row.original.differencePaisa === 0 ? (
        <span className="text-muted-foreground">Same</span>
      ) : (
        <Money value={paisa(row.original.differencePaisa)} className="text-destructive-strong" />
      ),
    meta: {
      label: "Against receipt",
      align: "right",
      csv: (row) => row.differencePaisa / 100,
    },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => (
      <span className="flex flex-col items-start gap-1">
        <InvoiceStatusBadge status={row.original.status} />
        <span className="text-xs text-muted-foreground">
          {INVOICE_SOURCE_LABELS[row.original.source]}
        </span>
      </span>
    ),
    meta: { label: "Status", csv: (row) => row.status },
  },
];

/** SUP-17: the invoices suppliers sent through the portal and those keyed from paper. */
export function SupplierInvoicesList() {
  const router = useRouter();
  const screen = useListScreen<SupplierInvoiceDto>({
    screen: "purchasing.supplier-invoices",
    path: "/supplier-invoices",
    queryKey: (query) => keys.invoices(query),
    sort: "-invoiceDate",
    filters: { status: "submitted" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Supplier invoices"
        description="Invoices sent by suppliers through the portal wait here to be accepted or disputed against what was received."
      />
      <DataTable
        {...screen.tableProps}
        columns={invoiceColumns}
        getRowId={(row) => row.id}
        onOpen={(row) => router.push(invoiceRoute(row.id))}
        caption="Supplier invoices"
        exportName="supplier-invoices"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "",
                options: [
                  { value: "", label: "Any status" },
                  ...SUPPLIER_INVOICE_STATUSES.map((status) => ({
                    value: status,
                    label: INVOICE_STATUS[status].label,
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
              <span className="font-mono font-medium">{row.invoiceNo}</span>
              <InvoiceStatusBadge status={row.status} />
            </div>
            <span className="text-sm">{row.supplier.name}</span>
            <span className="flex flex-wrap justify-between gap-x-2 text-sm text-muted-foreground">
              <span>
                {formatDate(row.invoiceDate)} · {row.goodsReceipt.number}
              </span>
              <Money value={paisa(row.totalPaisa)} className="text-foreground" />
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={FileText}
            title={screen.filtered ? "No invoices match" : "No supplier invoices"}
            description={
              screen.filtered
                ? "Try another status or clear the filter."
                : "Invoices sent through the supplier portal appear here."
            }
          />
        }
      />
    </>
  );
}

function downloadInvoiceFile(invoice: SupplierInvoiceDto) {
  api
    .download(`/supplier-invoices/${invoice.id}/file`, `invoice-${invoice.invoiceNo}`)
    .then(({ blob, fileName }) => saveBlob(fileName, blob))
    .catch((failure: unknown) => toast.error(errorMessage(failure)));
}

/** One supplier invoice: its figures against the receipt; accepted or disputed. */
export function SupplierInvoicePage({ id }: { id: string }) {
  const holdActions = useLegalHoldActions();
  const { can } = useSession();
  const [deciding, setDeciding] = useState<"accept" | "dispute" | null>(null);
  const invoice = useQuery({
    queryKey: keys.invoice(id),
    queryFn: () => api.get<SupplierInvoiceDto>(`/supplier-invoices/${id}`),
  });
  const crumbs = [{ label: "Supplier invoices", href: "/purchasing/invoices" }];
  if (invoice.isPending || invoice.isError)
    return (
      <>
        <PageHeader title="Supplier invoice" breadcrumbs={crumbs} />
        {invoice.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={invoice.error} onRetry={() => void invoice.refetch()} />
        )}
      </>
    );
  const data = invoice.data;
  // A disputed invoice can still be accepted, e.g. once the difference is explained.
  const decide =
    (data.status === "submitted" || data.status === "disputed") && can("supplier_payment.create");
  return (
    <>
      <DocumentPage
        title={<span className="font-mono">{data.invoiceNo}</span>}
        breadcrumbs={[...crumbs, { label: data.invoiceNo }]}
        status={
          <span className="flex flex-wrap items-center gap-2">
            <InvoiceStatusBadge status={data.status} />
            <LegalHoldBadge subjectType="document" subjectId={data.id} />
          </span>
        }
        facts={[
          {
            label: "Supplier",
            value: (
              <Link href={`/suppliers/${data.supplier.id}`} className="hover:underline">
                {data.supplier.name}
              </Link>
            ),
          },
          {
            label: "Receipt",
            value: (
              <Link
                href={`/purchasing/receipts/${data.goodsReceipt.id}`}
                className="font-mono hover:underline"
              >
                {data.goodsReceipt.number}
              </Link>
            ),
          },
          { label: "Invoice date", value: formatDate(data.invoiceDate) },
          { label: "Mushak-6.3", value: data.mushakNo ?? "—" },
          {
            label: "Came",
            value:
              data.source === "edi" ? (
                <EdiSourceLink
                  entityId={data.id}
                  query={{ supplierId: data.supplier.id, documentType: "invoice" }}
                  fallback={INVOICE_SOURCE_LABELS.edi}
                />
              ) : (
                INVOICE_SOURCE_LABELS[data.source]
              ),
          },
        ]}
        primaryAction={
          decide ? (
            <Button onClick={() => setDeciding("accept")}>
              <CheckCircle2 aria-hidden />
              Accept
            </Button>
          ) : undefined
        }
        actions={[
          ...[
            ...(decide && data.status === "submitted"
              ? [
                  {
                    label: "Dispute",
                    icon: MessageSquareWarning,
                    onSelect: () => setDeciding("dispute"),
                  },
                ]
              : []),
            ...(data.fileId
              ? [
                  {
                    label: "Download the scan",
                    icon: Download,
                    onSelect: () => downloadInvoiceFile(data),
                  },
                ]
              : []),
          ],
          ...holdActions({
            subjectType: "document",
            documentType: "supplier_invoice",
            subject: { id: data.id, label: `${data.invoiceNo} · ${data.supplier.name}` },
          }),
        ]}
        tabs={[
          {
            value: "invoice",
            label: "Invoice",
            content: (
              <div className="flex max-w-xl flex-col gap-3">
                <InvoiceFacts invoice={data} />
                {data.note ? (
                  <p className="text-sm">
                    <span className="text-muted-foreground">Supplier&apos;s note:</span> {data.note}
                  </p>
                ) : null}
                {data.decidedAt ? (
                  <p className="text-sm text-muted-foreground">
                    {INVOICE_STATUS[data.status].label} {formatDateTime(data.decidedAt)}
                    {data.decidedBy ? ` by ${data.decidedBy.name}` : ""}
                    {data.decisionNote ? `: ${data.decisionNote}` : ""}
                  </p>
                ) : null}
                <p className="text-sm text-muted-foreground">
                  Received {formatDateTime(data.createdAt)}
                </p>
              </div>
            ),
          },
        ]}
        timeline={{ entityType: "supplier_invoice", entityId: data.id }}
      />
      <Dialog
        open={deciding !== null}
        onOpenChange={(open) => (open ? undefined : setDeciding(null))}
      >
        <DialogContent>
          {deciding ? (
            <DecideForm invoice={data} decision={deciding} onDone={() => setDeciding(null)} />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function DecideForm({
  invoice,
  decision,
  onDone,
}: {
  invoice: SupplierInvoiceDto;
  decision: "accept" | "dispute";
  onDone: () => void;
}) {
  const mutation = useBillsMutation<SupplierInvoiceDto>();
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (decision === "dispute" && note.trim() === "")
          return setProblem("Say what is wrong with the invoice");
        setProblem(null);
        mutation.mutate(
          () =>
            api.post<SupplierInvoiceDto>(`/supplier-invoices/${invoice.id}/decide`, {
              decision,
              note: note.trim() || null,
            }),
          {
            onSuccess: () => {
              toast.success(
                decision === "accept"
                  ? `Invoice ${invoice.invoiceNo} accepted`
                  : `Invoice ${invoice.invoiceNo} disputed`,
              );
              onDone();
            },
            onError: (failure) => setProblem(errorMessage(failure)),
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>
          {decision === "accept" ? "Accept this invoice?" : "Dispute this invoice"}
        </DialogTitle>
        <DialogDescription>
          {decision === "accept"
            ? "It becomes the bill the supplier is paid against."
            : "The supplier sees your note in the portal and can send a corrected invoice."}
        </DialogDescription>
      </DialogHeader>
      {invoice.differencePaisa !== 0 ? (
        <p className="rounded-md border border-warning/50 bg-warning-soft p-3 text-sm">
          It differs from the receipt by <Money value={paisa(invoice.differencePaisa)} />.
        </p>
      ) : null}
      <Field
        id="invoice-decision-note"
        label={decision === "accept" ? "Note" : "What is wrong"}
        required={decision === "dispute"}
        hint={decision === "accept" ? "Optional" : undefined}
      >
        <Textarea
          id="invoice-decision-note"
          rows={3}
          maxLength={500}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      <FormError message={problem} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button
          type="submit"
          variant={decision === "dispute" ? "destructive" : "default"}
          disabled={mutation.isPending}
          aria-busy={mutation.isPending}
        >
          {decision === "accept" ? "Accept" : "Dispute"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** SUP-07/17 on a goods receipt: what became of the delivery and the supplier's invoice for it. */
export function ReceiptBillPanel({ receipt }: { receipt: GoodsReceiptDto }) {
  const { can } = useSession();
  const queryClient = useQueryClient();
  const [keying, setKeying] = useState(false);
  const posted = receipt.status === "posted";
  const outcome = useQuery({
    queryKey: keys.outcome(receipt.id),
    queryFn: () => api.get<ReceivingOutcomeDto>(`/supplier-bills/receipts/${receipt.id}/outcome`),
    enabled: posted,
  });
  const invoices = useQuery({
    queryKey: keys.invoices({ goodsReceiptId: receipt.id }),
    queryFn: () =>
      api.list<SupplierInvoiceDto>("/supplier-invoices", {
        query: { goodsReceiptId: receipt.id, pageSize: 20 },
      }),
    enabled: posted,
  });
  if (!posted)
    return (
      <EmptyState
        icon={ReceiptText}
        title="Not posted yet"
        description="The outcome and the supplier's invoice are shown once the receipt is posted."
      />
    );
  const live = (invoices.data?.data ?? []).some((invoice) => invoice.status !== "withdrawn");
  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-3" aria-labelledby="receipt-invoice-title">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="receipt-invoice-title" className="text-base font-semibold">
            Supplier&apos;s invoice
          </h2>
          {!live && can("supplier_payment.create") && receipt.totalPaisa != null ? (
            <Button variant="outline" size="sm" onClick={() => setKeying(true)}>
              <Plus aria-hidden />
              Key the paper invoice
            </Button>
          ) : null}
        </div>
        {invoices.isPending ? (
          <PageSkeleton rows={1} />
        ) : invoices.isError ? (
          <ErrorState error={invoices.error} onRetry={() => void invoices.refetch()} />
        ) : invoices.data.data.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No invoice yet; the supplier sends it from the portal, or key the paper one.
          </p>
        ) : (
          <ul
            className="flex flex-col divide-y rounded-lg border"
            aria-label="Invoices for this receipt"
          >
            {invoices.data.data.map((invoice) => (
              <li key={invoice.id}>
                <Link
                  href={invoiceRoute(invoice.id)}
                  className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm hover:bg-accent"
                >
                  <span className="flex flex-col">
                    <span className="font-mono font-medium">{invoice.invoiceNo}</span>
                    <span className="text-xs text-muted-foreground">
                      {formatDate(invoice.invoiceDate)} · {INVOICE_SOURCE_PHRASES[invoice.source]}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    <Money value={paisa(invoice.totalPaisa)} />
                    <InvoiceStatusBadge status={invoice.status} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="flex flex-col gap-3" aria-labelledby="receipt-outcome-title">
        <h2 id="receipt-outcome-title" className="text-base font-semibold">
          What was received
        </h2>
        {outcome.isPending ? (
          <PageSkeleton rows={2} />
        ) : outcome.isError ? (
          <ErrorState error={outcome.error} onRetry={() => void outcome.refetch()} />
        ) : (
          <ReceivingOutcomeCard outcome={outcome.data} />
        )}
      </section>
      <Dialog open={keying} onOpenChange={setKeying}>
        <DialogContent className="sm:max-w-lg">
          {keying && receipt.number ? (
            <InvoiceForm
              receipt={{
                id: receipt.id,
                number: receipt.number,
                totalPaisa: receipt.totalPaisa ?? 0,
              }}
              title="Key the supplier's paper invoice"
              description="Recorded as accepted: it is the bill the supplier is paid against."
              allowFile
              send={async (body) => {
                try {
                  await api.post<SupplierInvoiceDto>("/supplier-invoices", body);
                } catch (failure) {
                  if (failure instanceof ApiError && failure.rule === "SUPPLIER_INVOICE_STATE")
                    throw new Error("This receipt already has an invoice");
                  throw failure;
                }
                toast.success("Invoice recorded");
                await queryClient.invalidateQueries({ queryKey: keys.all });
              }}
              onDone={() => setKeying(false)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
