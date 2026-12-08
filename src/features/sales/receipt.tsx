"use client";

import {
  formatBDT,
  formatQty,
  lineAmount,
  milliQty,
  PAYMENT_METHOD_LABELS,
  paisa,
  type ReceiptDto,
} from "@supershop/shared";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { BarcodeSvg } from "@/components/barcode-svg";
import { PrintRoot } from "@/components/print-root";
import { fiscalLines, QrSvg } from "@supershop/pos-ui";
import { cn } from "@/lib/cn";
import { formatDate, formatDateTime, formatPercent } from "@/lib/format";

export const RECEIPT_WIDTHS = {
  "80": { label: "80 mm roll", page: "80mm auto", paper: "w-[72mm]" },
  "58": { label: "58 mm roll", page: "58mm auto", paper: "w-[48mm]" },
} as const;
export type ReceiptWidth = keyof typeof RECEIPT_WIDTHS;

const money = (value: number) => formatBDT(paisa(value), { symbol: false });

function Line({
  label,
  value,
  strong,
  indent,
}: {
  label: ReactNode;
  value: ReactNode;
  strong?: boolean;
  indent?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex justify-between gap-2",
        strong && "text-[11pt] font-bold",
        indent && "pl-[3mm]",
      )}
    >
      <span className="min-w-0">{label}</span>
      <span className="shrink-0 tabular-nums">{value}</span>
    </div>
  );
}

function Rule() {
  return <div className="my-1 border-t border-dashed border-ink" />;
}

/**
 * A sale's receipt as the thermal printer prints it (POS-08): the Mushak-6.3 tax invoice layout
 * for a VAT-registered business (VAT-02), else a plain receipt. Black on white in every theme.
 */
