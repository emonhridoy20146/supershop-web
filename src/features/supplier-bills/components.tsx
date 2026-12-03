"use client";

import {
  AGEING_BUCKET_LABELS,
  AGEING_BUCKETS,
  BILL_MATCH_ISSUE_LABELS,
  formatQty,
  milliQty,
  paisa,
  uuidv7,
  type BillMatchStatus,
  type FileDto,
  type Paisa,
  type ReceivingOutcomeDto,
  type SubmitSupplierInvoiceBody,
  type SupplierAgeingDto,
  type SupplierBillDto,
  type SupplierInvoiceDto,
  type SupplierInvoiceStatus,
} from "@supershop/shared";
import { FileUp } from "lucide-react";
import { useState } from "react";
import { Field, FormError } from "@/components/form/field";
import { ImageUploadButton } from "@/components/image-upload";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { errorMessage } from "@/features/settings/common";
import { ApiError } from "@/lib/api";
import { formatDate } from "@/lib/format";
import {
  INVOICE_STATUS,
  invoiceDifference,
  invoiceTotal,
  MATCH_STATUS,
  MUSHAK_REASONS,
  MUSHAK_STATUS,
  outcomeNotes,
} from "./model";

export function InvoiceStatusBadge({ status }: { status: SupplierInvoiceStatus }) {
  return <Badge tone={INVOICE_STATUS[status].tone}>{INVOICE_STATUS[status].label}</Badge>;
}

export function MatchBadge({ status }: { status: BillMatchStatus }) {
  return <Badge tone={MATCH_STATUS[status].tone}>{MATCH_STATUS[status].label}</Badge>;
}

/** SUP-08: the bill's match status with what is wrong, when anything is. */
export function MatchCell({ match }: { match: SupplierBillDto["match"] }) {
  const issues = match.issues.filter((issue) => issue !== "invoice_missing");
  return (
    <span className="flex min-w-32 flex-col items-start gap-1">
      <MatchBadge status={match.status} />
      {match.status === "variance" && issues.length > 0 ? (
        <span className="text-xs text-muted-foreground">
          {issues.map((issue) => BILL_MATCH_ISSUE_LABELS[issue]).join("; ")}
        </span>
      ) : null}
    </span>
  );
}

/** When the supplier can expect the money, or why it waits. */
export function ExpectedPayment({ bill }: { bill: SupplierBillDto }) {
  if (bill.openPaisa <= 0) return <span className="text-muted-foreground">Paid</span>;
  if (bill.expectedPaymentDate === null)
    return <span className="text-destructive-strong">On hold until the match is resolved</span>;
  return (
    <span className="flex flex-col">
      <span className="tabular-nums">{formatDate(bill.expectedPaymentDate)}</span>
      {bill.scheduled ? (
        <span className="text-xs text-muted-foreground">in batch {bill.scheduled.batchNumber}</span>
      ) : null}
    </span>
  );
}

/** SUP-08: what is open by how far past its due date. */
export function AgeingCards({ ageing }: { ageing: SupplierAgeingDto }) {
  return (
    <section aria-label="Ageing" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
      {AGEING_BUCKETS.map((bucket) => (
        <div key={bucket} className="rounded-lg border bg-card p-3">
          <p className="text-xs text-muted-foreground">{AGEING_BUCKET_LABELS[bucket]}</p>
          <Money value={paisa(ageing.buckets[bucket].openPaisa)} className="font-semibold" />
          <p className="text-xs text-muted-foreground">
            {ageing.buckets[bucket].count} bill{ageing.buckets[bucket].count === 1 ? "" : "s"}
          </p>
        </div>
      ))}
      <div className="rounded-lg border bg-card p-3">
        <p className="text-xs text-muted-foreground">Open in all</p>
        <Money value={paisa(ageing.openPaisa)} className="font-semibold" />
      </div>
    </section>
  );
}

