import type {
  CreateSaleBody,
  PaymentMethod,
  PricedLine,
  PricingResult,
  ReceiptDto,
  ReceiptSettingsDto,
  SaleBuyer,
  SaleDto,
} from "@supershop/shared";
import { paisa, subtractPaisa } from "@supershop/shared";
import { PosDataError, type PosCustomer, type PosSession, type ReceiptHeader } from "./data-source";

/**
 * POS-28 (D-093, D-094): a web counter keeps selling through a short outage. A bill the server
 * could not be reached for is kept in the browser with the time it was sold and the prices the
 * counter charged, and is uploaded as `origin: "offline"` when the connection is back. The
 * invoice number is issued at upload, so the customer gets a provisional receipt.
 */

/** The request never reached the API (no network, or the API behind the web server is down). */
export function isUnreachable(error: unknown): boolean {
  return error instanceof PosDataError && [0, 502, 503, 504].includes(error.status);
}

/** Payments that need the server's balances; the server would refuse or could not check them. */
const NEEDS_SERVER: Partial<Record<PaymentMethod, string>> = {
  credit: "Credit (baki)",
  store_credit: "Store credit",
  gift_card: "Gift cards",
};

/** Why these payments cannot be taken without the server, or null when they can. */
export function offlinePaymentProblem(
  payments: readonly { readonly method: PaymentMethod }[],
): string | null {
  const names = [...new Set(payments.flatMap((payment) => NEEDS_SERVER[payment.method] ?? []))];
  if (names.length === 0) return null;
  return `The server cannot be reached. ${names.join(" and ")} cannot be taken offline; take another payment or try again when the connection is back.`;
}

/** The unit price the counter charged for an input line (its first priced, non-free part). */
function counterPriceOf(lines: readonly PricedLine[], lineId: string): number | null {
  const parts = lines.filter((line) => line.lineId === lineId || line.sourceLineId === lineId);
  const charged = parts.find((line) => !line.isReward) ?? parts[0];
  return charged ? charged.unitPricePaisa : null;
}

/** The sale as an offline upload: the time it was sold and each line's price at the counter. */
export function toOfflineSaleBody(
  body: CreateSaleBody,
  priced: readonly PricedLine[],
  soldAt: string,
): CreateSaleBody {
  return {
    ...body,
    origin: "offline",
    soldAt,
    lines: body.lines.map((line) => ({
      ...line,
      counterUnitPricePaisa: counterPriceOf(priced, line.id),
    })),
  };
}

/** What the provisional receipt shows instead of an invoice number. */
export function offlineReference(id: string): string {
  return `OFF-${id.replace(/-/g, "").slice(-8).toUpperCase()}`;
}

const OFFLINE_NOTE =
  "OFFLINE BILL - provisional receipt. The invoice number is given when the counter is back online; ask for a copy then.";

