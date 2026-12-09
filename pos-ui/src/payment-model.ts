import {
  ceilToStep,
  formatBDT,
  GIFT_CARD_STATUS_LABELS,
  maskGiftCardCode,
  paisa,
  PAYMENT_METHOD_LABELS,
  subtractPaisa,
  type CartPayment,
  type GiftCardBalanceDto,
  type PaymentIntentDto,
  type PaymentMethod,
  type PricingRules,
} from "@supershop/shared";
import type { PosCustomer, PosDataSource } from "./data-source";

/** Quick cash buttons (05 §9): exact, then the next ৳50, ৳100, ৳500 and ৳1,000 above it. */
export function quickCashAmounts(due: number): number[] {
  if (due <= 0) return [];
  const amounts = [
    due,
    ...[5000, 10_000, 50_000, 100_000].map((step) => ceilToStep(paisa(due), step)),
  ];
  return [...new Set(amounts)].sort((a, b) => a - b);
}

export interface MethodOption {
  readonly method: PaymentMethod;
  readonly label: string;
  /** Why it cannot be used for this bill; null when it can. */
  readonly unavailable: string | null;
  /** A transaction id, approval code or reference must be typed. */
  readonly needsReference: boolean;
}

const COUNTER_METHODS: readonly PaymentMethod[] = [
  "cash",
  "bkash",
  "nagad",
  "rocket",
  "card",
  "bangla_qr",
  "bank",
  "credit",
  "points",
  "store_credit",
  "gift_card",
];

/** The methods the counter offers and whether this bill's customer can use each (POS-05). */
export function methodOptions(
  customer: PosCustomer | null,
  rules: PricingRules,
  enabled: readonly PaymentMethod[] | null = null,
): MethodOption[] {
  return COUNTER_METHODS.map((method) => {
    let unavailable: string | null = null;
    if (enabled && !enabled.includes(method)) {
      unavailable = "Not taken at this branch";
    } else if (method === "credit") {
      if (!customer) unavailable = "Attach the customer first";
      else if (customer.pricing.creditAvailablePaisa == null) unavailable = "No credit account";
    } else if (method === "points") {
      if (!rules.loyalty) unavailable = "Loyalty is off";
      else if (!customer) unavailable = "Attach the customer first";
      else if ((customer.pricing.pointsBalance ?? 0) < rules.loyalty.minRedeemPoints)
        unavailable = "Not enough points";
    } else if (method === "store_credit") {
      if (!customer) unavailable = "Attach the customer first";
      else if (customer.storeCreditPaisa <= 0) unavailable = "No store credit";
    }
    return {
      method,
      label: PAYMENT_METHOD_LABELS[method],
      unavailable,
      needsReference: !["cash", "credit", "points", "store_credit"].includes(method),
    };
  });
}

/** The label of the reference field for a method. */
export function referenceLabel(method: PaymentMethod): string {
  if (method === "card") return "Approval code";
  if (method === "gift_card") return "Gift card number";
  return "Transaction ID";
}

/** What to say when the reference is missing. */
export function referenceMissing(method: PaymentMethod): string {
  if (method === "card") return "Enter the card approval code";
  if (method === "gift_card") return "Scan or type the gift card number";
  return "Enter the transaction ID";
}

/** Methods that ask for the card's first digits: a card (for offers) and bank reward points. */
export function takesCardBin(method: PaymentMethod): boolean {
  return method === "card" || method === "bank_points";
}

/**
 * PRC-14/16 (D-191): what is wrong with the typed first card digits, or null. Bank reward points
 * need them (they find the bank that pays); a card offer may go without.
 */
export function cardBinProblem(method: PaymentMethod, cardBin: string): string | null {
  if (!takesCardBin(method)) return null;
  if (cardBin === "")
    return method === "bank_points"
      ? "Enter the first card digits: they find the bank that pays the points"
      : null;
  return /^\d{4,8}$/.test(cardBin) ? null : "Only the first 4 to 8 card digits";
}

/** A payment's reference as the counter shows it: a gift card only by its last four digits. */
export function referenceText(method: PaymentMethod, reference: string | null): string | null {
  if (!reference) return null;
  return method === "gift_card" ? maskGiftCardCode(reference.slice(-4)) : reference;
}

/**
 * POS-23: why a looked-up card cannot pay `amountPaisa`, or null when it can. Only an active card
 * with enough balance pays; the server checks again when the sale is saved.
 */