export function ReceiptPaper({
  receipt,
  width = "80",
  className,
  linkUrl,
}: {
  receipt: ReceiptDto;
  width?: ReceiptWidth;
  className?: string;
  /** The online receipt, printed as a QR code when the branch turns that on (ORG-06). */
  linkUrl?: string | null;
}) {
  const { totals } = receipt;
  const layout = receipt.layout;
  const showSavings = layout?.showSavings ?? true;
  const showPoints = layout?.showPoints ?? true;
  return (
    <div
      className={cn(
        "relative bg-paper p-[3mm] font-mono text-[8.5pt] leading-snug text-ink",
        RECEIPT_WIDTHS[width].paper,
        className,
      )}
    >
      {receipt.status === "voided" || receipt.duplicate ? (
        <p className="mb-1 border border-ink py-0.5 text-center font-bold tracking-widest">
          {receipt.status === "voided"
            ? "VOID — NOT A SALE"
            : `DUPLICATE (copy ${receipt.printCount})`}
        </p>
      ) : null}
      <div className="flex flex-col items-center text-center">
        <p className="text-[11pt] font-bold">
          {receipt.mushak?.registeredName ?? receipt.business.name}
        </p>
        <p>{receipt.branch.name}</p>
        {(receipt.mushak?.registeredAddress ??
        receipt.branch.address ??
        receipt.business.address) ? (
          <p>
            {receipt.mushak?.registeredAddress ??
              receipt.branch.address ??
              receipt.business.address}
          </p>
        ) : null}
        {(receipt.branch.phone ?? receipt.business.phone) ? (
          <p>Phone {receipt.branch.phone ?? receipt.business.phone}</p>
        ) : null}
        {receipt.business.tradeLicenceNo ? (
          <p>Trade licence {receipt.business.tradeLicenceNo}</p>
        ) : null}
        {layout?.headerText ? (
          <p className="mt-1 break-words whitespace-pre-line">{layout.headerText}</p>
        ) : null}
        {receipt.mushak ? (
          <>
            <p className="mt-1">BIN {receipt.mushak.bin ?? "—"}</p>
            <p className="font-bold">TAX INVOICE · {receipt.mushak.form}</p>
          </>
        ) : (
          <p className="mt-1 font-bold">CASH MEMO</p>
        )}
      </div>
      <Rule />
      <Line label="Invoice" value={receipt.invoiceNo} />
      <Line label="Date" value={formatDateTime(receipt.soldAt)} />
      {receipt.businessDate !== receipt.soldAt.slice(0, 10) ? (
        <Line label="Business day" value={formatDate(receipt.businessDate)} />
      ) : null}
      <Line
        label="Counter"
        value={`${receipt.terminalCode}${receipt.cashierName && (layout?.showCashier ?? true) ? ` · ${receipt.cashierName}` : ""}`}
      />
      {receipt.customer ? (
        <Line
          label="Customer"
          value={`${receipt.customer.name}${receipt.customer.phone ? ` · ${receipt.customer.phone}` : ""}`}
        />
      ) : null}
      {receipt.buyer ? (
        <div className="mt-1">
          <p className="font-bold">Buyer</p>
          <p className="break-words">{receipt.buyer.name}</p>
          <p className="break-words">{receipt.buyer.address}</p>
          <p>BIN {receipt.buyer.bin ?? "—"}</p>
        </div>
      ) : null}
      <Rule />
      <ol className="flex flex-col gap-1">
        {receipt.lines.map((line) => (
          <li key={line.lineNo}>
            <p className="break-words">
              {line.lineNo}. {line.name}
            </p>
            <Line
              indent
              label={`${formatQty(milliQty(line.qtyMilli))} × ${money(line.unitPricePaisa)}`}
              value={money(lineAmount(paisa(line.unitPricePaisa), milliQty(line.qtyMilli)))}
            />
            {line.isReward ? (
              <Line
                indent
                label="Free with the offer (100% off)"
                value={`-${money(line.discountPaisa)}`}
              />
            ) : line.discountPaisa > 0 ? (
              <Line indent label="Discount" value={`-${money(line.discountPaisa)}`} />
            ) : null}
            {line.mrpPaisa !== null && line.mrpPaisa > line.unitPricePaisa ? (
              <p className="pl-[3mm]">MRP {money(line.mrpPaisa)}</p>
            ) : null}
            {line.vatExempt ? (
              <p className="pl-[3mm]">VAT exempt</p>
            ) : receipt.mushak && line.vatRateBp > 0 ? (
              <p className="pl-[3mm]">
                VAT {formatPercent(line.vatRateBp)} incl. {money(line.vatPaisa)}
              </p>
            ) : null}
          </li>
        ))}
      </ol>
      {receipt.charges.length > 0 ? (
        <>
          <Rule />
          {receipt.charges.map((charge) => (
            <div key={`${charge.type ?? "charge"}-${charge.name}`}>
              <Line label={charge.name} value={money(charge.amountPaisa)} />
              {/* VAT-22: a delivery charge is its own VATable line, printed like an item's VAT. */}
              {receipt.mushak && charge.vatRateBp !== undefined && charge.vatRateBp > 0 ? (
                <p className="pl-[3mm]">
                  VAT {formatPercent(charge.vatRateBp)} incl. {money(charge.vatPaisa ?? 0)}
                </p>
              ) : null}
            </div>
          ))}
        </>
      ) : null}
      <Rule />
      <Line label="Subtotal" value={money(totals.subtotalPaisa)} />
      {totals.discountPaisa > 0 ? (
        <Line label="Discount" value={`-${money(totals.discountPaisa)}`} />
      ) : null}
      {totals.chargesPaisa > 0 ? <Line label="Charges" value={money(totals.chargesPaisa)} /> : null}
      {totals.roundingPaisa !== 0 ? (
        <Line label="Rounding" value={money(totals.roundingPaisa)} />
      ) : null}
      <Line label="TOTAL ৳" value={money(totals.totalPaisa)} strong />
      {receipt.mushak ? (
        <>
          <Rule />
          {receipt.vatBreakdown.map((rate) => (
            <Line
              key={rate.vatRateBp}
              label={`VAT ${formatPercent(rate.vatRateBp)} on ${money(rate.netPaisa)}`}
              value={money(rate.vatPaisa)}
            />
          ))}
          <Line label="Total VAT included" value={money(totals.vatPaisa)} />
        </>
      ) : null}
      <Rule />
      {receipt.payments.map((payment, index) => (
        <Line
          key={`${payment.method}-${index}`}
          label={`${PAYMENT_METHOD_LABELS[payment.method]}${payment.reference ? ` ${payment.reference}` : ""}`}
          value={money(payment.amountPaisa)}
        />
      ))}
      {totals.changePaisa > 0 ? <Line label="Change" value={money(totals.changePaisa)} /> : null}
      {totals.creditPaisa > 0 ? (
        <Line label="On credit (baki)" value={money(totals.creditPaisa)} />
      ) : null}
      {(showSavings && receipt.savingsPaisa > 0) || (showPoints && receipt.points) ? (
        <Rule />
      ) : null}
      {showSavings && receipt.savingsPaisa > 0 ? (
        <p className="text-center font-bold">You saved ৳{money(receipt.savingsPaisa)}</p>
      ) : null}
      {showPoints && receipt.points ? (
        <p className="text-center">
          Points earned {receipt.points.earned}
          {receipt.points.redeemed > 0 ? ` · used ${receipt.points.redeemed}` : ""}
        </p>
      ) : null}
      <Rule />
      {fiscalLines(receipt.fiscal).map((line) => (
        <p key={line} className="text-center font-mono">
          {line}
        </p>
      ))}
      {(layout?.showBarcode ?? true) ? (
        <BarcodeSvg code={receipt.barcode} className="mx-auto h-[14mm] w-[90%]" />
      ) : null}
      {linkUrl && layout?.showReceiptLinkQr ? (
        <div className="mt-2 flex flex-col items-center gap-1">
          <QrSvg text={linkUrl} label="QR code of the online receipt" className="w-[28mm]" />
          <p className="text-center">Scan to keep this receipt on your phone</p>
        </div>
      ) : null}
      <p className="mt-1 text-center whitespace-pre-line">
        {layout ? layout.footerText : "Thank you. Please keep this receipt for returns."}
      </p>
    </div>
  );
}

