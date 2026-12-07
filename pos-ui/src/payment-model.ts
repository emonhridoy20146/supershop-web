import {
  ceilToStep,
  formatBDT,
  GIFT_CARD_STATUS_LABELS,
  maskGiftCardCode,
  paisa,
  PAYMENT_METHOD_LABELS,
  subtractPaisa,
  type GiftCardBalanceDto,
  type PaymentMethod,
  type PricingRules,
} from "@supershop/shared";
import type { PosCustomer } from "./data-source";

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
