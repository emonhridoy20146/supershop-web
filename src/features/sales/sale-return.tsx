"use client";

import {
  REFUND_CHANNEL_VALUES,
  formatQty,
  milliQty,
  PAYMENT_METHOD_LABELS,
  paisa,
  returnableMilli,
  uuidv7,
  type PaymentMethod,
  type RefundChannelValue,
  type SaleDto,
  type SaleReturnDto,
} from "@supershop/shared";
import { returnLinesOf, returnValue, type ReturnLineState } from "@supershop/pos-ui";
import type { ColumnDef } from "@tanstack/react-table";
import { PackageX, Undo2 } from "lucide-react";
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
import { QtyInput } from "@/components/qty-input";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FiscalStampNotice, FiscalStampValue } from "@/features/fiscal/fiscal-stamp";
import { Checkbox } from "@/components/ui/checkbox";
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
import { parseSerials } from "@/features/serials/model";
import { useWarrantySlip } from "@/features/serials/warranty-slip";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { ApiError } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { saleKeys, useMoneyMutation, useSale, useSaleReturn } from "./api";
import { ApprovalDialog } from "./approval";
import { LegalHoldBadge } from "@/features/legal-holds/held-badge";
import { useLegalHoldActions } from "@/features/legal-holds/hold-link";

/** Payment methods refunded as cash or store credit at the counter's choice (D-079). */
const CHOOSABLE: readonly PaymentMethod[] = [
  "bkash",
  "nagad",
  "rocket",
  "card",
  "bangla_qr",
  "bank",
];