export function giftCardProblem(card: GiftCardBalanceDto, amountPaisa: number): string | null {
  if (card.status !== "active")
    return `${card.maskedCode} cannot pay: ${GIFT_CARD_STATUS_LABELS[card.status].toLowerCase()}`;
  if (card.balancePaisa <= 0) return `${card.maskedCode} is empty`;
  if (amountPaisa > card.balancePaisa)
    return `${card.maskedCode} holds ${formatBDT(paisa(card.balancePaisa))}; take the rest another way`;
  return null;
}

/** How much to take from a card when no amount is typed: what is due, up to its balance. */
export function giftCardAmount(card: GiftCardBalanceDto, duePaisa: number): number {
  return Math.max(0, Math.min(card.balancePaisa, duePaisa));
}

/**
 * What is left to pay in cash before any cash is taken: the bill's cash total (net rounded to
 * the taka) less what card, wallet or credit already cover. Never below zero.
 */
export function cashDue(cashTotalPaisa: number, paidPaisa: number): number {
  return Math.max(0, subtractPaisa(paisa(cashTotalPaisa), paisa(paidPaisa)));
}

// Dynamic Bangla QR (POS-25, D-170) --------------------------------------------------------------

/** How often the counter asks whether the customer has paid the QR on the screen. */
export const QR_POLL_MS = 2_000;
const MS_PER_SECOND = 1_000;
const SECONDS_PER_MINUTE = 60;
const SECONDS_DIGITS = 2;

/**
 * Whether Bangla QR is taken with a QR of the bill amount: the branch has a merchant account
 * and the counter can reach the server. Otherwise the static code and a typed transaction id.
 */
export function usesDynamicQr(
  method: PaymentMethod,
  dynamicBanglaQr: boolean | undefined,
  source: Pick<PosDataSource, "banglaQr" | "mode">,
  online: boolean,
): boolean {
  const reachable = source.mode === "online" && source.banglaQr !== undefined && online;
  return method === "bangla_qr" && dynamicBanglaQr === true && reachable;
}

/** Whole seconds a QR is still good for, never below zero. */
export function qrSecondsLeft(expiresAt: string, nowMs: number): number {
  return Math.max(0, Math.floor((Date.parse(expiresAt) - nowMs) / MS_PER_SECOND));
}

/** "4:05" */
export function countdownText(seconds: number): string {
  const minutes = Math.floor(seconds / SECONDS_PER_MINUTE);
  const rest = String(seconds % SECONDS_PER_MINUTE).padStart(SECONDS_DIGITS, "0");
  return `${minutes}:${rest}`;
}

/** The bill payment a paid QR makes: its exact amount, the transaction id as the reference. */
export function qrPayment(intent: PaymentIntentDto): CartPayment {
  return {
    id: intent.id,
    method: "bangla_qr" as const,
    amountPaisa: intent.amountPaisa,
    reference: intent.transactionId,
    cardBin: null,
    intentId: intent.id,
  };
}

/** Where a QR on the screen stands, as the counter acts on it. */
export type QrPhase = "waiting" | "paid" | "over";

export function qrPhase(intent: PaymentIntentDto, nowMs: number): QrPhase {
  if (intent.status === "paid") return "paid";
  if (intent.status === "pending" || intent.status === "created")
    return qrSecondsLeft(intent.expiresAt, nowMs) > 0 ? "waiting" : "over";
  return "over";
}

/** What the counter says once a QR can no longer be paid. */
export function qrOverText(intent: PaymentIntentDto): string {
  if (intent.status === "cancelled") return "This QR was cancelled.";
  if (intent.status === "failed")
    return intent.failureReason
      ? `The payment did not go through: ${intent.failureReason}`
      : "The payment did not go through.";
  return "This QR ran out before it was paid. Show a new one.";
}

/**
 * POS-34: what a card of this BIN pays once its card offer applies — the bill priced with a card
 * payment of that BIN for everything due, less what the other payments already cover. Null when
 * nothing is due or the bill cannot be priced.
 */
export function cardNetDue(
  price: (
    payments: readonly CartPayment[],
  ) => { readonly totals: { readonly totalPaisa: number } } | null,
  payments: readonly CartPayment[],
  bin: string,
  duePaisa: number,
  paidPaisa: number,
): number | null {
  if (duePaisa <= 0) return null;
  const priced = price([
    ...payments,
    { method: "card", amountPaisa: duePaisa, reference: null, cardBin: bin },
  ]);
  if (!priced) return null;
  return Math.max(0, subtractPaisa(paisa(priced.totals.totalPaisa), paisa(paidPaisa)));
}
