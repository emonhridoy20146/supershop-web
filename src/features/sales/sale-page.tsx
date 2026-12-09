"use client";

import {
  businessDateOf,
  formatBDT,
  formatQty,
  isBdMobile,
  milliQty,
  normalizeBdPhone,
  PAYMENT_METHOD_LABELS,
  paisa,
  subtractPaisa,
  voidRule,
  type ReceiptDto,
  type ReceiptLinkDto,
  type SaleDto,
  type SalePriceSource,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, Copy, Link2, Printer, ReceiptText, Send, ShieldCheck, Undo2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { DocumentPage } from "@/components/document-page";
import { PrintRoot } from "@/components/print-root";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { useWarrantySlip, WarrantySlipSheet } from "@/features/serials/serials";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { api, ApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDate, formatDateTime, formatPercent } from "@/lib/format";
import { saleKeys, useMoneyMutation, useSale } from "./api";
import { FiscalStampNotice, FiscalStampValue } from "@/features/fiscal/fiscal-stamp";
import { ApprovalDialog } from "./approval";
import { EReceiptDialog } from "./e-receipt-dialog";
import {
  RECEIPT_WIDTHS,
  ReceiptPaper,
  receiptWidthOf,
  usePrinter,
  type ReceiptWidth,
} from "./receipt";
import { paidWith, SaleStatus } from "./sales-list";
import { SaleReview } from "./review";
import { useLegalHoldActions } from "@/features/legal-holds/hold-link";

const PRICE_SOURCE_LABELS: Readonly<Record<SalePriceSource, string>> = {
  base: "Price",
  zone: "Area price",
  branch: "Branch price",
  tier: "Quantity price",
  group: "Price group",
  price_list: "Member price list",
  markdown: "Markdown",
  override: "Price changed at the counter",
  label: "Scale label price",
  mrp_cap: "Capped at MRP",
};

function Row({
  label,
  children,
  strong,
  hint,
}: {
  label: ReactNode;
  children: ReactNode;
  strong?: boolean;
  /** A smaller line under the label (who funds a discount). */
  hint?: string;
}) {
  return (
    <div
      className={cn(
        "flex items-baseline justify-between gap-4 py-1 text-sm",
        strong && "border-t pt-2 font-semibold",
      )}
    >
      <span className={cn("flex flex-col", !strong && "text-muted-foreground")}>
        {label}
        {hint ? <span className="text-xs">{hint}</span> : null}
      </span>
      <span className="text-right">{children}</span>
    </div>
  );
}

/** Whether anything of the sale can still be returned. */
export function hasReturnable(sale: SaleDto): boolean {
  return (
    sale.status === "completed" && sale.lines.some((line) => line.returnedMilli < line.qtyMilli)
  );
}

function Items({ sale, showCost }: { sale: SaleDto; showCost: boolean }) {
  return (
    <div className="overflow-x-auto rounded-lg border">
      <Table>
        <caption className="sr-only">Items</caption>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Item</TableHead>
            <TableHead className="text-right">Qty</TableHead>
            <TableHead className="text-right">Unit price</TableHead>
            <TableHead className="text-right">Discount</TableHead>
            <TableHead className="text-right">Amount</TableHead>
            <TableHead className="text-right">VAT</TableHead>
            {showCost ? <TableHead className="text-right">Unit cost</TableHead> : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          {sale.lines.map((line) => (
            <TableRow key={line.id}>
              <TableCell>
                <span className="flex min-w-48 flex-col gap-0.5">
                  <span className="font-medium">{line.variant.name}</span>
                  <span className="font-mono text-xs text-muted-foreground">
                    {line.variant.sku}
                  </span>
                  <span className="flex flex-wrap gap-1">
                    {line.isReward ? <Badge tone="success">Free reward</Badge> : null}
                    {line.returnedMilli > 0 ? (
                      <Badge tone="warning">
                        Returned {formatQty(milliQty(line.returnedMilli))}
                      </Badge>
                    ) : null}
                    {line.wentNegative ? <Badge tone="warning">Sold below zero stock</Badge> : null}
                  </span>
                </span>
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {formatQty(milliQty(line.qtyMilli))}
              </TableCell>
              <TableCell className="text-right">
                <span className="flex flex-col items-end">
                  <Money value={paisa(line.unitPricePaisa)} />
                  {line.unitPricePaisa !== line.listUnitPricePaisa ? (
                    <span className="text-xs text-muted-foreground line-through">
                      <Money value={paisa(line.listUnitPricePaisa)} className="text-inherit" />
                    </span>
                  ) : null}
                  <span className="whitespace-nowrap text-xs text-muted-foreground">
                    {PRICE_SOURCE_LABELS[line.priceSource]}
                  </span>
                </span>
              </TableCell>
              <TableCell className="text-right">
                {line.discountPaisa > 0 || line.billDiscountPaisa > 0 ? (
                  <span className="flex flex-col items-end">
                    {line.discountPaisa > 0 ? <Money value={paisa(-line.discountPaisa)} /> : null}
                    {line.billDiscountPaisa > 0 ? (
                      <span className="whitespace-nowrap text-xs text-muted-foreground">
                        Bill share{" "}
                        <Money value={paisa(-line.billDiscountPaisa)} className="text-inherit" />
                      </span>
                    ) : null}
                  </span>
                ) : (
                  "—"
                )}
              </TableCell>
              <TableCell className="text-right font-medium">
                <Money value={paisa(line.netPaisa)} />
              </TableCell>
              <TableCell className="text-right">
                {line.vatExempt ? (
                  <span className="text-xs text-muted-foreground">Exempt</span>
                ) : line.vatRateBp > 0 ? (
                  <span className="flex flex-col items-end">
                    <Money value={paisa(line.vatPaisa)} />
                    <span className="text-xs text-muted-foreground">
                      {formatPercent(line.vatRateBp)}
                    </span>
                  </span>
                ) : (
                  "—"
                )}
              </TableCell>
              {showCost ? (
                <TableCell className="text-right">
                  {line.unitCostPaisa === undefined ? (
                    "—"
                  ) : (
                    <Money value={paisa(line.unitCostPaisa)} />
                  )}
                </TableCell>
              ) : null}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function Totals({ sale }: { sale: SaleDto }) {
  const { totals } = sale;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Bill</CardTitle>
        </CardHeader>
        <CardContent>
          <Row label="Subtotal">
            <Money value={paisa(totals.subtotalPaisa)} />
          </Row>
          {totals.lineDiscountPaisa > 0 ? (
            <Row label="Item discounts">
              <Money value={paisa(-totals.lineDiscountPaisa)} />
            </Row>
          ) : null}
          {totals.billDiscountPaisa > 0 ? (
            <Row label="Bill discount">
              <Money value={paisa(-totals.billDiscountPaisa)} />
            </Row>
          ) : null}
          {sale.charges.map((charge) => (
            <Row
              key={`${charge.type}-${charge.name}`}
              label={
                <span className="flex flex-col">
                  {charge.name}
                  {charge.vatRateBp > 0 ? (
                    <span className="text-xs">
                      VAT {formatPercent(charge.vatRateBp)} incl.{" "}
                      <Money value={paisa(charge.vatPaisa)} />
                    </span>
                  ) : null}
                </span>
              }
            >
              <Money value={paisa(charge.amountPaisa)} />
            </Row>
          ))}
          {totals.roundingPaisa !== 0 ? (
            <Row label="Cash rounding">
              <Money value={paisa(totals.roundingPaisa)} />
            </Row>
          ) : null}
          <Row label="Total" strong>
            <Money value={paisa(totals.totalPaisa)} />
          </Row>
          <Row label="of which VAT">
            <Money value={paisa(totals.vatPaisa)} />
          </Row>
          {sale.vatBreakdown.map((rate) => (
            <Row
              key={rate.vatRateBp}
              label={`VAT ${formatPercent(rate.vatRateBp)} on ${formatBDT(paisa(rate.netPaisa))}`}
            >
              <Money value={paisa(rate.vatPaisa)} />
            </Row>
          ))}
        </CardContent>
      </Card>
      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Payments</CardTitle>
          </CardHeader>
          <CardContent>
            {sale.payments.map((payment, index) => (
              <Row
                key={`${payment.method}-${index}`}
                label={
                  <>
                    {PAYMENT_METHOD_LABELS[payment.method]}
                    {payment.reference ? (
                      <span className="ml-1 font-mono text-xs">{payment.reference}</span>
                    ) : null}
                  </>
                }
              >
                <Money value={paisa(payment.amountPaisa)} />
              </Row>
            ))}
            <Row label="Paid" strong>
              <Money value={paisa(totals.paidPaisa)} />
            </Row>
            {totals.changePaisa > 0 ? (
              <Row label={sale.changeCredit ? "Change handed back" : "Change given"}>
                <Money
                  value={subtractPaisa(
                    paisa(totals.changePaisa),
                    paisa(sale.changeCredit?.amountPaisa ?? 0),
                  )}
                />
              </Row>
            ) : null}
            {sale.changeCredit ? (
              <Row label={changeCreditLabel(sale.changeCredit)}>
                <Money value={paisa(sale.changeCredit.amountPaisa)} />
              </Row>
            ) : null}
            {totals.creditPaisa > 0 ? (
              <Row label="On credit (baki)">
                <Money value={paisa(totals.creditPaisa)} />
              </Row>
            ) : null}
          </CardContent>
        </Card>
        {sale.promotions.length > 0 || sale.points.earned > 0 || sale.points.redeemed > 0 ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Offers and points</CardTitle>
            </CardHeader>
            <CardContent>
              {sale.promotions.map((promotion) => (
                <Row
                  key={promotion.promotionId}
                  label={
                    <Link
                      href={`/promotions/${promotion.promotionId}`}
                      className="text-primary underline-offset-4 hover:underline"
                    >
                      {promotion.name}
                      {promotion.couponId ? " (coupon)" : ""}
                    </Link>
                  }
                  hint={fundedText(promotion)}
                >
                  <Money value={paisa(-promotion.discountPaisa)} />
                </Row>
              ))}
              {sale.points.earned > 0 ? (
                <Row label="Points earned">{sale.points.earned.toLocaleString("en-US")}</Row>
              ) : null}
              {sale.points.redeemed > 0 ? (
                <Row label="Points used">
                  {sale.points.redeemed.toLocaleString("en-US")} (
                  <Money value={paisa(sale.points.redeemedValuePaisa)} />)
                </Row>
              ) : null}
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}

function ReceiptTab({
  sale,
  width,
  onWidth,
  onReprint,
  reprinting,
}: {
  sale: SaleDto;
  width: ReceiptWidth | null;
  onWidth: (width: ReceiptWidth) => void;
  onReprint: (() => void) | null;
  reprinting: boolean;
}) {
  const receipt = useQuery({
    queryKey: saleKeys.receipt(sale.id),
    queryFn: () => api.get<ReceiptDto>(`/sales/${sale.id}/receipt`),
  });
  if (receipt.isPending) return <PageSkeleton />;
  if (receipt.isError)
    return <ErrorState error={receipt.error} onRetry={() => void receipt.refetch()} />;
  const shown = width ?? receiptWidthOf(receipt.data);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1.5 sm:w-48">
          <label htmlFor="receipt-width" className="text-sm font-medium">
            Paper
          </label>
          <SelectControl
            id="receipt-width"
            value={shown}
            onChange={(value) => onWidth(value as ReceiptWidth)}
            placeholder="Paper"
            options={(Object.keys(RECEIPT_WIDTHS) as ReceiptWidth[]).map((value) => ({
              value,
              label: RECEIPT_WIDTHS[value].label,
            }))}
          />
        </div>
        {onReprint ? (
          <Button
            variant="outline"
            onClick={onReprint}
            disabled={reprinting}
            aria-busy={reprinting}
          >
            <Printer aria-hidden />
            Print a copy
          </Button>
        ) : null}
      </div>
      <p className="text-sm text-muted-foreground">
        As printed at the counter
        {receipt.data.printCount > 0
          ? `; ${receipt.data.printCount} cop${receipt.data.printCount === 1 ? "y" : "ies"} printed since, each marked DUPLICATE.`
          : "."}
      </p>
      <div className="overflow-x-auto rounded-lg border bg-muted/40 p-4">
        <ReceiptPaper receipt={receipt.data} width={shown} className="mx-auto shadow-sm" />
      </div>
    </div>
  );
}

/** What happened to the receipt SMS, for the dialog once the link is made. */
export function receiptSmsText(sms: ReceiptLinkDto["sms"]): { ok: boolean; text: string } | null {
  if (!sms) return null;
  if (sms.status === "sent" || sms.status === "delivered" || sms.status === "queued")
    return {
      ok: true,
      text:
        sms.channel === "whatsapp" ? "The link was sent by WhatsApp." : "The link was sent by SMS.",
    };
  if (sms.status === "skipped")
    return { ok: false, text: "The SMS was not sent: this month's SMS budget is used up." };
  return { ok: false, text: "The SMS could not be sent. Give the customer the link another way." };
}

/** Why the SMS number cannot be used, or null (an empty number sends no SMS). */
export function smsNumberProblem(phone: string): string | null {
  if (!phone.trim()) return null;
  const normalised = normalizeBdPhone(phone);
  return normalised !== null && isBdMobile(normalised)
    ? null
    : "Enter a Bangladeshi mobile number, such as 01712-345678";
}

/** PRC-19 (D-191): "৳12.00 funded by City Bank", or nothing when the shop bears it all. */
export function fundedText(promotion: {
  fundedPaisa?: number;
  funder?: { name: string } | null;
}): string | undefined {
  if (!promotion.funder || !promotion.fundedPaisa) return undefined;
  return `${formatBDT(paisa(promotion.fundedPaisa))} funded by ${promotion.funder.name}`;
}

/** POS-27: "Change kept in the wallet", "Change kept as 5 points". */
export function changeCreditLabel(credit: NonNullable<SaleDto["changeCredit"]>): string {
  return credit.to === "wallet"
    ? "Change kept in the wallet"
    : `Change kept as ${credit.points ?? 0} points`;
}

function ReceiptLinkDialog({ sale, onClose }: { sale: SaleDto; onClose: () => void }) {
  const [days, setDays] = useState("30");
  const [phone, setPhone] = useState("");
  const [tried, setTried] = useState(false);
  const create = useMutation({
    mutationFn: () =>
      api.post<ReceiptLinkDto>(`/sales/${sale.id}/receipt-link`, {
        validDays: Number(days),
        ...(phone.trim() ? { smsTo: phone.trim() } : {}),
      }),
  });
  const phoneProblem = smsNumberProblem(phone);
  const sms = create.data ? receiptSmsText(create.data.sms) : null;
  const url = create.data ? `${window.location.origin}${create.data.path}` : null;
  return (
    <>
      <DialogHeader>
        <DialogTitle>Receipt link for the customer</DialogTitle>
        <DialogDescription>
          Anyone with the link can open this receipt (without the cashier&apos;s name) until it
          lapses. It is shown only once.
        </DialogDescription>
      </DialogHeader>
      {url && create.data ? (
        <div className="flex flex-col gap-2">
          <label htmlFor="receipt-link" className="text-sm font-medium">
            Link
          </label>
          <div className="flex gap-2">
            <Input id="receipt-link" readOnly value={url} className="font-mono text-xs" />
            <Button
              variant="outline"
              size="icon"
              aria-label="Copy the link"
              onClick={() =>
                void navigator.clipboard
                  .writeText(url)
                  .then(() => toast.success("Link copied"))
                  .catch(() => toast.error("Copy failed; select the link and copy it"))
              }
            >
              <Copy aria-hidden />
            </Button>
          </div>
          <p className="text-sm text-muted-foreground">
            Opens until {formatDateTime(create.data.expiresAt)}.
          </p>
          {sms ? <Alert tone={sms.ok ? "success" : "warning"} title={sms.text} /> : null}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <Field id="receipt-link-days" label="Opens for">
            <SelectControl
              id="receipt-link-days"
              value={days}
              onChange={setDays}
              placeholder="Days"
              options={[
                { value: "7", label: "7 days" },
                { value: "30", label: "30 days" },
                { value: "90", label: "90 days" },
              ]}
            />
          </Field>
          <Field
            id="receipt-link-sms"
            label="Also send by SMS to (optional)"
            hint="The customer's mobile number. It counts towards the month's SMS budget."
            error={tried && phoneProblem ? phoneProblem : undefined}
          >
            <Input
              id="receipt-link-sms"
              type="tel"
              inputMode="tel"
              autoComplete="off"
              placeholder="01712-345678"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              aria-invalid={tried && phoneProblem ? true : undefined}
            />
          </Field>
        </div>
      )}
      <FormError message={create.error ? errorMessage(create.error) : null} />
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          {url ? "Done" : "Cancel"}
        </Button>
        {url ? null : (
          <Button
            onClick={() => {
              setTried(true);
              if (!phoneProblem) create.mutate();
            }}
            disabled={create.isPending}
            aria-busy={create.isPending}
          >
            <Link2 aria-hidden />
            {phone.trim() ? "Make link and send" : "Make link"}
          </Button>
        )}
      </DialogFooter>
    </>
  );
}

/** POS-08, 09, 10, VAT-02: one sale — its items, payments, receipt, and what can be done with it. */
export function SalePage({ id }: { id: string }) {
  const holdActions = useLegalHoldActions();
  const { can, activeBranch } = useSession();
  const router = useRouter();
  const queryClient = useQueryClient();
  const sale = useSale(id);
  const slip = useWarrantySlip(id);
  const [printingSlip, setPrintingSlip] = useState(false);
  const [chosenWidth, setWidth] = useState<ReceiptWidth | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkKey, setLinkKey] = useState(0);
  const [eReceiptOpen, setEReceiptOpen] = useState(false);
  const [voidOpen, setVoidOpen] = useState(false);
  const printer = usePrinter();
  const voidSale = useMoneyMutation<SaleDto>();
  const reprint = useMutation({
    mutationFn: () => api.post<ReceiptDto>(`/sales/${id}/reprint`),
    onSuccess: async (receipt) => {
      void queryClient.invalidateQueries({ queryKey: saleKeys.receipt(id) });
      // The online receipt as a QR code, when the branch prints one (ORG-06).
      const link = receipt.layout?.showReceiptLinkQr
        ? await api.post<ReceiptLinkDto>(`/sales/${id}/receipt-link`, {}).catch(() => null)
        : null;
      printer.print(
        receipt,
        chosenWidth ?? receiptWidthOf(receipt),
        link ? `${window.location.origin}${link.path}` : null,
      );
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const crumbs = [{ label: "Sales", href: "/sales" }];
  if (sale.isPending) return <PageSkeleton />;
  if (sale.isError) {
    if (sale.error instanceof ApiError && sale.error.status === 404)
      return (
        <EmptyState
          icon={ReceiptText}
          title="Sale not found"
          description="It may be at a branch you cannot see, or the link is wrong."
          action={
            <Button variant="outline" onClick={() => router.push("/sales")}>
              All sales
            </Button>
          }
        />
      );
    return <ErrorState error={sale.error} onRetry={() => void sale.refetch()} />;
  }
  const data = sale.data;
  const today = businessDateOf(new Date());
  const returnedAny = data.lines.some((line) => line.returnedMilli > 0);
  const voidable =
    data.status === "completed" &&
    !returnedAny &&
    voidRule({ paid: true, saleBusinessDate: data.businessDate, today }) === "manager_pin";
  const atSaleBranch = activeBranch?.id === data.branch.id;
  const actions = [
    ...(can("sale.reprint") || can("pos.access")
      ? [
          {
            label: "Send e-receipt",
            icon: Send,
            onSelect: () => setEReceiptOpen(true),
          },
          {
            label: "Receipt link",
            icon: Link2,
            onSelect: () => {
              setLinkKey((key) => key + 1);
              setLinkOpen(true);
            },
          },
        ]
      : []),
    ...((slip.data?.lines.length ?? 0) > 0
      ? [
          {
            label: "Print warranty slip",
            icon: ShieldCheck,
            onSelect: () => {
              setPrintingSlip(true);
              window.addEventListener("afterprint", () => setPrintingSlip(false), { once: true });
              setTimeout(() => window.print(), 50);
            },
          },
        ]
      : []),
    ...(can("sale.void") && voidable
      ? [{ label: "Void sale", icon: Ban, destructive: true, onSelect: () => setVoidOpen(true) }]
      : []),
  ];

  return (
    <>
      {printingSlip && slip.data ? (
        <PrintRoot page="A5" margin="10mm">
          <WarrantySlipSheet slip={slip.data} />
        </PrintRoot>
      ) : null}
      <DocumentPage
        title={<span className="font-mono">{data.invoiceNo}</span>}
        breadcrumbs={[...crumbs, { label: data.invoiceNo }]}
        status={<SaleStatus sale={data} />}
        facts={[
          { label: "Sold", value: formatDateTime(data.soldAt) },
          {
            label: "Counter",
            value: `${data.branch.code} · ${data.terminal.code} · ${data.cashier.name}`,
          },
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
          ...(data.buyer
            ? [
                {
                  label: "Buyer",
                  value: (
                    <span className="flex flex-col">
                      <span>{data.buyer.name}</span>
                      <span className="text-xs text-muted-foreground">
                        {data.buyer.address}
                        {data.buyer.bin ? ` · BIN ${data.buyer.bin}` : ""}
                      </span>
                    </span>
                  ),
                },
              ]
            : []),
          { label: "Total", value: <Money value={paisa(data.totals.totalPaisa)} /> },
        ]}
        primaryAction={
          can("sale.return") && hasReturnable(data) ? (
            <Button asChild>
              <Link href={`/sales/${data.id}/return`}>
                <Undo2 aria-hidden />
                Return items
              </Link>
            </Button>
          ) : undefined
        }
        actions={[
          ...[
            ...(can("sale.reprint")
              ? [
                  {
                    label: "Print a copy",
                    icon: Printer,
                    disabled: reprint.isPending,
                    onSelect: () => reprint.mutate(),
                  },
                ]
              : []),
            ...actions,
          ],
          ...holdActions({
            subjectType: "document",
            documentType: "sale",
            subject: { id: data.id, label: data.invoiceNo },
          }),
        ]}
        tabs={[
          {
            value: "items",
            label: "Items",
            content: (
              <div className="flex flex-col gap-4">
                {data.status === "voided" ? (
                  <Alert tone="destructive" title="Voided">
                    Voided {data.voidedAt ? formatDateTime(data.voidedAt) : ""}
                    {data.voidReason ? `: ${data.voidReason}` : ""}. Stock, cash, credit and points
                    were put back.
                  </Alert>
                ) : null}
                <FiscalStampNotice stamp={data.fiscal} docNo={data.invoiceNo} docType="sale" />
                <SaleReview sale={data} />
                {returnedAny ? (
                  <Alert tone="info" title="Goods were returned">
                    {data.returns && data.returns.length > 0 ? (
                      <ul className="flex flex-col gap-1">
                        {data.returns.map((entry) => (
                          <li key={entry.id}>
                            <Link
                              href={`/sales/returns/${entry.id}`}
                              className="font-mono underline-offset-4 hover:underline"
                            >
                              {entry.number}
                            </Link>{" "}
                            · {formatDateTime(entry.returnedAt)} · paid back{" "}
                            <Money value={paisa(entry.refundPaisa)} className="text-inherit" />
                          </li>
                        ))}
                      </ul>
                    ) : (
                      "The marked lines were taken back."
                    )}
                  </Alert>
                ) : null}
                <Items
                  sale={data}
                  showCost={data.lines.some((line) => line.unitCostPaisa !== undefined)}
                />
                {data.notes ? (
                  <p className="text-sm">
                    <span className="text-muted-foreground">Note: </span>
                    {data.notes}
                  </p>
                ) : null}
              </div>
            ),
          },
          { value: "payments", label: "Payments", content: <Totals sale={data} /> },
          {
            value: "receipt",
            label: "Receipt",
            content: (
              <ReceiptTab
                sale={data}
                width={chosenWidth}
                onWidth={setWidth}
                onReprint={can("sale.reprint") ? () => reprint.mutate() : null}
                reprinting={reprint.isPending}
              />
            ),
          },
          {
            value: "details",
            label: "Details",
            content: (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Record</CardTitle>
                </CardHeader>
                <CardContent>
                  <Row label="Business day">{formatDate(data.businessDate)}</Row>
                  <Row label="Branch">
                    {data.branch.code} · {data.branch.name}
                  </Row>
                  <Row label="Shift">
                    {data.shift ? (
                      <Link href={`/shifts/${data.shift.id}`} className="font-mono hover:underline">
                        {data.shift.number}
                      </Link>
                    ) : (
                      "—"
                    )}
                  </Row>
                  <Row label="Paid by">{paidWith(data)}</Row>
                  <Row label="Rung up">
                    {data.origin === "offline" ? "Offline, uploaded later" : "Online"}
                  </Row>
                  <Row label="VAT registered">
                    {data.vatRegistered ? `Yes · BIN ${data.bin ?? "—"}` : "No"}
                  </Row>
                  {data.fiscal ? (
                    <Row label="Fiscal approval">
                      <FiscalStampValue stamp={data.fiscal} docNo={data.invoiceNo} docType="sale" />
                    </Row>
                  ) : null}
                  {data.voidFiscal ? (
                    <Row label="Void, fiscal">
                      <FiscalStampValue
                        stamp={data.voidFiscal}
                        docNo={data.invoiceNo}
                        docType="void"
                      />
                    </Row>
                  ) : null}
                  <Row label="Pricing check">
                    <span className="font-mono text-xs">{data.pricingHash.slice(0, 16)}</span>
                  </Row>
                </CardContent>
              </Card>
            ),
          },
        ]}
        timeline={{ entityType: "sale", entityId: data.id }}
      />
      <Dialog open={eReceiptOpen} onOpenChange={setEReceiptOpen}>
        <DialogContent>
          {eReceiptOpen ? (
            <EReceiptDialog sale={data} onClose={() => setEReceiptOpen(false)} />
          ) : null}
        </DialogContent>
      </Dialog>
      <Dialog open={linkOpen} onOpenChange={setLinkOpen}>
        <DialogContent>
          <ReceiptLinkDialog key={linkKey} sale={data} onClose={() => setLinkOpen(false)} />
        </DialogContent>
      </Dialog>
      <ApprovalDialog
        open={voidOpen}
        onOpenChange={setVoidOpen}
        type="void"
        title={`Void ${data.invoiceNo}`}
        approveLabel="Void the sale"
        details={{ saleId: data.id, totalPaisa: data.totals.totalPaisa }}
        description={
          <>
            The whole bill is cancelled: goods go back to stock, the cash comes out of the drawer,
            credit and points are reversed. The number stays, marked void. Only today&apos;s bills
            can be voided; older ones are returned.
          </>
        }
        onApproved={async (approval, reason) => {
          await voidSale.mutateAsync({
            path: `/sales/${data.id}/void`,
            body: { reason, approvalId: approval.id },
          });
          toast.success(`${data.invoiceNo} voided`);
        }}
      >
        {atSaleBranch ? null : (
          <Alert tone="warning" title={`Switch to ${data.branch.code} first`}>
            A sale is voided at its own branch, from a counter there.
          </Alert>
        )}
      </ApprovalDialog>
      {printer.node}
    </>
  );
}