function ReturnForm({ sale }: { sale: SaleDto }) {
  const router = useRouter();
  const [id] = useState(() => uuidv7());
  const [state, setState] = useState<Record<string, ReturnLineState>>({});
  const [lineErrors, setLineErrors] = useState<Record<string, string>>({});
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | undefined>();
  /** "" = the branch's usual way (`sales.electronicRefundMethod`); another needs a manager. */
  const [refundTo, setRefundTo] = useState<RefundChannelValue | "">("");
  const [formError, setFormError] = useState<string | null>(null);
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [lateDays, setLateDays] = useState<number | null>(null);
  const [usualWay, setUsualWay] = useState<RefundChannelValue | null>(null);
  const create = useMoneyMutation<SaleReturnDto>();
  const slip = useWarrantySlip(sale.id);
  /** POS-24: the serials sold on this bill, per product; their lines return by serial. */
  const soldSerials = new Map<string, string[]>();
  for (const entry of slip.data?.lines ?? [])
    soldSerials.set(entry.variant.id, [
      ...(soldSerials.get(entry.variant.id) ?? []),
      entry.serialNo,
    ]);

  const open = sale.lines.filter((line) => returnableMilli(line, line.returnedMilli) > 0);
  const value = returnValue(sale.lines, state);
  const nonCash = sale.payments.some((payment) => CHOOSABLE.includes(payment.method));
  const set = (lineId: string, patch: Partial<ReturnLineState>) => {
    setLineErrors((current) =>
      Object.fromEntries(Object.entries(current).filter(([key]) => key !== lineId)),
    );
    setState((current) => ({
      ...current,
      [lineId]: {
        qty: patch.qty !== undefined ? patch.qty : (current[lineId]?.qty ?? null),
        restock: patch.restock ?? current[lineId]?.restock ?? true,
        serials: patch.serials ?? current[lineId]?.serials ?? "",
      },
    }));
  };

  const submit = async (approvalId: string | null) => {
    const { lines, errors } = returnLinesOf(sale.lines, state, (variantId) =>
      soldSerials.has(variantId),
    );
    setLineErrors(errors);
    const reasonMissing = reason.trim().length === 0;
    setReasonError(reasonMissing ? "Say why the goods came back" : undefined);
    const nothing = lines.length === 0 && Object.keys(errors).length === 0;
    setFormError(nothing ? "Enter how much of at least one item comes back." : null);
    if (Object.keys(errors).length > 0 || reasonMissing || nothing) return;
    try {
      const saved = await create.mutateAsync({
        path: `/sales/${sale.id}/returns`,
        body: {
          id,
          lines,
          reason: reason.trim(),
          ...(refundTo ? { nonCashRefundTo: refundTo } : {}),
          approvalId,
        },
      });
      toast.success(`Return ${saved.number} recorded`);
      router.push(`/sales/returns/${saved.id}`);
    } catch (error) {
      if (error instanceof ApiError && error.rule === "RETURN_WINDOW") {
        const details = error.details as { daysSinceSale?: number };
        setLateDays(details.daysSinceSale ?? null);
        setApprovalOpen(true);
        return;
      }
      // D-159 (Q-PR6): refunding MFS, card or bank money another way than the branch's needs a
      // manager; the same approval also covers a late return.
      if (error instanceof ApiError && error.rule === "APPROVAL_REQUIRED" && !approvalId) {
        const details = error.details as { defaultChannel?: RefundChannelValue };
        setUsualWay(details.defaultChannel ?? null);
        setApprovalOpen(true);
        return;
      }
      if (approvalId) throw error;
      setFormError(errorMessage(error));
    }
  };

  return (
    <>
      <PageHeader
        title={`Return from ${sale.invoiceNo}`}
        breadcrumbs={[
          { label: "Sales", href: "/sales" },
          { label: sale.invoiceNo, href: `/sales/${sale.id}` },
          { label: "Return" },
        ]}
        description={`Sold ${formatDateTime(sale.soldAt)} at ${sale.branch.code}${sale.customer ? ` to ${sale.customer.name}` : ""}.`}
      />
      <form
        noValidate
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault();
          void submit(null);
        }}
      >
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base">What comes back</CardTitle>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setLineErrors({});
                setState(
                  Object.fromEntries(
                    open
                      .filter((line) => !soldSerials.has(line.variant.id))
                      .map((line) => [
                        line.id,
                        {
                          qty: milliQty(returnableMilli(line, line.returnedMilli)),
                          restock: state[line.id]?.restock ?? true,
                        },
                      ]),
                  ),
                );
              }}
            >
              Everything left
            </Button>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col divide-y">
              {open.map((line) => {
                const left = returnableMilli(line, line.returnedMilli);
                const entry = state[line.id];
                const error = lineErrors[line.id];
                return (
                  <li
                    key={line.id}
                    className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 md:flex-row md:items-start md:justify-between"
                  >
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="font-medium">{line.variant.name}</span>
                      <span className="text-sm text-muted-foreground">
                        <span className="font-mono">{line.variant.sku}</span> · sold{" "}
                        {formatQty(milliQty(line.qtyMilli))} at{" "}
                        <Money value={paisa(line.unitPricePaisa)} className="text-inherit" />
                        {line.returnedMilli > 0
                          ? ` · ${formatQty(milliQty(line.returnedMilli))} returned before`
                          : ""}
                      </span>
                      {line.isReward ? (
                        <span>
                          <Badge tone="success">Free reward</Badge>
                        </span>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-start gap-4">
                      {soldSerials.has(line.variant.id) ? (
                        <fieldset className="flex flex-col gap-1">
                          <legend className="text-xs font-medium">
                            Pieces coming back (by serial)
                          </legend>
                          {(soldSerials.get(line.variant.id) ?? []).map((serialNo) => {
                            const chosen = parseSerials(entry?.serials ?? "");
                            const checked = chosen.includes(serialNo);
                            return (
                              <label
                                key={serialNo}
                                className="flex min-h-9 items-center gap-2 font-mono text-sm"
                              >
                                <Checkbox
                                  checked={checked}
                                  onCheckedChange={(value) => {
                                    const next =
                                      value === true
                                        ? [...chosen, serialNo]
                                        : chosen.filter((item) => item !== serialNo);
                                    set(line.id, {
                                      serials: next.join(" "),
                                      qty: next.length > 0 ? milliQty(next.length * 1000) : null,
                                    });
                                  }}
                                />
                                {serialNo}
                              </label>
                            );
                          })}
                          {error ? (
                            <p className="text-xs font-medium text-destructive-strong">{error}</p>
                          ) : null}
                        </fieldset>
                      ) : (
                        <div className="flex w-36 flex-col gap-1">
                          <label htmlFor={`return-qty-${line.id}`} className="text-xs font-medium">
                            Return (of {formatQty(milliQty(left))})
                          </label>
                          <QtyInput
                            id={`return-qty-${line.id}`}
                            value={entry?.qty ?? null}
                            onChange={(qty) => set(line.id, { qty })}
                            unit="units"
                            allowsFraction
                            aria-invalid={error ? true : undefined}
                            aria-describedby={error ? `return-qty-${line.id}-error` : undefined}
                          />
                          {error ? (
                            <p
                              id={`return-qty-${line.id}-error`}
                              className="text-xs font-medium text-destructive-strong"
                            >
                              {error}
                            </p>
                          ) : null}
                        </div>
                      )}
                      <label className="flex min-h-11 items-center gap-2 pt-5 text-sm">
                        <Checkbox
                          checked={!(entry?.restock ?? true)}
                          onCheckedChange={(checked) => set(line.id, { restock: checked !== true })}
                        />
                        Damaged
                      </label>
                    </div>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="flex flex-col gap-4">
            <Field id="return-reason" label="Reason" required error={reasonError}>
              <Textarea
                id="return-reason"
                value={reason}
                maxLength={300}
                onChange={(event) => {
                  setReasonError(undefined);
                  setReason(event.target.value);
                }}
                placeholder="e.g. wrong size, damaged in the pack, changed mind"
                aria-invalid={reasonError ? true : undefined}
              />
            </Field>
            {nonCash ? (
              <Field
                id="return-refund-to"
                label="Money paid by mobile wallet, card or bank goes back as"
                hint="The branch's usual way unless a manager approves another."
              >
                <SelectControl
                  id="return-refund-to"
                  value={refundTo}
                  onChange={(value) => setRefundTo(value as RefundChannelValue | "")}
                  placeholder="As this branch refunds them"
                  noneLabel="As this branch refunds them"
                  options={[
                    { value: "cash", label: "Cash from the drawer" },
                    ...(sale.customer
                      ? [{ value: "store_credit", label: "Store credit for the customer" }]
                      : []),
                    {
                      value: "original_method",
                      label: "Back by the same method (sent from the merchant account)",
                    },
                  ]}
                />
              </Field>
            ) : null}
          </div>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Refund</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2 text-sm">
              <div className="flex justify-between gap-4">
                <span className="text-muted-foreground">
                  Value of {value.count} item{value.count === 1 ? "" : "s"}
                </span>
                <Money value={paisa(value.amountPaisa)} className="font-semibold" />
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-muted-foreground">of which VAT</span>
                <Money value={paisa(value.vatPaisa)} />
              </div>
              <p className="text-muted-foreground">
                Paid as:{" "}
                {sale.payments.map((payment) => PAYMENT_METHOD_LABELS[payment.method]).join(", ")}.
                Points used come back first, then the customer&apos;s credit is reduced, then the
                rest is paid back (cash rounded). Points earned on these items are taken back.
              </p>
            </CardContent>
          </Card>
        </div>
        <FormError message={formError} />
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" asChild>
            <Link href={`/sales/${sale.id}`}>Cancel</Link>
          </Button>
          <Button type="submit" disabled={create.isPending} aria-busy={create.isPending}>
            <Undo2 aria-hidden />
            Take back and refund
          </Button>
        </div>
      </form>
      <ApprovalDialog
        open={approvalOpen}
        onOpenChange={setApprovalOpen}
        type={refundTo ? "return" : "return_window"}
        title={usualWay ? "Refund another way" : "Late return"}
        approveLabel="Approve the return"
        details={{ saleId: sale.id, amountPaisa: value.amountPaisa, refundTo: refundTo || null }}
        description={
          usualWay
            ? `This branch refunds wallet, card and bank payments as ${REFUND_TO_LABELS[usualWay].toLowerCase()}. A manager must approve refunding them another way.`
            : lateDays === null
              ? "This sale is past the return window. A manager must approve taking it back."
              : `This sale was ${lateDays} days ago, past the return window. A manager must approve taking it back.`
        }
        onApproved={async (approval) => {
          await submit(approval.id);
        }}
      />
    </>
  );
}

/** POS-09: take goods of a sale back and refund them. */
export function SaleReturnNew({ saleId }: { saleId: string }) {
  const sale = useSale(saleId);
  if (sale.isPending) return <PageSkeleton />;
  if (sale.isError) return <ErrorState error={sale.error} onRetry={() => void sale.refetch()} />;
  if (
    sale.data.status === "voided" ||
    !sale.data.lines.some((line) => line.returnedMilli < line.qtyMilli)
  )
    return (
      <EmptyState
        icon={PackageX}
        title="Nothing to return"
        description={
          sale.data.status === "voided"
            ? "This sale was voided; everything was put back already."
            : "Every item of this sale has been returned."
        }
        action={
          <Button variant="outline" asChild>
            <Link href={`/sales/${saleId}`}>Back to the sale</Link>
          </Button>
        }
      />
    );
  return <ReturnForm sale={sale.data} />;
}

/** Where a refund went; `cod`: taken off the cash on delivery still to collect. */
const REFUND_TO_LABELS: Readonly<Record<(typeof REFUND_CHANNEL_VALUES)[number], string>> = {
  cash: "Cash",
  store_credit: "Store credit",
  cod: "Off the cash to collect",
  original_method: "Sent back by the same method",
  gift_card: "Back onto the gift card",
};

/** A recorded return: what came back and where the money went. */
export function SaleReturnPage({ id }: { id: string }) {
  const holdActions = useLegalHoldActions();
  const { can } = useSession();
  const saleReturn = useSaleReturn(id);
  if (saleReturn.isPending) return <PageSkeleton />;
  if (saleReturn.isError)
    return <ErrorState error={saleReturn.error} onRetry={() => void saleReturn.refetch()} />;
  const data = saleReturn.data;
  return (
    <DocumentPage
      actions={holdActions({
        subjectType: "document",
        documentType: "sale_return",
        subject: { id: data.id, label: data.number },
      })}
      title={<span className="font-mono">{data.number}</span>}
      breadcrumbs={[
        { label: "Sales", href: "/sales" },
        ...(can("sale.view")
          ? [{ label: data.sale.invoiceNo, href: `/sales/${data.sale.id}` }]
          : [{ label: data.sale.invoiceNo }]),
        { label: data.number },
      ]}
      status={
        <span className="flex flex-wrap items-center gap-2">
          <Badge tone="warning">Return</Badge>
          <LegalHoldBadge subjectType="document" subjectId={data.id} />
        </span>
      }
      facts={[
        { label: "Returned", value: formatDateTime(data.returnedAt) },
        { label: "Branch", value: data.branch.code },
        {
          label: "Customer",
          value: data.customer ? (
            <Link href={`/customers/${data.customer.id}`} className="hover:underline">
              {data.customer.name}
            </Link>
          ) : (
            "Walk-in"
          ),
        },
        { label: "Refunded", value: <Money value={paisa(data.refundPaisa)} /> },
        ...(data.fiscal
          ? [
              {
                label: "Fiscal approval",
                value: (
                  <FiscalStampValue
                    stamp={data.fiscal}
                    docNo={data.number}
                    docType="return"
                    compact
                  />
                ),
              },
            ]
          : []),
      ]}
      tabs={[
        {
          value: "items",
          label: "Items",
          content: (
            <div className="flex flex-col gap-4">
              <FiscalStampNotice stamp={data.fiscal} docNo={data.number} docType="return" />
              <p className="text-sm">
                <span className="text-muted-foreground">Reason: </span>
                {data.reason}
                {data.createdBy ? (
                  <span className="text-muted-foreground">
                    {" "}
                    · taken back by {data.createdBy.name}
                  </span>
                ) : null}
              </p>
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <caption className="sr-only">Returned items</caption>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>Item</TableHead>
                      <TableHead className="text-right">Qty</TableHead>
                      <TableHead className="text-right">Value</TableHead>
                      <TableHead className="text-right">VAT</TableHead>
                      <TableHead>Goes to</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.lines.map((line) => (
                      <TableRow key={line.saleItemId}>
                        <TableCell>
                          <span className="flex min-w-44 flex-col">
                            <span className="font-medium">{line.variant.name}</span>
                            <span className="font-mono text-xs text-muted-foreground">
                              {line.variant.sku}
                            </span>
                          </span>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatQty(milliQty(line.qtyMilli))}
                        </TableCell>
                        <TableCell className="text-right">
                          <Money value={paisa(line.amountPaisa)} />
                        </TableCell>
                        <TableCell className="text-right">
                          <Money value={paisa(line.vatPaisa)} />
                        </TableCell>
                        <TableCell>
                          {line.restock ? (
                            <Badge tone="success">Back on the shelf</Badge>
                          ) : (
                            <Badge tone="destructive">Damaged stock</Badge>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          ),
        },
        {
          value: "refund",
          label: "Refund",
          content: (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Where the money went</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-1 text-sm">
                {[
                  ["Value of the items", data.amountPaisa],
                  ["of which VAT", data.vatPaisa],
                  ["Taken off credit (baki)", data.creditReducedPaisa],
                ].map(([label, amount]) => (
                  <div key={String(label)} className="flex justify-between gap-4 py-1">
                    <span className="text-muted-foreground">{label}</span>
                    <Money value={paisa(Number(amount))} />
                  </div>
                ))}
                {data.rewardDeductionPaisa ? (
                  <div className="flex justify-between gap-4 py-1">
                    <span className="text-muted-foreground">
                      {data.rewardDeductionPaisa > 0
                        ? "Free item kept: its value is taken off"
                        : "Free item came back too: its value is given back"}
                    </span>
                    <Money value={paisa(-data.rewardDeductionPaisa)} />
                  </div>
                ) : null}
                {data.refunds.map((refund, index) => (
                  <div
                    key={`${refund.againstMethod}-${index}`}
                    className="flex justify-between gap-4 py-1"
                  >
                    <span className="text-muted-foreground">
                      {REFUND_TO_LABELS[refund.to]} for{" "}
                      {PAYMENT_METHOD_LABELS[refund.againstMethod]}
                    </span>
                    <Money value={paisa(refund.amountPaisa)} />
                  </div>
                ))}
                {data.cashRoundingPaisa !== 0 ? (
                  <div className="flex justify-between gap-4 py-1">
                    <span className="text-muted-foreground">Cash rounding</span>
                    <Money value={paisa(data.cashRoundingPaisa)} />
                  </div>
                ) : null}
                <div className="flex justify-between gap-4 border-t pt-2 font-semibold">
                  <span>Money given back</span>
                  <Money value={paisa(data.refundPaisa)} />
                </div>
                {data.pointsRestored > 0 || data.pointsReversed > 0 ? (
                  <p className="pt-2 text-muted-foreground">
                    {data.pointsRestored > 0 ? `${data.pointsRestored} points given back. ` : ""}
                    {data.pointsReversed > 0
                      ? `${data.pointsReversed} points earned were taken back.`
                      : ""}
                  </p>
                ) : null}
                <p className="pt-2 text-muted-foreground">
                  Business day {formatDate(data.businessDate)}.
                </p>
              </CardContent>
            </Card>
          ),
        },
        ...(data.fundedPaisa && data.promotions && data.promotions.length > 0
          ? [
              {
                value: "funding",
                label: "Funded offers",
                content: <FundedGiveBack total={data.fundedPaisa} promotions={data.promotions} />,
              },
            ]
          : []),
      ]}
      timeline={{ entityType: "sale_return", entityId: data.id }}
    />
  );
}

/** PRC-19 (D-192): funded discount handed back to each funder with this return. */
function FundedGiveBack({
  total,
  promotions,
}: {
  total: number;
  promotions: NonNullable<SaleReturnDto["promotions"]>;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Funded discounts given back</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-1 text-sm">
        <p className="pb-1 text-muted-foreground">
          The returned items had offers a bank, wallet or supplier pays for; their share comes off
          what is claimed from them.
        </p>
        {promotions.map((promotion) => (
          <div key={promotion.promotionId} className="flex justify-between gap-4 py-1">
            <span className="flex flex-col">
              <Link href={`/promotions/${promotion.promotionId}`} className="underline">
                {promotion.name}
              </Link>
              <span className="text-xs text-muted-foreground">
                {promotion.funder ? promotion.funder.name : "No funder"}
              </span>
            </span>
            <Money value={paisa(promotion.fundedPaisa)} />
          </div>
        ))}
        <div className="flex justify-between gap-4 border-t pt-2 font-semibold">
          <span>Taken off the funders&apos; claims</span>
          <Money value={paisa(total)} />
        </div>
      </CardContent>
    </Card>
  );
}

const returnColumns: ColumnDef<SaleReturnDto>[] = [
  {
    id: "number",
    header: "Return",
    cell: ({ row }) => (
      <Link
        href={`/sales/returns/${row.original.id}`}
        className="whitespace-nowrap font-mono font-medium hover:underline"
      >
        {row.original.number}
      </Link>
    ),
    meta: { label: "Return", csv: (entry) => entry.number },
  },
  {
    id: "returnedAt",
    header: "Returned",
    cell: ({ row }) => (
      <span className="whitespace-nowrap">{formatDateTime(row.original.returnedAt)}</span>
    ),
    meta: { label: "Returned", sortField: "returnedAt", csv: (entry) => entry.returnedAt },
  },
  {
    id: "sale",
    header: "Sale",
    cell: ({ row }) => (
      <Link href={`/sales/${row.original.sale.id}`} className="font-mono hover:underline">
        {row.original.sale.invoiceNo}
      </Link>
    ),
    meta: { label: "Sale", csv: (entry) => entry.sale.invoiceNo },
  },
  {
    id: "customer",
    header: "Customer",
    cell: ({ row }) =>
      row.original.customer?.name ?? <span className="text-muted-foreground">Walk-in</span>,
    meta: { label: "Customer", lowPriority: true, csv: (entry) => entry.customer?.name ?? "" },
  },
  {
    id: "reason",
    header: "Reason",
    cell: ({ row }) => <span className="line-clamp-2 min-w-40">{row.original.reason}</span>,
    meta: { label: "Reason", lowPriority: true, csv: (entry) => entry.reason },
  },
  {
    id: "amount",
    header: "Value",
    cell: ({ row }) => <Money value={paisa(row.original.amountPaisa)} />,
    meta: {
      label: "Value",
      align: "right",
      sortField: "amountPaisa",
      csv: (entry) => entry.amountPaisa,
    },
  },
  {
    id: "refund",
    header: "Paid back",
    cell: ({ row }) => <Money value={paisa(row.original.refundPaisa)} className="font-medium" />,
    meta: { label: "Paid back", align: "right", csv: (entry) => entry.refundPaisa },
  },
];

/** POS-09: goods taken back, newest first, with what was paid back. */
export function SaleReturnsList() {
  const router = useRouter();
  const { activeBranch } = useSession();
  const screen = useListScreen<SaleReturnDto>({
    screen: "sales.returns",
    path: "/sale-returns",
    queryKey: (query) => saleKeys.returns({ ...query, branch: activeBranch?.id ?? null }),
    sort: "-returnedAt",
    filters: { from: "", to: "" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Returns"
        description="Goods customers brought back: what came back, why, and how the money was returned."
      />
      <DataTable
        {...screen.tableProps}
        columns={returnColumns}
        getRowId={(entry) => entry.id}
        onOpen={(entry) => router.push(`/sales/returns/${entry.id}`)}
        caption="Returns"
        exportName="returns"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search return or invoice number",
            }}
            dateRange={{
              from: state.filters.from ?? "",
              to: state.filters.to ?? "",
              onChange: ({ from, to }) => update({ from, to }),
            }}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(entry) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono font-medium">{entry.number}</span>
              <Money value={paisa(entry.refundPaisa)} className="font-medium" />
            </div>
            <span className="text-sm">
              {entry.sale.invoiceNo} · {entry.customer?.name ?? "Walk-in"}
            </span>
            <span className="text-sm text-muted-foreground">
              {formatDateTime(entry.returnedAt)} · {entry.reason}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={PackageX}
            title={screen.filtered ? "No returns match" : "No returns yet"}
            description={
              screen.filtered
                ? "Try other dates or clear the filters."
                : "Returns are taken at the counter (F9) or from a sale's page."
            }
            action={
              screen.filtered ? (
                <Button variant="outline" onClick={screen.clearFilters}>
                  Clear filters
                </Button>
              ) : undefined
            }
          />
        }
      />
    </>
  );
}
