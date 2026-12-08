import {
  addBusinessDays,
  INVESTOR_PAYMENT_ACCOUNT_TYPES,
  paisa,
  subtractPaisa,
  type CashAccountDto,
  type InvestorPaymentMethod,
  type InvestorSettlementDto,
  type InvestorSettlementStatus,
  type InvestorStoreDto,
  type Paisa,
} from "@supershop/shared";
import { formatDate } from "@/lib/format";
import type { Tone } from "./investor-model";

/**
 * FRN-03 (D-221): the settlement screens' rules — which period comes next, what a draft may
 * cover, who may approve, cancel or pay, which accounts a payment may use, and the words for
 * what is owed.
 */

const NOTE_MAX = 1000;
const REFERENCE_MAX = 80;

const tooLong = (value: string, max: number) => value.trim().length > max;
/** A cost shown as the minus it is in the working. */
const minus = (amount: number) => subtractPaisa(paisa(0), paisa(amount));
const atMost = (max: number) => `At most ${max} characters`;

export const SETTLEMENT_STATUS_TONES: Readonly<Record<InvestorSettlementStatus, Tone>> = {
  draft: "neutral",
  approved: "warning",
  paid: "success",
  cancelled: "neutral",
};

// What is owed --------------------------------------------------------------------------------

export interface NetView {
  readonly label: string;
  /** Never negative: the label says which way the money goes. */
  readonly amount: Paisa;
  readonly direction: "to_investor" | "from_investor" | "none";
}

/** Who pays whom, for the business (staff) and for the investor (the portal). */
const NET_LABELS = {
  business: { to_investor: "Pay the investor", from_investor: "The investor pays us" },
  investor: { to_investor: "The business pays you", from_investor: "You pay the business" },
} as const;

/** Positive net: the business pays the investor; negative: the investor pays the business. */
export function netView(netPaisa: number, forInvestor = false): NetView {
  const labels = NET_LABELS[forInvestor ? "investor" : "business"];
  if (netPaisa > 0)
    return { label: labels.to_investor, amount: paisa(netPaisa), direction: "to_investor" };
  if (netPaisa < 0)
    return {
      label: labels.from_investor,
      amount: subtractPaisa(paisa(0), paisa(netPaisa)),
      direction: "from_investor",
    };
  return { label: "Nothing to pay", amount: paisa(0), direction: "none" };
}

// The next period -------------------------------------------------------------------------------

type Period = Pick<InvestorSettlementDto, "status" | "periodTo">;

/** The day after the latest live settlement, or the agreement's first day. */
export function nextPeriodFrom(
  store: Pick<InvestorStoreDto, "startsOn">,
  settlements: readonly Period[],
): string {
  const last = settlements
    .filter((settlement) => settlement.status !== "cancelled")
    .map((settlement) => settlement.periodTo)
    .sort()
    .at(-1);
  return last ? addBusinessDays(last, 1) : store.startsOn;
}

/** A draft waits for its approval; only one at a time per agreement. */
export const openDraft = <T extends Pick<InvestorSettlementDto, "status">>(
  settlements: readonly T[],
): T | undefined => settlements.find((settlement) => settlement.status === "draft");

/** The last closed day a settlement may reach: yesterday, or the agreement's end if earlier. */
export function lastClosedDay(store: Pick<InvestorStoreDto, "endsOn">, today: string): string {
  const yesterday = addBusinessDays(today, -1);
  return store.endsOn !== null && store.endsOn < yesterday ? store.endsOn : yesterday;
}

/** Up to the end of last month when the period reaches it; otherwise the last closed day. */
export function defaultPeriodTo(
  store: Pick<InvestorStoreDto, "endsOn">,
  from: string,
  today: string,
): string {
  const lastClosed = lastClosedDay(store, today);
  const lastMonthEnd = addBusinessDays(`${today.slice(0, "YYYY-MM".length)}-01`, -1);
  return lastMonthEnd >= from && lastMonthEnd <= lastClosed ? lastMonthEnd : lastClosed;
}

/** Nothing to settle yet: the next period would start after the last closed day. */
export const nothingToSettle = (from: string, lastClosed: string) => from > lastClosed;

export interface DraftForm {
  readonly storeId: string;
  readonly periodTo: string;
  readonly note: string;
}

export function draftProblems(
  form: DraftForm,
  store: Pick<InvestorStoreDto, "endsOn"> | null,
  from: string | null,
  today: string,
): Record<string, string> {
  const problems: Record<string, string> = {};
  if (!form.storeId || !store) problems.storeId = "Choose the investor store";
  if (!form.periodTo) problems.periodTo = "Enter the last day the settlement covers";
  else if (form.periodTo >= today) problems.periodTo = "Settle closed days only: up to yesterday";
  else if (from && form.periodTo < from)
    problems.periodTo = `The period starts on ${formatDate(from)}: end it on that day or later`;
  else if (store?.endsOn && form.periodTo > store.endsOn)
    problems.periodTo = `The agreement ended on ${formatDate(store.endsOn)}`;
  if (tooLong(form.note, NOTE_MAX)) problems.note = atMost(NOTE_MAX);
  return problems;
}

export function draftBody(id: string, form: DraftForm) {
  return {
    id,
    investorStoreId: form.storeId,
    periodTo: form.periodTo,
    note: form.note.trim() || null,
  };
}

