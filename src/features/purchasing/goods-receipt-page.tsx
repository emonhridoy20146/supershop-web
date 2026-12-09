"use client";

import dynamic from "next/dynamic";
import {
  formatPercentBp,
  milliQty,
  paisa,
  type GoodsReceiptDto,
  type GoodsReceiptWarningDto,
} from "@supershop/shared";
import {
  FileText,
  Paperclip,
  Pencil,
  Printer,
  Send,
  ShieldCheck,
  FileWarning,
  Trash2,
  Truck,
  Undo2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DocumentPage } from "@/components/document-page";
import { Field } from "@/components/form/field";
import { ImageUploadButton } from "@/components/image-upload";
import { Money, Qty } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { ReceiptLandedCosts } from "@/features/finance/landed-costs";
import { itemName } from "@/features/inventory/item-name";
import { parseSerials, serialCountProblem } from "@/features/serials/model";
import { errorMessage } from "@/features/settings/common";
import { ApiError } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { usePurchasingMutation } from "./api";
import { LabelChecksPanel, useLabelChecks } from "./label-checks";
import { issueText, labelRefusalOf, labelSummary } from "./label-model";
import { orderNumber } from "./purchase-order-parts";
import { LegalHoldBadge } from "@/features/legal-holds/held-badge";
import { useLegalHoldActions } from "@/features/legal-holds/hold-link";
import { BIN_STATUS, ReceiptStatusBadge, receiptNumber, useReceipt } from "./goods-receipt-parts";

/** The bill tab brings the supplier-bill screens; it loads when opened (8.5). */
const ReceiptBillPanel = dynamic(
  async () => (await import("@/features/supplier-bills/staff")).ReceiptBillPanel,
);

function WarningDetail({ warning }: { warning: GoodsReceiptWarningDto }) {
  const amounts: { label: string; value: number | undefined }[] = [
    { label: "old cost", value: warning.oldCostPaisa },
    { label: "new cost", value: warning.newCostPaisa },
    { label: "order cost", value: warning.orderCostPaisa },
    { label: "bill cost", value: warning.billCostPaisa },
    { label: "price", value: warning.pricePaisa },
    { label: "MRP", value: warning.mrpPaisa },
    { label: "Mushak VAT", value: warning.mushakVatPaisa },
    { label: "lines' VAT", value: warning.linesVatPaisa },
  ];
  const shown = amounts.filter((entry) => entry.value !== undefined);
  return (
    <li>
      {warning.lineNo > 0 ? `Line ${warning.lineNo}: ` : ""}
      {warning.message}
      {shown.length > 0 ? (
        <span className="text-muted-foreground">
          {" "}
          (
          {shown.map((entry, index) => (
            <span key={entry.label}>
              {index > 0 ? ", " : ""}
              {entry.label} <Money value={paisa(entry.value ?? 0)} />
            </span>
          ))}
          {warning.changeBp !== undefined ? `, ${formatPercentBp(warning.changeBp)}` : ""})
        </span>
      ) : null}
    </li>
  );
}

