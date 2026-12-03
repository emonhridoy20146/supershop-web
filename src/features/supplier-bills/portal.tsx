"use client";

import {
  AGEING_BUCKET_LABELS,
  AGEING_BUCKETS,
  BILL_MATCH_STATUSES,
  paisa,
  type PortalGoodsReceiptDto,
  type ReceivingOutcomeDto,
  type SupplierAgeingDto,
  type SupplierBillDto,
  type SupplierInvoiceDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FileText, Send, Undo2, Wallet } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Field } from "@/components/form/field";
import { Money } from "@/components/money";
import { ErrorState, PageSkeleton } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import {
  NO_BRANCH,
  portalKeys,
  usePortalDocument,
  usePortalList,
} from "@/features/supplier-portal/api";
import { PortalList, Title } from "@/features/supplier-portal/pages";
import { usePortalCan } from "@/features/supplier-portal/shell";
import { api, ApiError } from "@/lib/api";
import { saveBlob } from "@/lib/download";
import { formatDate } from "@/lib/format";
import {
  AgeingCards,
  ExpectedPayment,
  InvoiceFacts,
  InvoiceForm,
  InvoiceStatusBadge,
  MatchCell,
  ReceivingOutcomeCard,
} from "./components";
import { MATCH_STATUS } from "./model";

/** SUP-08: the supplier's open bills — matched or not, how overdue, and when they will be paid. */
export function PortalDue() {
  const [page, setPage] = useState(1);
  const [bucket, setBucket] = useState("");
  const [match, setMatch] = useState("");
  const ageing = useQuery({
    queryKey: [...portalKeys.all, "ageing"],
    queryFn: () => api.get<SupplierAgeingDto>("/supplier-portal/bills/ageing", NO_BRANCH),
  });
  const query = usePortalList<SupplierBillDto>("bills", {
    page,
    open: "true",
    bucket: bucket || undefined,
    match: match || undefined,
  });
  return (
    <>
      <Title
        title="Due to you"
        description="Your open bills: whether each matches the order and your invoice, how far past its credit term it is, and when the shop expects to pay it."
      />
      {ageing.isPending ? (
        <PageSkeleton rows={1} />
      ) : ageing.isError ? (
        <ErrorState error={ageing.error} onRetry={() => void ageing.refetch()} />
      ) : (
        <AgeingCards ageing={ageing.data} />
      )}
      <div className="grid gap-3 sm:max-w-xl sm:grid-cols-2">
        <Field id="due-bucket" label="Age">
          <SelectControl
            id="due-bucket"
            value={bucket}
            onChange={(value) => {
              setBucket(value);
              setPage(1);
            }}
            placeholder="Any age"
            noneLabel="Any age"
            options={AGEING_BUCKETS.map((value) => ({
              value,
              label: AGEING_BUCKET_LABELS[value],
            }))}
          />
        </Field>
        <Field id="due-match" label="Match">
          <SelectControl
            id="due-match"
            value={match}
            onChange={(value) => {
              setMatch(value);
              setPage(1);
            }}
            placeholder="Any match"
            noneLabel="Any match"
            options={BILL_MATCH_STATUSES.map((value) => ({
              value,
              label: MATCH_STATUS[value].label,
            }))}
          />
        </Field>
      </div>
      <PortalList
        caption="Open bills"
        query={query}
        page={page}
        onPage={setPage}
        href={(row) => `/supplier/bills/${row.goodsReceipt.id}`}
        columns={[
          {
            header: "Bill",
            cell: (row) => <span className="font-mono">{row.goodsReceipt.number}</span>,
          },
          { header: "Branch", cell: (row) => row.branch.name },
          {
            header: "Due",
            cell: (row) => (
              <span className="flex flex-col">
                <span>{formatDate(row.dueDate)}</span>
                {row.daysOverdue > 0 ? (
                  <span className="text-xs text-destructive-strong">
                    {row.daysOverdue} days overdue
                  </span>
                ) : null}
              </span>
            ),
          },
          { header: "Open", align: "right", cell: (row) => <Money value={paisa(row.openPaisa)} /> },
          { header: "Match", cell: (row) => <MatchCell match={row.match} /> },
          { header: "Expected payment", cell: (row) => <ExpectedPayment bill={row} /> },
        ]}
        card={(row) => (
          <>
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono font-medium">{row.goodsReceipt.number}</span>
              <Money value={paisa(row.openPaisa)} className="font-semibold" />
            </div>
            <span className="text-sm text-muted-foreground">
              due {formatDate(row.dueDate)} · {row.branch.name}
            </span>
            <div className="flex flex-wrap items-start justify-between gap-2 text-sm">
              <MatchCell match={row.match} />
              <ExpectedPayment bill={row} />
            </div>
          </>
        )}
        empty={{
          icon: Wallet,
          title: "Nothing due",
          description: "Every bill is paid. Bills appear here once the shop receives your goods.",
        }}
      />
    </>
  );
}