/** The receipt printed for a bill kept offline, from the counter's own pricing (not a tax invoice). */
export function offlineReceipt(input: {
  readonly id: string;
  readonly soldAt: string;
  readonly result: PricingResult;
  readonly session: PosSession;
  readonly terminalCode: string;
  readonly header: ReceiptHeader | null;
  readonly layout: ReceiptSettingsDto | undefined;
  readonly customer: PosCustomer | null;
  readonly buyer: SaleBuyer | null;
}): ReceiptDto {
  const { result, session } = input;
  const reference = offlineReference(input.id);
  const totals = result.totals;
  return {
    kind: "receipt",
    ...(input.layout
      ? {
          layout: {
            ...input.layout,
            headerText: [OFFLINE_NOTE, input.layout.headerText].filter(Boolean).join("\n"),
            showBarcode: false,
            showReceiptLinkQr: false,
          },
        }
      : {}),
    mushak: null,
    business: input.header?.business ?? {
      name: session.branch.name,
      address: null,
      phone: null,
      tradeLicenceNo: null,
    },
    branch: input.header?.branch ?? {
      code: session.branch.code,
      name: session.branch.name,
      address: null,
      phone: null,
    },
    invoiceNo: reference,
    soldAt: input.soldAt,
    businessDate: result.businessDate,
    terminalCode: input.terminalCode,
    cashierName: session.user.name,
    customer: input.customer
      ? { code: input.customer.code, name: input.customer.name, phone: input.customer.phone }
      : null,
    lines: result.lines.map((line) => ({
      lineNo: line.lineNo,
      sku: line.sku,
      name: line.name,
      qtyMilli: line.qtyMilli,
      unitPricePaisa: line.unitPricePaisa,
      mrpPaisa: line.mrpPaisa,
      discountPaisa: line.lineDiscountPaisa,
      netPaisa: line.netPaisa,
      vatRateBp: line.vatRateBp,
      vatPaisa: line.vatPaisa,
      isReward: line.isReward,
    })),
    charges: result.charges.map((charge) => ({
      name: charge.name,
      amountPaisa: charge.amountPaisa,
    })),
    totals: {
      subtotalPaisa: totals.subtotalPaisa,
      lineDiscountPaisa: totals.lineDiscountPaisa,
      billDiscountPaisa: totals.billDiscountPaisa,
      discountPaisa: totals.discountPaisa,
      chargesPaisa: totals.chargesPaisa,
      netPaisa: totals.netPaisa,
      vatPaisa: totals.vatPaisa,
      roundingPaisa: totals.roundingPaisa,
      totalPaisa: totals.totalPaisa,
      paidPaisa: totals.paidPaisa,
      changePaisa: totals.changePaisa,
      creditPaisa: totals.creditPaisa,
    },
    vatBreakdown: [],
    payments: result.payments.map((payment) => ({
      method: payment.method,
      amountPaisa: payment.amountPaisa,
      reference: payment.reference ? payment.reference.slice(-4) : null,
    })),
    savingsPaisa: result.savings.totalPaisa,
    points: input.customer
      ? { earned: result.points.earned, redeemed: result.points.redeemed }
      : null,
    status: "completed",
    duplicate: false,
    printCount: 0,
    barcode: reference,
    buyer: input.buyer,
  };
}

/** A completed bill as the counter shows it, whether the server has it yet or not. */
export interface PaidBill {
  readonly id: string;
  /** The invoice number, or the provisional reference of an offline bill. */
  readonly invoiceNo: string;
  readonly offline: boolean;
  readonly totalPaisa: number;
  readonly paidPaisa: number;
  readonly changePaisa: number;
  readonly pointsEarned: number;
  readonly customerName: string | null;
  readonly cashPaid: boolean;
  /** POS-27: change kept for the customer (part of `changePaisa`); null when all was handed back. */
  readonly changeCredit: {
    readonly to: "wallet" | "points";
    readonly amountPaisa: number;
    readonly points: number | null;
  } | null;
  /** An offline bill's provisional receipt (online bills fetch theirs from the server). */
  readonly receipt: ReceiptDto | null;
}

/** POS-27: "kept in the wallet", "kept as 5 points". */
export function changeKeptText(credit: NonNullable<PaidBill["changeCredit"]>): string {
  if (credit.to === "wallet") return "kept in the wallet";
  return `kept as ${credit.points ?? 0} points`;
}

/** The cash handed back: the change less what was kept for the customer. */
export function handBackOf(bill: Pick<PaidBill, "changePaisa" | "changeCredit">): number {
  return subtractPaisa(paisa(bill.changePaisa), paisa(bill.changeCredit?.amountPaisa ?? 0));
}

export function paidBillOfSale(sale: SaleDto): PaidBill {
  return {
    id: sale.id,
    invoiceNo: sale.invoiceNo,
    offline: false,
    totalPaisa: sale.totals.totalPaisa,
    paidPaisa: sale.totals.paidPaisa,
    changePaisa: sale.totals.changePaisa,
    pointsEarned: sale.points.earned,
    customerName: sale.customer?.name ?? null,
    cashPaid: sale.payments.some((payment) => payment.method === "cash"),
    changeCredit: sale.changeCredit ?? null,
    receipt: null,
  };
}

export function paidBillOfReceipt(id: string, receipt: ReceiptDto): PaidBill {
  return {
    id,
    invoiceNo: receipt.invoiceNo,
    offline: true,
    totalPaisa: receipt.totals.totalPaisa,
    paidPaisa: receipt.totals.paidPaisa,
    changePaisa: receipt.totals.changePaisa,
    pointsEarned: receipt.points?.earned ?? 0,
    customerName: receipt.customer?.name ?? null,
    cashPaid: receipt.payments.some((payment) => payment.method === "cash"),
    changeCredit: null,
    receipt,
  };
}