function PostDialog({
  receipt,
  open,
  onOpenChange,
}: {
  receipt: GoodsReceiptDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const mutation = usePurchasingMutation();
  const [acknowledged, setAcknowledged] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [extra, setExtra] = useState<readonly GoodsReceiptWarningDto[] | null>(null);
  /** CAT-15: serial-tracked lines the server asked serials for, one per piece. */
  const [asked, setAsked] = useState<readonly { itemId: string; required: number }[]>([]);
  const [serialTexts, setSerialTexts] = useState<Record<string, string>>({});
  /** PUR-12: lines the server refused to post for their labels. */
  const [labelRefusal, setLabelRefusal] = useState<ReturnType<typeof labelRefusalOf>>(null);
  /** 7.X1: the supplier has no drug licence in force for the medicines on this receipt. */
  const [licenceRefused, setLicenceRefused] = useState(false);
  const warnings = extra ?? receipt.warnings;
  const serialProblems = Object.fromEntries(
    asked.flatMap((entry) => {
      const problem = serialCountProblem(
        parseSerials(serialTexts[entry.itemId] ?? ""),
        entry.required,
      );
      return problem ? [[entry.itemId, problem]] : [];
    }),
  );
  const close = (next: boolean) => {
    if (!next) {
      setAcknowledged(false);
      setError(null);
      setExtra(null);
      setAsked([]);
      setSerialTexts({});
      setLabelRefusal(null);
    }
    onOpenChange(next);
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-xl">
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (warnings.length > 0 && !acknowledged) {
              setError("Confirm the warnings to post");
              return;
            }
            if (Object.keys(serialProblems).length > 0) {
              setError("Scan the serial of every piece first");
              return;
            }
            mutation.mutate(
              {
                method: "post",
                path: `/goods-receipts/${receipt.id}/post`,
                body: {
                  acknowledgeWarnings: warnings.length > 0 && acknowledged,
                  serials: asked.map((entry) => ({
                    itemId: entry.itemId,
                    serialNos: parseSerials(serialTexts[entry.itemId] ?? ""),
                  })),
                },
              },
              {
                onSuccess: (result) => {
                  toast.success(`Receipt ${receiptNumber(result as GoodsReceiptDto)} posted`);
                  close(false);
                },
                onError: (failure) => {
                  // Costs may have moved since the draft was read: show the server's list.
                  if (
                    failure instanceof ApiError &&
                    failure.rule === "COST_WARNINGS_UNACKNOWLEDGED" &&
                    typeof failure.details === "object" &&
                    failure.details !== null &&
                    "warnings" in failure.details &&
                    Array.isArray(failure.details.warnings)
                  ) {
                    setExtra(failure.details.warnings as GoodsReceiptWarningDto[]);
                    setAcknowledged(false);
                  }
                  // A serial-tracked line: ask for its serials and keep those already typed.
                  const details = failure instanceof ApiError ? failure.details : null;
                  if (
                    failure instanceof ApiError &&
                    failure.rule === "SERIALS_REQUIRED" &&
                    typeof details === "object" &&
                    details !== null &&
                    "itemId" in details &&
                    typeof details.itemId === "string" &&
                    "required" in details &&
                    typeof details.required === "number"
                  ) {
                    const itemId = details.itemId;
                    const required = details.required;
                    setAsked((current) =>
                      current.some((entry) => entry.itemId === itemId)
                        ? current
                        : [...current, { itemId, required }],
                    );
                    setError(null);
                    return;
                  }
                  if (failure instanceof ApiError && failure.rule === "LABEL_CHECK") {
                    setLabelRefusal(labelRefusalOf(failure.details));
                  }
                  setLicenceRefused(
                    failure instanceof ApiError && failure.rule === "SUPPLIER_DRUG_LICENCE",
                  );
                  setError(errorMessage(failure));
                },
              },
            );
          }}
        >
          <DialogHeader>
            <DialogTitle>Post this receipt?</DialogTitle>
            <DialogDescription>
              The goods enter stock in {receipt.location.code} at their landed cost, the average
              cost is updated and {receipt.supplier.name} is owed the bill. A posted receipt is
              corrected only with a purchase return.
            </DialogDescription>
          </DialogHeader>
          {receipt.totalPaisa == null ? null : (
            <p className="flex items-baseline justify-between gap-2 rounded-md border p-3 text-sm">
              <span className="text-muted-foreground">
                {receipt.lineCount} line{receipt.lineCount === 1 ? "" : "s"} · bill total
              </span>
              <Money value={paisa(receipt.totalPaisa)} className="text-base font-semibold" />
            </p>
          )}
          {warnings.length > 0 ? (
            <div className="flex flex-col gap-2 rounded-md border border-warning/50 bg-warning-soft p-3 text-sm">
              <ul className="flex max-h-48 flex-col gap-1 overflow-y-auto">
                {warnings.map((warning, index) => (
                  <WarningDetail
                    key={`${warning.kind}-${warning.lineNo}-${index}`}
                    warning={warning}
                  />
                ))}
              </ul>
              <div className="flex items-start gap-2">
                <Checkbox
                  id="grn-acknowledge"
                  checked={acknowledged}
                  onCheckedChange={(value) => {
                    setError(null);
                    setAcknowledged(value === true);
                  }}
                />
                <Label htmlFor="grn-acknowledge" className="text-sm leading-snug font-normal">
                  I have checked these and want to post the receipt as it is.
                </Label>
              </div>
            </div>
          ) : null}
          {asked.map((entry) => {
            const line = receipt.lines.find((item) => item.id === entry.itemId);
            const serials = parseSerials(serialTexts[entry.itemId] ?? "");
            const problem = serialProblems[entry.itemId];
            const id = `grn-serials-${entry.itemId}`;
            return (
              <Field
                key={entry.itemId}
                id={id}
                label={`Line ${line?.lineNo ?? ""}: ${line ? itemName(line.variant) : "serials"}`}
                hint={`Sold by serial: scan the serial or IMEI of each of the ${entry.required} pieces, one after another (${serials.length} of ${entry.required}).`}
                error={problem && serials.length > 0 ? problem : undefined}
                required
              >
                <Textarea
                  id={id}
                  rows={Math.min(8, Math.max(3, entry.required))}
                  className="font-mono uppercase"
                  value={serialTexts[entry.itemId] ?? ""}
                  onChange={(event) =>
                    setSerialTexts((current) => ({
                      ...current,
                      [entry.itemId]: event.target.value,
                    }))
                  }
                />
              </Field>
            );
          })}
          {error ? (
            <p role="alert" className="text-sm font-medium text-destructive-strong">
              {error}
            </p>
          ) : null}
          {labelRefusal && labelRefusal.nonCompliantLines.length > 0 ? (
            <ul
              className="flex max-h-48 flex-col gap-2 overflow-y-auto rounded-md border border-destructive/40 p-3 text-sm"
              aria-label="Label problems"
            >
              {labelRefusal.nonCompliantLines.map((entry) => (
                <li key={entry.lineNo}>
                  <span className="font-medium">Line {entry.lineNo}</span>
                  <span className="block text-muted-foreground">
                    {entry.issues.map(issueText).join("; ")}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          {licenceRefused ? (
            <p className="text-sm text-muted-foreground">
              Record the supplier&apos;s drug licence and its expiry on{" "}
              <Link
                href={`/suppliers/${receipt.supplier.id}?tab=details`}
                className="underline underline-offset-2"
              >
                {receipt.supplier.name}
              </Link>
              , then post again.
            </p>
          ) : null}
          {labelRefusal ? (
            <p className="text-sm text-muted-foreground">
              Open the Labels tab to check or fix them; a line that cannot pass is removed from the
              draft and returned to the supplier.
            </p>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => close(false)}
              disabled={mutation.isPending}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
              {mutation.isPending ? "Posting…" : "Post receipt"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Attachments({ receipt }: { receipt: GoodsReceiptDto }) {
  const { can } = useSession();
  const mutation = usePurchasingMutation();
  const [removing, setRemoving] = useState<string | null>(null);
  const editable = can("grn.create");
  const sizeText = (size: number) =>
    size >= 1_048_576
      ? `${(size / 1_048_576).toFixed(1)} MB`
      : `${Math.max(1, Math.round(size / 1024))} KB`;

  return (
    <div className="flex flex-col gap-3">
      {editable ? (
        <div className="flex flex-wrap items-center gap-2">
          <ImageUploadButton
            purpose="document_attachment"
            disabled={mutation.isPending}
            onUploaded={(file) =>
              mutation
                .mutateAsync(
                  {
                    method: "post",
                    path: `/goods-receipts/${receipt.id}/attachments`,
                    body: { fileId: file.id },
                  },
                  {
                    onSuccess: () => toast.success("Attached"),
                    onError: (error) => toast.error(errorMessage(error)),
                  },
                )
                .then(
                  () => undefined,
                  () => undefined,
                )
            }
          >
            <Paperclip aria-hidden />
            Attach challan or bill
          </ImageUploadButton>
          <span className="text-xs text-muted-foreground">
            Photo or PDF of the supplier’s papers.
            {receipt.status === "posted" ? " Papers stay with a posted receipt." : ""}
          </span>
        </div>
      ) : null}
      {receipt.attachments.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No papers attached"
          description="Attach the supplier's challan or bill so the receipt can be checked later."
        />
      ) : (
        <ul className="flex flex-col divide-y rounded-lg border">
          {receipt.attachments.map((file) => (
            <li key={file.id} className="flex items-center justify-between gap-2 p-3">
              <a
                href={file.url}
                target="_blank"
                rel="noreferrer"
                className="flex min-w-0 items-center gap-2 font-medium hover:underline"
              >
                <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="truncate">{file.name ?? "Attachment"}</span>
              </a>
              <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                {sizeText(file.size)}
                {editable && receipt.status === "draft" ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove ${file.name ?? "attachment"}`}
                    onClick={() => setRemoving(file.id)}
                  >
                    <X aria-hidden />
                  </Button>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(next) => (next ? undefined : setRemoving(null))}
        title="Remove this attachment?"
        description="The file is taken off the draft receipt."
        confirmLabel="Remove"
        destructive
        pending={mutation.isPending}
        onConfirm={() =>
          mutation.mutate(
            {
              method: "delete",
              path: `/goods-receipts/${receipt.id}/attachments/${removing ?? ""}`,
            },
            {
              onSuccess: () => {
                setRemoving(null);
                toast.success("Attachment removed");
              },
              onError: (error) => toast.error(errorMessage(error)),
            },
          )
        }
      />
    </div>
  );
}

function MushakCard({ receipt }: { receipt: GoodsReceiptDto }) {
  const bin = BIN_STATUS[receipt.supplierBinStatus];
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">VAT invoice (Mushak-6.3)</CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted-foreground">Number</dt>
          <dd>{receipt.mushakNo ?? "—"}</dd>
          <dt className="text-muted-foreground">Date</dt>
          <dd>{receipt.mushakDate ? formatDate(receipt.mushakDate) : "—"}</dd>
          {receipt.mushakVatPaisa !== undefined ? (
            <>
              <dt className="text-muted-foreground">VAT stated</dt>
              <dd>
                {receipt.mushakVatPaisa === null ? (
                  "—"
                ) : (
                  <Money value={paisa(receipt.mushakVatPaisa)} />
                )}
              </dd>
            </>
          ) : null}
          <dt className="text-muted-foreground">Supplier BIN</dt>
          <dd className="flex flex-wrap items-center gap-2">
            <span className="font-mono">{receipt.supplierBin ?? "—"}</span>
            <Badge tone={bin.tone}>{bin.label}</Badge>
          </dd>
          <dt className="text-muted-foreground">Input VAT</dt>
          <dd>
            {receipt.vatClaimable ? (
              <Badge tone="success">Reclaimable</Badge>
            ) : (
              <span className="flex flex-col items-start gap-1">
                <Badge tone="neutral">Kept in cost</Badge>
                <span className="text-xs text-muted-foreground">
                  {receipt.mushakNo === null
                    ? "No Mushak-6.3 number on this bill."
                    : receipt.supplierBinStatus !== "valid"
                      ? "The supplier BIN is missing or does not match."
                      : "Input VAT recovery is switched off in the purchasing settings."}
                </span>
              </span>
            )}
          </dd>
        </dl>
      </CardContent>
    </Card>
  );
}

type Confirming = "delete" | null;

/** PUR-05/06/08/09/11: one goods receipt — lines, bill, VAT invoice, papers and posting. */
export function GoodsReceiptPage({ id }: { id: string }) {
  const holdActions = useLegalHoldActions();
  const router = useRouter();
  const { can } = useSession();
  const receipt = useReceipt(id);
  const labels = useLabelChecks(id);
  const mutation = usePurchasingMutation();
  const [confirming, setConfirming] = useState<Confirming>(null);
  const [posting, setPosting] = useState(false);
  const crumbs = [{ label: "Goods receipts", href: "/purchasing/receipts" }];

  if (receipt.isPending || receipt.isError)
    return (
      <>
        <PageHeader title="Goods receipt" breadcrumbs={crumbs} />
        {receipt.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={receipt.error} onRetry={() => void receipt.refetch()} />
        )}
      </>
    );
  const data = receipt.data;
  const draft = data.status === "draft";
  const showCost = data.totalPaisa !== undefined;

  const primary =
    draft && can("grn.post") ? (
      <Button onClick={() => setPosting(true)}>
        <Send aria-hidden />
        Post receipt
      </Button>
    ) : !draft && can("purchase_return.create") ? (
      <Button variant="outline" asChild>
        <Link href={`/purchasing/returns/new?receipt=${data.id}`}>
          <Undo2 aria-hidden />
          Return goods
        </Link>
      </Button>
    ) : undefined;

  const actions = [
    ...(!draft && can("warehouse.view")
      ? [
          {
            label: "Quality check",
            icon: ShieldCheck,
            onSelect: () => router.push(`/warehouse/quality/receipts/${data.id}`),
          },
        ]
      : []),
    ...(!draft && can("landed_cost.manage")
      ? [
          {
            label: "Add landed cost",
            icon: Truck,
            onSelect: () => router.push(`/purchasing/landed-costs/new?receipt=${data.id}`),
          },
        ]
      : []),
    ...(!draft && can("claim.manage")
      ? [
          {
            label: "Raise a claim",
            icon: FileWarning,
            onSelect: () =>
              router.push(
                `/purchasing/claims/new?supplier=${data.supplier.id}&refType=goods_receipt&refId=${data.id}`,
              ),
          },
        ]
      : []),
    ...(can("label.print")
      ? [
          {
            label: "Print labels",
            icon: Printer,
            onSelect: () => router.push(`/products/labels?receipt=${data.id}`),
          },
        ]
      : []),
    ...(draft && can("grn.create")
      ? [
          {
            label: "Edit draft",
            icon: Pencil,
            onSelect: () => router.push(`/purchasing/receipts/${data.id}/edit`),
          },
          {
            label: "Delete draft",
            icon: Trash2,
            destructive: true,
            onSelect: () => setConfirming("delete"),
          },
        ]
      : []),
  ];

  return (
    <>
      <DocumentPage
        title={
          data.number ? <span className="font-mono">{data.number}</span> : "Draft goods receipt"
        }
        breadcrumbs={[...crumbs, { label: receiptNumber(data) }]}
        status={
          <span className="flex flex-wrap items-center gap-2">
            <ReceiptStatusBadge status={data.status} />
            {data.consignment ? <Badge tone="info">Consignment · not a bill</Badge> : null}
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
          ...(data.purchaseOrder
            ? [
                {
                  label: "Order",
                  value: (
                    <Link
                      href={`/purchasing/orders/${data.purchaseOrder.id}`}
                      className="font-mono hover:underline"
                    >
                      {orderNumber(data.purchaseOrder)}
                    </Link>
                  ),
                },
              ]
            : []),
          ...(data.supplierInvoiceNo
            ? [
                {
                  label: "Bill",
                  value: `${data.supplierInvoiceNo}${data.supplierInvoiceDate ? ` · ${formatDate(data.supplierInvoiceDate)}` : ""}`,
                },
              ]
            : []),
          { label: "Received", value: formatDate(data.businessDate) },
          { label: "Into", value: `${data.branch.code} · ${data.location.code}` },
        ]}
        primaryAction={primary}
        actions={[
          ...actions,
          ...(data.number
            ? holdActions({
                subjectType: "document",
                documentType: "goods_receipt",
                subject: { id: data.id, label: data.number },
              })
            : []),
        ]}
        tabs={[
          {
            value: "lines",
            label: "Lines",
            content: (
              <div className="flex flex-col gap-3">
                {draft && data.warnings.length > 0 ? (
                  <Alert
                    tone="warning"
                    title={`${data.warnings.length} thing${data.warnings.length === 1 ? "" : "s"} to check before posting`}
                  >
                    <ul className="mt-1 flex flex-col gap-1">
                      {data.warnings.map((warning, index) => (
                        <WarningDetail
                          key={`${warning.kind}-${warning.lineNo}-${index}`}
                          warning={warning}
                        />
                      ))}
                    </ul>
                  </Alert>
                ) : null}
                {draft && !can("grn.post") ? (
                  <Alert tone="info" title="Waiting to be posted">
                    Someone with the “Post goods receipts” permission posts it; stock changes then.
                  </Alert>
                ) : null}
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <caption className="sr-only">Goods receipt lines</caption>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="w-10">#</TableHead>
                        <TableHead>Item</TableHead>
                        <TableHead>Batch</TableHead>
                        <TableHead className="text-right">Received</TableHead>
                        <TableHead className="text-right">Free</TableHead>
                        {showCost ? <TableHead className="text-right">Cost</TableHead> : null}
                        {showCost ? <TableHead className="text-right">VAT</TableHead> : null}
                        {showCost ? <TableHead className="text-right">Total</TableHead> : null}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.lines.map((line) => (
                        <TableRow key={line.id}>
                          <TableCell className="tabular-nums text-muted-foreground">
                            {line.lineNo}
                          </TableCell>
                          <TableCell>
                            <div className="flex min-w-40 flex-col">
                              <Link
                                href={`/inventory/stock/${line.variant.id}`}
                                className="font-medium hover:underline"
                              >
                                {itemName(line.variant)}
                              </Link>
                              <span className="font-mono text-xs text-muted-foreground">
                                {line.variant.sku}
                                {data.purchaseOrder && line.purchaseOrderItemId === null
                                  ? " · not on the order"
                                  : ""}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex min-w-24 flex-col text-xs">
                              <span className="font-mono">{line.batchNo ?? "—"}</span>
                              {line.expiryDate ? (
                                <span className="text-muted-foreground">
                                  exp {formatDate(line.expiryDate)}
                                </span>
                              ) : line.variant.trackExpiry ? (
                                <span className="text-warning-strong">expiry missing</span>
                              ) : null}
                              {line.mrpPaisa !== null ? (
                                <span className="text-muted-foreground">
                                  MRP <Money value={paisa(line.mrpPaisa)} />
                                </span>
                              ) : null}
                            </div>
                          </TableCell>
                          <TableCell className="text-right">
                            <Qty value={milliQty(line.qtyMilli)} unit={line.variant.unitCode} />
                            {line.returnedMilli > 0 ? (
                              <span className="block text-xs text-muted-foreground">
                                returned <Qty value={milliQty(line.returnedMilli)} />
                              </span>
                            ) : null}
                          </TableCell>
                          <TableCell className="text-right">
                            {line.freeQtyMilli > 0 ? (
                              <Qty value={milliQty(line.freeQtyMilli)} />
                            ) : (
                              "—"
                            )}
                          </TableCell>
                          {showCost ? (
                            <TableCell className="text-right">
                              {line.costPaisa == null ? (
                                "—"
                              ) : (
                                <Money value={paisa(line.costPaisa)} />
                              )}
                            </TableCell>
                          ) : null}
                          {showCost ? (
                            <TableCell className="text-right">
                              {line.vatPaisa ? <Money value={paisa(line.vatPaisa)} /> : "—"}
                            </TableCell>
                          ) : null}
                          {showCost ? (
                            <TableCell className="text-right">
                              {line.lineTotalPaisa == null ? (
                                "—"
                              ) : (
                                <Money value={paisa(line.lineTotalPaisa)} />
                              )}
                            </TableCell>
                          ) : null}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                {showCost ? (
                  <dl className="ml-auto grid w-full max-w-xs grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
                    <dt className="text-muted-foreground">Lines</dt>
                    <dd className="text-right">
                      <Money value={paisa(data.subtotalPaisa ?? 0)} />
                    </dd>
                    <dt className="text-muted-foreground">Discount</dt>
                    <dd className="text-right">
                      <Money value={paisa(-(data.discountPaisa ?? 0))} />
                    </dd>
                    <dt className="text-muted-foreground">Charges</dt>
                    <dd className="text-right">
                      <Money value={paisa(data.chargesPaisa ?? 0)} />
                    </dd>
                    <dt className="text-muted-foreground">of which VAT</dt>
                    <dd className="text-right">
                      <Money value={paisa(data.vatPaisa ?? 0)} />
                    </dd>
                    <dt className="border-t pt-1 font-semibold">Bill total</dt>
                    <dd className="border-t pt-1 text-right font-semibold">
                      <Money value={paisa(data.totalPaisa ?? 0)} />
                    </dd>
                  </dl>
                ) : null}
                <MushakCard receipt={data} />
                {draft ? null : <ReceiptLandedCosts receiptId={data.id} />}
                {data.notes ? (
                  <p className="text-sm text-muted-foreground">Notes: {data.notes}</p>
                ) : null}
                <ol
                  className="flex flex-col gap-1 text-sm text-muted-foreground"
                  aria-label="Progress"
                >
                  <li>
                    Drafted {formatDateTime(data.createdAt)}
                    {data.createdBy ? ` by ${data.createdBy.name}` : ""}
                  </li>
                  {data.postedAt ? (
                    <li>
                      Posted {formatDateTime(data.postedAt)}
                      {data.postedBy ? ` by ${data.postedBy.name}` : ""}
                    </li>
                  ) : null}
                </ol>
              </div>
            ),
          },
          {
            value: "labels",
            label: labels.data
              ? `Labels (${labelSummary(data.lines, labels.data).checked}/${data.lines.length})`
              : "Labels",
            content: <LabelChecksPanel receipt={data} />,
          },
          ...(draft
            ? []
            : [
                {
                  value: "bill",
                  label: "Invoice and outcome",
                  content: <ReceiptBillPanel receipt={data} />,
                },
              ]),
          {
            value: "papers",
            label: `Papers (${data.attachments.length})`,
            content: <Attachments receipt={data} />,
          },
        ]}
        timeline={{ entityType: "goods_receipt", entityId: data.id }}
      />
      <PostDialog receipt={data} open={posting} onOpenChange={setPosting} />
      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(next) => (next ? undefined : setConfirming(null))}
        title="Delete this draft?"
        description="The draft receipt and its lines are removed. Nothing was posted, so stock is unchanged."
        confirmLabel="Delete draft"
        destructive
        pending={mutation.isPending}
        onConfirm={() =>
          mutation.mutate(
            { method: "delete", path: `/goods-receipts/${data.id}` },
            {
              onSuccess: () => {
                setConfirming(null);
                toast.success("Draft deleted");
                router.push("/purchasing/receipts");
              },
              onError: (error) => toast.error(errorMessage(error)),
            },
          )
        }
      />
    </>
  );
}
