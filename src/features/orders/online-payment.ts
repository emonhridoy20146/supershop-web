/**
 * Online prepayment of orders (ONL-14, INT-01, D-170): how each way of paying an order reads to
 * staff and to the shopper, and the rules of the pay page (where to send the browser, when to ask
 * the server again). Pure; shared by the storefront, the pay page and the order screens.
 */
import {
  formatBDT,
  paisa,
  type OrderOnlinePaymentDto,
  type OrderPaymentMethod,
  type PublicOrderPaymentDto,
} from "@supershop/shared";

/** A short label for lists (the order board). */
export const ORDER_PAYMENT_SHORT: Readonly<Record<OrderPaymentMethod, string>> = {
  cod: "COD",
  credit: "Credit",
  online: "Online",
};

/** How staff read the way an order is paid. */
export const ORDER_PAYMENT_LABELS: Readonly<Record<OrderPaymentMethod, string>> = {
  cod: "Cash on delivery",
  credit: "Customer's credit account",
  online: "Paid online (bKash, Nagad or card)",
};

/** What the rider takes at the door. */
export const ORDER_PAYMENT_AT_DOOR: Readonly<Record<OrderPaymentMethod, string>> = {
  cod: "Cash to collect",
  credit: "On credit: collect nothing",
  online: "Paid online: collect nothing",
};

/**
 * The pay page's address on this site. The API builds an absolute link from its configured web
 * address; the browser stays on the address it is on ("https://shop.example/pay/ab12?x=1" →
 * "/pay/ab12?x=1"). Anything that is not a pay link gives null.
 */
export function payPath(payUrl: string | null): string | null {
  if (!payUrl) return null;
  try {
    const url = new URL(payUrl);
    return url.pathname.startsWith("/pay/") ? `${url.pathname}${url.search}` : null;
  } catch {
    return null;
  }
}

/** How many times the pay page asks again after the gateway sends the shopper back. */
export const PAY_POLL_LIMIT = 10;

/** The gateway has not told us yet: ask again (up to the limit). */
export function shouldPoll(payment: PublicOrderPaymentDto | undefined, polls: number): boolean {
  if (!payment || payment.status !== "awaiting" || !payment.intent) return false;
  if (polls >= PAY_POLL_LIMIT) return false;
  return payment.intent.status === "created" || payment.intent.status === "pending";
}

/** The last attempt failed or was given up: the shopper may try again (with any gateway). */
export function canRetry(payment: PublicOrderPaymentDto): boolean {
  if (payment.status !== "awaiting") return false;
  if (!payment.intent) return true;
  return ["failed", "cancelled", "expired"].includes(payment.intent.status);
}

/** One line on the order for the shopper, by where the payment stands. */
const PAYMENT_NOTES: Readonly<Record<OrderOnlinePaymentDto["status"], string>> = {
  awaiting: "Not paid yet. Pay now to confirm the order.",
  paid: "Paid online.",
  held: "The amount is held on your account. Only what is packed is taken; the rest is released.",
  expired: "Not paid in time, so the order was cancelled.",
  cancelled: "The payment was cancelled with the order.",
};

export const onlinePaymentNote = (payment: OrderOnlinePaymentDto): string =>
  PAYMENT_NOTES[payment.status];

/**
 * ONL-23 (D-206): the pay page once the gateway holds the money. "৳1,100.00 is held on your
 * account…": nothing is taken until the order is packed, and then only what was picked.
 */
export function heldText(heldPaisa: number): string {
  return `${formatBDT(paisa(heldPaisa))} is held on your account. Nothing is taken until the order is packed, and then only what was picked; the rest is released.`;
}