// Who may do what -------------------------------------------------------------------------------

/** A draft is approved by someone other than the person who drafted it (maker-checker). */
export function approvalState(
  settlement: Pick<InvestorSettlementDto, "status" | "createdBy">,
  meId: string,
): "approve" | "own_draft" | "none" {
  if (settlement.status !== "draft") return "none";
  return settlement.createdBy.id === meId ? "own_draft" : "approve";
}

/** Only a draft or an approved, unpaid settlement can be cancelled (the API also asks the latest). */
export const canCancel = (settlement: Pick<InvestorSettlementDto, "status" | "payment">) =>
  settlement.status === "draft" || (settlement.status === "approved" && !settlement.payment);

/** An approved settlement with money to move waits for its payment. */
export const canPay = (settlement: Pick<InvestorSettlementDto, "status" | "netPaisa">) =>
  settlement.status === "approved" && settlement.netPaisa !== 0;

export function cancelProblems(reason: string): Record<string, string> {
  if (!reason.trim()) return { reason: "Say why it is cancelled" };
  return tooLong(reason, NOTE_MAX) ? { reason: atMost(NOTE_MAX) } : {};
}

// Payment ---------------------------------------------------------------------------------------

export interface PaymentForm {
  readonly paidOn: string;
  readonly method: InvestorPaymentMethod;
  readonly cashAccountId: string;
  readonly reference: string;
  readonly note: string;
}

export const emptyPayment = (today: string): PaymentForm => ({
  paidOn: today,
  method: "bank",
  cashAccountId: "",
  reference: "",
  note: "",
});

/** The active accounts of the method's type that the store's branch may use. */
export function paymentAccounts(
  accounts: readonly CashAccountDto[],
  method: InvestorPaymentMethod,
  branchId: string,
): CashAccountDto[] {
  const type = INVESTOR_PAYMENT_ACCOUNT_TYPES[method];
  return accounts.filter(
    (account) =>
      account.isActive &&
      account.type === type &&
      (account.branch === null || account.branch.id === branchId),
  );
}

export function paymentProblems(
  form: PaymentForm,
  approvedOn: string,
  today: string,
): Record<string, string> {
  const problems: Record<string, string> = {};
  if (!form.paidOn) problems.paidOn = "Enter the day of the payment";
  else if (form.paidOn > today) problems.paidOn = "It cannot be in the future";
  else if (form.paidOn < approvedOn)
    problems.paidOn = `It cannot be before the approval on ${formatDate(approvedOn)}`;
  if (!form.cashAccountId) problems.cashAccountId = "Choose the account";
  if (!form.reference.trim()) problems.reference = "Enter the transfer or voucher reference";
  else if (tooLong(form.reference, REFERENCE_MAX)) problems.reference = atMost(REFERENCE_MAX);
  if (tooLong(form.note, NOTE_MAX)) problems.note = atMost(NOTE_MAX);
  return problems;
}

export function paymentBody(id: string, form: PaymentForm) {
  return {
    id,
    paidOn: form.paidOn,
    method: form.method,
    cashAccountId: form.cashAccountId,
    reference: form.reference.trim(),
    note: form.note.trim() || null,
  };
}

// The calculation ---------------------------------------------------------------------------------

export interface CalculationLine {
  readonly key: string;
  readonly label: string;
  readonly amount: number;
  /** A subtotal is shown in bold. */
  readonly total?: boolean;
}

/** The settlement's working, top to bottom, as on the signed statement. */
export function calculationLines(settlement: InvestorSettlementDto): CalculationLine[] {
  const { figures } = settlement;
  return [
    { key: "net-sales", label: "Net sales", amount: figures.netSalesPaisa },
    { key: "cost", label: "Cost of sales", amount: minus(figures.costOfSalesPaisa) },
    { key: "rebates", label: "Supplier rebates", amount: figures.rebatesPaisa },
    {
      key: "gross",
      label: "Gross profit of the period",
      amount: figures.grossProfitPaisa,
      total: true,
    },
    {
      key: "late",
      label: "Posted late into periods already settled",
      amount: settlement.priorAdjustmentPaisa,
    },
    {
      key: "loss-in",
      label: "Loss brought forward",
      amount: settlement.lossBroughtForwardPaisa,
    },
    {
      key: "profit",
      label: "Profit to share",
      amount: settlement.profitForSharePaisa,
      total: true,
    },
    { key: "share", label: "The investor's share", amount: settlement.sharePaisa },
    { key: "charges", label: "Charges to the investor", amount: minus(settlement.chargesPaisa) },
    { key: "net", label: "Net", amount: settlement.netPaisa, total: true },
  ];
}

/** The approval day as the API counts it (the UTC date of the approval), the earliest a payment may be dated. */
export const approvedOnOf = (settlement: Pick<InvestorSettlementDto, "approvedAt">) =>
  settlement.approvedAt ? settlement.approvedAt.slice(0, "YYYY-MM-DD".length) : "";

/** The loss left for the next period, as the positive amount the words "a loss of" need. */
export const carriedLoss = (settlement: Pick<InvestorSettlementDto, "lossCarriedPaisa">) =>
  minus(settlement.lossCarriedPaisa);
