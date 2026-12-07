"use client";

import {
  milliQty,
  paisa,
  type FiscalReceiptDetailDto,
  type FiscalReceiptDto,
} from "@supershop/shared";
import { RotateCw } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Money, Qty } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { formatDate, formatDateTime, formatPercent } from "@/lib/format";
import { useFiscalMutation, useFiscalReceipt } from "./api";
import {
  canRetry,
  DOC_TYPE_LABELS,
  docHref,
  FISCAL_DEVICES,
  FISCAL_RECEIPTS,
  MODE_SHORT_LABELS,
} from "./fiscal-model";
import { ReceiptStatusBadge } from "./receipts";

/** VAT-18/19 (D-187): one fiscal receipt — the signed document, its code, or why it failed. */

const crumbs = [
  { label: "VAT", href: "/vat" },
  { label: "Fiscal receipts", href: FISCAL_RECEIPTS },
];

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="break-words">{children}</dd>
    </div>
  );
}

function DocumentCard({ receipt }: { receipt: FiscalReceiptDetailDto }) {
  const doc = receipt.payload;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Document sent to the device</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Detail label="Seller">
            {doc.seller.name}
            <span className="block text-sm text-muted-foreground">
              BIN {doc.seller.bin ?? "—"} · Branch {doc.seller.branchCode}
            </span>
          </Detail>
          <Detail label="Buyer">
            {doc.buyer.name ?? "Walk-in customer"}
            {doc.buyer.bin ? (
              <span className="block text-sm text-muted-foreground">BIN {doc.buyer.bin}</span>
            ) : null}
          </Detail>
          <Detail label="Issued">
            {formatDateTime(doc.issuedAt)}
            <span className="block text-sm text-muted-foreground">
              Business day {formatDate(doc.businessDate)}
            </span>
          </Detail>
          {doc.refersTo ? <Detail label="Refers to invoice">{doc.refersTo}</Detail> : null}
        </dl>
        <ul aria-label="Lines" className="flex flex-col gap-3 md:hidden">
          {doc.lines.map((line, index) => (
            <li key={`${line.sku}-${index}`} className="flex flex-col gap-1 rounded-md border p-3">
              <span>{line.name}</span>
              <span className="font-mono text-xs text-muted-foreground">{line.sku}</span>
              <span className="flex flex-wrap justify-between gap-2 text-sm">
                <Qty value={milliQty(line.qtyMilli)} />
                <span>
                  Net <Money value={paisa(line.netPaisa)} />
                </span>
                <span>
                  VAT {formatPercent(line.vatRateBp)} <Money value={paisa(line.vatPaisa)} />
                </span>
              </span>
            </li>
          ))}
        </ul>
        <div className="hidden md:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Item</TableHead>
                <TableHead className="text-right">Qty</TableHead>
                <TableHead className="text-right">Net</TableHead>
                <TableHead className="text-right">VAT rate</TableHead>
                <TableHead className="text-right">VAT</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {doc.lines.map((line, index) => (
                <TableRow key={`${line.sku}-${index}`}>
                  <TableCell>
                    {line.name}
                    <span className="block font-mono text-xs text-muted-foreground">
                      {line.sku}
                    </span>
                  </TableCell>
                  <TableCell className="text-right">
                    <Qty value={milliQty(line.qtyMilli)} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Money value={paisa(line.netPaisa)} />
                  </TableCell>
                  <TableCell className="text-right">{formatPercent(line.vatRateBp)}</TableCell>
                  <TableCell className="text-right">
                    <Money value={paisa(line.vatPaisa)} />
                  </TableCell>
                </TableRow>
              ))}
              <TableRow className="font-medium">
                <TableCell colSpan={2}>Total</TableCell>
                <TableCell className="text-right">
                  <Money value={paisa(doc.netPaisa)} />
                </TableCell>
                <TableCell />
                <TableCell className="text-right">
                  <Money value={paisa(doc.vatPaisa)} />
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
        <dl className="grid grid-cols-3 gap-4 border-t pt-4">
          <Detail label="Net">
            <Money value={paisa(doc.netPaisa)} />
          </Detail>
          <Detail label="VAT">
            <Money value={paisa(doc.vatPaisa)} />
          </Detail>
          <Detail label="Total">
            <Money value={paisa(doc.totalPaisa)} className="font-semibold" />
          </Detail>
        </dl>
      </CardContent>
    </Card>
  );
}

