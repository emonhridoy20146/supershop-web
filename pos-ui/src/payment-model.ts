import {
  ceilToStep,
  paisa,
  PAYMENT_METHOD_LABELS,
  subtractPaisa,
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

/**
 * What is left to pay in cash before any cash is taken: the bill's cash total (net rounded to
 * the taka) less what card, wallet or credit already cover. Never below zero.
 */
export function cashDue(cashTotalPaisa: number, paidPaisa: number): number {
  return Math.max(0, subtractPaisa(paisa(cashTotalPaisa), paisa(paidPaisa)));
}