/** SUP-17: the invoices the supplier has sent, and what the shop made of them. */
export function PortalInvoices() {
  const [page, setPage] = useState(1);
  const query = usePortalList<SupplierInvoiceDto>("invoices", { page });
  return (
    <>
      <Title
        title="Your invoices"
        description="Send an invoice from the bill it is for; the shop accepts it or tells you what is wrong."
      />
      <PortalList
        caption="Your invoices"
        query={query}
        page={page}
        onPage={setPage}
        href={(row) => `/supplier/bills/${row.goodsReceipt.id}`}
        columns={[
          { header: "Invoice", cell: (row) => <span className="font-mono">{row.invoiceNo}</span> },
          { header: "Date", cell: (row) => formatDate(row.invoiceDate) },
          {
            header: "For receipt",
            cell: (row) => <span className="font-mono">{row.goodsReceipt.number}</span>,
          },
          {
            header: "Total",
            align: "right",
            cell: (row) => <Money value={paisa(row.totalPaisa)} />,
          },
          { header: "Status", cell: (row) => <InvoiceStatusBadge status={row.status} /> },
        ]}
        card={(row) => (
          <>
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono font-medium">{row.invoiceNo}</span>
              <InvoiceStatusBadge status={row.status} />
            </div>
            <span className="flex flex-wrap justify-between gap-x-2 text-sm text-muted-foreground">
              <span>
                {formatDate(row.invoiceDate)} · {row.goodsReceipt.number}
              </span>
              <Money value={paisa(row.totalPaisa)} className="text-foreground" />
            </span>
          </>
        )}
        empty={{
          icon: FileText,
          title: "No invoices sent",
          description: "Open a bill and send your invoice for it.",
        }}
      />
    </>
  );
}

/**
 * On a bill in the portal: what became of the delivery (everyone), and the invoice for it — sent,
 * withdrawn and its outcome (accounts and the main user only).
 */
export function PortalBillExtras({ id }: { id: string }) {
  const bill = usePortalDocument<PortalGoodsReceiptDto>("goods-receipts", id);
  if (!bill.data) return null;
  return (
    <BillExtras
      receipt={{ id: bill.data.id, number: bill.data.number, totalPaisa: bill.data.totalPaisa }}
    />
  );
}