export function FiscalReceiptPage({ id }: { id: string }) {
  const { can } = useSession();
  const receipt = useFiscalReceipt(id);
  const retry = useFiscalMutation<FiscalReceiptDto>();
  const [retrying, setRetrying] = useState(false);
  if (!receipt.data)
    return (
      <>
        <PageHeader title="Fiscal receipt" breadcrumbs={crumbs} />
        {receipt.isPending ? (
          <PageSkeleton rows={6} />
        ) : (
          <ErrorState error={receipt.error} onRetry={() => void receipt.refetch()} />
        )}
      </>
    );
  const current = receipt.data;
  const manage = can("fiscal_device.manage");
  return (
    <>
      <PageHeader
        title={`${DOC_TYPE_LABELS[current.docType]} ${current.docNo}`}
        description={`Sent to ${current.device.name} (${MODE_SHORT_LABELS[current.device.mode]})`}
        breadcrumbs={[...crumbs, { label: current.docNo }]}
        meta={<ReceiptStatusBadge status={current.status} />}
        primaryAction={
          manage && canRetry(current) ? (
            <Button onClick={() => setRetrying(true)}>
              <RotateCw aria-hidden />
              Retry now
            </Button>
          ) : null
        }
      />
      <div className="flex flex-col gap-4">
        {current.status === "failed" ? (
          <Alert tone="destructive" title="The device could not sign this document">
            {current.lastError ?? "No reason was given."} Fix the device, then retry.
          </Alert>
        ) : current.status === "queued" ? (
          <Alert tone="warning" title="Waiting for the device">
            {current.nextAttemptAt
              ? `Next try ${formatDateTime(current.nextAttemptAt)}.`
              : "It is sent as soon as the device asks for work."}
            {current.lastError ? ` Last error: ${current.lastError}` : ""}
          </Alert>
        ) : null}
        <Card>
          <CardHeader>
            <CardTitle>Fiscal status</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Detail label="Approval code">
                {current.approvalCode ? (
                  <span className="font-mono break-all">{current.approvalCode}</span>
                ) : (
                  "Not signed yet"
                )}
              </Detail>
              <Detail label="Device reference">
                {current.deviceRef ? (
                  <span className="font-mono break-all">{current.deviceRef}</span>
                ) : (
                  "—"
                )}
              </Detail>
              <Detail label="Signed">
                {current.signedAt ? formatDateTime(current.signedAt) : "—"}
              </Detail>
              <Detail label="Document">
                <Link href={docHref(current)} className="font-mono underline">
                  {current.docNo}
                </Link>
              </Detail>
              <Detail label="Device">
                {manage ? (
                  <Link href={`${FISCAL_DEVICES}/${current.device.id}`} className="underline">
                    {current.device.name}
                  </Link>
                ) : (
                  current.device.name
                )}
              </Detail>
              <Detail label="Tries">{current.attempts}</Detail>
              <Detail label="Sent">{formatDateTime(current.createdAt)}</Detail>
              <Detail label="Document hash (SHA-256)">
                <span className="font-mono text-xs break-all">{current.payloadHash}</span>
              </Detail>
            </dl>
          </CardContent>
        </Card>
        <DocumentCard receipt={current} />
        {current.signedPayload ? (
          <Card>
            <CardHeader>
              <CardTitle>Signature returned by the device</CardTitle>
            </CardHeader>
            <CardContent>
              <pre
                aria-label="Signature returned by the device"
                className="max-h-64 overflow-auto rounded-md bg-muted p-3 font-mono text-xs break-all whitespace-pre-wrap"
              >
                {current.signedPayload}
              </pre>
            </CardContent>
          </Card>
        ) : null}
      </div>
      <ConfirmDialog
        open={retrying}
        onOpenChange={setRetrying}
        title={`Retry ${current.docNo}?`}
        description="The document goes back to its device now. A server-signed device signs it at once."
        confirmLabel="Retry now"
        requireReason
        pending={retry.isPending}
        onConfirm={(reason) => {
          retry.mutate(
            { method: "post", path: `/fiscal/receipts/${current.id}/retry`, body: { reason } },
            {
              onSuccess: (result) => {
                toast.success(
                  result.status === "signed"
                    ? `${current.docNo} signed`
                    : `${current.docNo} queued again`,
                );
                setRetrying(false);
              },
              onError: (caught) => toast.error(errorMessage(caught)),
            },
          );
        }}
      />
    </>
  );
}