/** SUP-07: what became of each line of a receipt, and whether the Mushak-6.3 was taken. */
export function ReceivingOutcomeCard({ outcome }: { outcome: ReceivingOutcomeDto }) {
  const mushak = MUSHAK_STATUS[outcome.mushak.status];
  return (
    <section aria-label="Receiving outcome" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge tone={mushak.tone}>{mushak.label}</Badge>
        {outcome.mushak.mushakNo ? (
          <span className="font-mono text-xs">{outcome.mushak.mushakNo}</span>
        ) : null}
        {outcome.mushak.reason ? (
          <span className="text-muted-foreground">{MUSHAK_REASONS[outcome.mushak.reason]}</span>
        ) : null}
      </div>
      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <caption className="sr-only">Receiving outcome</caption>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Item</TableHead>
              <TableHead className="text-right">Ordered</TableHead>
              <TableHead className="text-right">Delivered</TableHead>
              <TableHead className="text-right">Accepted</TableHead>
              <TableHead>Not accepted</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {outcome.lines.map((line) => {
              const qty = (value: number) =>
                `${formatQty(milliQty(value))}${line.unitCode ? ` ${line.unitCode}` : ""}`;
              const notes = outcomeNotes(line, qty);
              return (
                <TableRow key={line.lineNo}>
                  <TableCell>
                    <span className="flex min-w-36 flex-col">
                      <span className="font-medium">{line.productName}</span>
                      <span className="font-mono text-xs text-muted-foreground">{line.sku}</span>
                    </span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {line.orderedQtyMilli === null ? "—" : qty(line.orderedQtyMilli)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {qty(line.receivedQtyMilli)}
                    {line.freeQtyMilli > 0 ? (
                      <span className="block text-xs text-muted-foreground">
                        + {qty(line.freeQtyMilli)} free
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {qty(line.acceptedQtyMilli)}
                  </TableCell>
                  <TableCell>
                    {notes.length === 0 ? (
                      <span className="text-muted-foreground">—</span>
                    ) : (
                      <span className="flex min-w-40 flex-col text-xs">
                        {notes.map((note) => (
                          <span key={note}>{note}</span>
                        ))}
                        {line.qualityReasons.length > 0 ? (
                          <span className="text-muted-foreground">
                            {line.qualityReasons.join("; ")}
                          </span>
                        ) : null}
                      </span>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}

/** One invoice's figures against its receipt. */
export function InvoiceFacts({ invoice }: { invoice: SupplierInvoiceDto }) {
  return (
    <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 rounded-md border p-3 text-sm">
      <dt className="text-muted-foreground">Before VAT</dt>
      <dd className="text-right">
        <Money value={paisa(invoice.subtotalPaisa)} />
      </dd>
      <dt className="text-muted-foreground">VAT</dt>
      <dd className="text-right">
        <Money value={paisa(invoice.vatPaisa)} />
      </dd>
      <dt className="font-semibold">Invoice total</dt>
      <dd className="text-right font-semibold">
        <Money value={paisa(invoice.totalPaisa)} />
      </dd>
      <dt className="text-muted-foreground">Receipt {invoice.goodsReceipt.number}</dt>
      <dd className="text-right">
        <Money value={paisa(invoice.goodsReceipt.totalPaisa)} />
      </dd>
      <dt className="text-muted-foreground">Difference</dt>
      <dd
        className={
          invoice.differencePaisa === 0 ? "text-right" : "text-right text-destructive-strong"
        }
      >
        <Money value={paisa(invoice.differencePaisa)} />
      </dd>
    </dl>
  );
}

/**
 * SUP-17: the supplier's invoice for one posted receipt — sent from the portal, or keyed from
 * paper in the back office. `send` posts it; the form checks it against the receipt as it is typed.
 */
export function InvoiceForm({
  receipt,
  title,
  description,
  allowFile,
  send,
  onDone,
}: {
  receipt: { readonly id: string; readonly number: string; readonly totalPaisa: number };
  title: string;
  description: string;
  allowFile: boolean;
  send: (body: SubmitSupplierInvoiceBody) => Promise<unknown>;
  onDone: () => void;
}) {
  const [id] = useState(uuidv7);
  const [invoiceNo, setInvoiceNo] = useState("");
  const [invoiceDate, setInvoiceDate] = useState("");
  const [subtotal, setSubtotal] = useState<Paisa | null>(null);
  const [vat, setVat] = useState<Paisa | null>(paisa(0));
  const [mushakNo, setMushakNo] = useState("");
  const [file, setFile] = useState<FileDto | null>(null);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const total = invoiceTotal(subtotal, vat);
  const difference = invoiceDifference(total, receipt.totalPaisa);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (invoiceNo.trim() === "") return setProblem("Enter the invoice number");
        if (!invoiceDate) return setProblem("Enter the invoice date");
        if (subtotal === null) return setProblem("Enter the amount before VAT");
        if (vat === null) return setProblem("Enter the VAT, or 0");
        setProblem(null);
        setPending(true);
        send({
          id,
          goodsReceiptId: receipt.id,
          invoiceNo: invoiceNo.trim(),
          invoiceDate,
          subtotalPaisa: subtotal,
          vatPaisa: vat,
          mushakNo: mushakNo.trim() || null,
          fileId: file?.id ?? null,
          note: note.trim() || null,
        })
          .then(onDone)
          .catch((failure: unknown) => {
            const duplicate =
              failure instanceof ApiError &&
              failure.fieldErrors.some((issue) => issue.path === "invoiceNo");
            setProblem(
              duplicate
                ? "That invoice number is already used for another bill"
                : errorMessage(failure),
            );
          })
          .finally(() => setPending(false));
      }}
    >
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="invoice-no" label="Invoice number" required>
          <Input
            id="invoice-no"
            value={invoiceNo}
            maxLength={40}
            onChange={(event) => setInvoiceNo(event.target.value)}
          />
        </Field>
        <Field id="invoice-date" label="Invoice date" required>
          <Input
            id="invoice-date"
            type="date"
            value={invoiceDate}
            onChange={(event) => setInvoiceDate(event.target.value)}
          />
        </Field>
        <Field id="invoice-subtotal" label="Amount before VAT" required>
          <MoneyInput id="invoice-subtotal" value={subtotal} onChange={setSubtotal} />
        </Field>
        <Field id="invoice-vat" label="VAT" required>
          <MoneyInput id="invoice-vat" value={vat} onChange={setVat} />
        </Field>
        <Field id="invoice-mushak" label="Mushak-6.3 number" hint="When VAT-registered">
          <Input
            id="invoice-mushak"
            value={mushakNo}
            maxLength={40}
            onChange={(event) => setMushakNo(event.target.value)}
          />
        </Field>
      </div>
      {allowFile ? (
        <div className="flex flex-wrap items-center gap-3">
          <ImageUploadButton purpose="supplier_document" onUploaded={setFile}>
            <FileUp aria-hidden />
            {file ? "Choose another scan" : "Attach a scan"}
          </ImageUploadButton>
          <span className="text-sm text-muted-foreground">
            {file ? "Scan attached" : "Optional: a PDF or a photo of the invoice"}
          </span>
        </div>
      ) : null}
      <Field id="invoice-note" label="Note" hint="Optional">
        <Textarea
          id="invoice-note"
          rows={2}
          maxLength={500}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      <section aria-label="Against the receipt" className="rounded-md border p-3 text-sm">
        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
          <dt className="text-muted-foreground">Receipt {receipt.number}</dt>
          <dd className="text-right">
            <Money value={paisa(receipt.totalPaisa)} />
          </dd>
          <dt className="text-muted-foreground">Invoice total</dt>
          <dd className="text-right">{total === null ? "—" : <Money value={total} />}</dd>
          <dt className="font-semibold">Difference</dt>
          <dd
            className={
              difference === null || difference === 0
                ? "text-right font-semibold"
                : "text-right font-semibold text-destructive-strong"
            }
          >
            {difference === null ? "—" : <Money value={difference} />}
          </dd>
        </dl>
      </section>
      <FormError message={problem} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending} aria-busy={pending}>
          {pending ? "Sending…" : "Send invoice"}
        </Button>
      </DialogFooter>
    </form>
  );
}