function BillExtras({
  receipt,
}: {
  receipt: { readonly id: string; readonly number: string; readonly totalPaisa: number };
}) {
  const can = usePortalCan();
  const finance = can("supplier_portal.finance");
  const queryClient = useQueryClient();
  const [sending, setSending] = useState(false);
  const [withdrawing, setWithdrawing] = useState<SupplierInvoiceDto | null>(null);
  const outcome = useQuery({
    queryKey: [...portalKeys.all, "outcome", receipt.id],
    queryFn: () =>
      api.get<ReceivingOutcomeDto>(
        `/supplier-portal/goods-receipts/${receipt.id}/outcome`,
        NO_BRANCH,
      ),
  });
  const invoices = useQuery({
    queryKey: [...portalKeys.all, "invoices-of", receipt.id],
    queryFn: () =>
      api.list<SupplierInvoiceDto>("/supplier-portal/invoices", {
        ...NO_BRANCH,
        query: { goodsReceiptId: receipt.id, pageSize: 20 },
      }),
    enabled: finance,
  });
  const withdraw = useMutation({
    mutationFn: (invoice: SupplierInvoiceDto) =>
      api.post(`/supplier-portal/invoices/${invoice.id}/withdraw`, {}, NO_BRANCH),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: portalKeys.all }),
  });
  // Only a withdrawn invoice makes room for a new one; a disputed one is withdrawn first.
  const live = (invoices.data?.data ?? []).find((invoice) => invoice.status !== "withdrawn");
  const download = (invoice: SupplierInvoiceDto) =>
    api
      .download(
        `/supplier-portal/invoices/${invoice.id}/file`,
        `invoice-${invoice.invoiceNo}`,
        NO_BRANCH,
      )
      .then(({ blob, fileName }) => saveBlob(fileName, blob))
      .catch((failure: unknown) => toast.error(errorMessage(failure)));
  return (
    <>
      {finance ? (
        <section className="flex flex-col gap-3" aria-labelledby="portal-invoice-title">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="portal-invoice-title" className="text-lg font-semibold">
              Your invoice
            </h2>
            {!live && invoices.isSuccess ? (
              <Button onClick={() => setSending(true)}>
                <Send aria-hidden />
                Send your invoice
              </Button>
            ) : null}
          </div>
          {invoices.isPending ? (
            <PageSkeleton rows={1} />
          ) : invoices.isError ? (
            <ErrorState error={invoices.error} onRetry={() => void invoices.refetch()} />
          ) : invoices.data.data.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No invoice sent for this bill yet. Until one is, the bill shows as &ldquo;no invoice
              yet&rdquo;.
            </p>
          ) : (
            <ul className="flex flex-col gap-3" aria-label="Invoices for this bill">
              {invoices.data.data.map((invoice) => (
                <li key={invoice.id} className="flex flex-col gap-2 rounded-lg border bg-card p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex flex-col">
                      <span className="font-mono font-medium">{invoice.invoiceNo}</span>
                      <span className="text-xs text-muted-foreground">
                        {formatDate(invoice.invoiceDate)}
                      </span>
                    </span>
                    <InvoiceStatusBadge status={invoice.status} />
                  </div>
                  <InvoiceFacts invoice={invoice} />
                  {invoice.decisionNote ? (
                    <p className="text-sm">
                      <span className="text-muted-foreground">The shop says:</span>{" "}
                      {invoice.decisionNote}
                    </p>
                  ) : null}
                  {invoice.status === "disputed" ? (
                    <p className="text-sm text-muted-foreground">
                      Withdraw it to send a corrected invoice.
                    </p>
                  ) : null}
                  <div className="flex flex-wrap gap-2">
                    {invoice.fileId ? (
                      <Button variant="outline" size="sm" onClick={() => void download(invoice)}>
                        <Download aria-hidden />
                        Your scan
                      </Button>
                    ) : null}
                    {invoice.status === "submitted" || invoice.status === "disputed" ? (
                      <Button variant="outline" size="sm" onClick={() => setWithdrawing(invoice)}>
                        <Undo2 aria-hidden />
                        Withdraw
                      </Button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
      <section className="flex flex-col gap-3" aria-labelledby="portal-outcome-title">
        <h2 id="portal-outcome-title" className="text-lg font-semibold">
          What the shop received
        </h2>
        {outcome.isPending ? (
          <PageSkeleton rows={2} />
        ) : outcome.isError ? (
          <ErrorState error={outcome.error} onRetry={() => void outcome.refetch()} />
        ) : (
          <ReceivingOutcomeCard outcome={outcome.data} />
        )}
      </section>
      <Dialog open={sending} onOpenChange={setSending}>
        <DialogContent className="sm:max-w-lg">
          {sending ? (
            <InvoiceForm
              receipt={receipt}
              title={`Your invoice for ${receipt.number}`}
              description="What you bill the shop for these goods. The shop checks it against what it received."
              allowFile
              send={async (body) => {
                try {
                  await api.post("/supplier-portal/invoices", body, NO_BRANCH);
                } catch (failure) {
                  if (failure instanceof ApiError && failure.rule === "SUPPLIER_INVOICE_STATE")
                    throw new Error("This bill already has an invoice waiting or accepted");
                  throw failure;
                }
                toast.success("Invoice sent");
                await queryClient.invalidateQueries({ queryKey: portalKeys.all });
              }}
              onDone={() => setSending(false)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={withdrawing !== null}
        onOpenChange={(open) => (open ? undefined : setWithdrawing(null))}
        title={`Withdraw invoice ${withdrawing?.invoiceNo ?? ""}?`}
        description="The shop no longer considers it; you can then send a corrected one."
        confirmLabel="Withdraw"
        destructive
        pending={withdraw.isPending}
        onConfirm={() => {
          if (!withdrawing) return;
          withdraw.mutate(withdrawing, {
            onSuccess: () => {
              toast.success("Invoice withdrawn");
              setWithdrawing(null);
            },
            onError: (failure) => toast.error(errorMessage(failure)),
          });
        }}
      />
    </>
  );
}