/** The roll width the sale's branch prints on (ORG-06). */
export function receiptWidthOf(receipt: Pick<ReceiptDto, "layout">): ReceiptWidth {
  return receipt.layout?.paperWidthMm === 58 ? "58" : "80";
}

/** Sends the receipt to the printer at the chosen roll width. */
export function PrintReceipt({
  receipt,
  width,
  linkUrl,
}: {
  receipt: ReceiptDto;
  width: ReceiptWidth;
  linkUrl?: string | null;
}) {
  return (
    <PrintRoot page={RECEIPT_WIDTHS[width].page} margin="0">
      <ReceiptPaper receipt={receipt} width={width} linkUrl={linkUrl ?? null} />
    </PrintRoot>
  );
}

/** Prints a receipt as soon as it is rendered, then forgets it. */
export function usePrinter() {
  const [job, setJob] = useState<{
    receipt: ReceiptDto;
    width: ReceiptWidth;
    linkUrl: string | null;
  } | null>(null);
  useEffect(() => {
    if (!job) return;
    const done = () => setJob(null);
    window.addEventListener("afterprint", done, { once: true });
    const frame = window.requestAnimationFrame(() => window.print());
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("afterprint", done);
    };
  }, [job]);
  const print = useCallback(
    (receipt: ReceiptDto, width: ReceiptWidth, linkUrl: string | null = null) =>
      setJob({ receipt, width, linkUrl }),
    [],
  );
  return {
    print,
    node: job ? (
      <PrintReceipt receipt={job.receipt} width={job.width} linkUrl={job.linkUrl} />
    ) : null,
  };
}
