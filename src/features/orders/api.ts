"use client";

import {
  formatBDT,
  ORDER_TRANSITIONS,
  paisa,
  type DeliverySpeed,
  type OrderDto,
  type OrderFulfilment,
  type OrderItemDto,
  type OrderReturnReason,
  type OrderStatus,
  type Permission,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { addressLine } from "@/features/store/address";
import { api, ApiError } from "@/lib/api";
import { formatPercent } from "@/lib/format";

export const orderKeys = {
  all: ["orders"] as const,
  list: (query: object) => ["orders", "list", query] as const,
  one: (id: string) => ["orders", "one", id] as const,
  codHeld: (query: object) => ["orders", "cod-held", query] as const,
};

export function useOrder(id: string) {
  return useQuery({
    queryKey: orderKeys.one(id),
    queryFn: () => api.get<OrderDto>(`/orders/${encodeURIComponent(id)}`),
    refetchInterval: 30_000,
  });
}

/** One workflow step on an order; the board and the page refresh after it. */
export function useOrderStep(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ step, body }: { step: string; body?: unknown }) =>
      api.post<OrderDto>(`/orders/${encodeURIComponent(id)}/${step}`, body ?? {}),
    onSuccess: (order) => {
      queryClient.setQueryData(orderKeys.one(id), order);
      return queryClient.invalidateQueries({
        predicate: (query) => query.queryKey[0] === "orders" && query.queryKey[1] !== "one",
      });
    },
  });
}

export type OrderAction =
  | "confirm"
  | "start-picking"
  | "pick"
  | "pack"
  | "assign"
  | "dispatch"
  | "deliver"
  | "cancel"
  | "return"
  | "request-return";

/**
 * What the user may do with the order now: the moves `ORDER_TRANSITIONS` allows from its status,
 * those their permissions cover (the API checks both again).
 */
export function orderActions(
  order: Pick<OrderDto, "status" | "fulfilment" | "assignedTo" | "items" | "returnRequest">,
  can: (permission: Permission) => boolean,
): OrderAction[] {
  const next: readonly OrderStatus[] = ORDER_TRANSITIONS[order.status];
  const actions: OrderAction[] = [];
  if (next.includes("confirmed") && can("order.manage")) actions.push("confirm");
  if (next.includes("picking") && can("order.pick")) actions.push("start-picking");
  if (order.status === "picking" && can("order.pick")) {
    actions.push("pick");
    if (allPicked(order.items)) actions.push("pack");
  }
  if (order.status === "packed" && order.fulfilment === "delivery" && can("order.assign"))
    actions.push("assign");
  if (
    next.includes("out_for_delivery") &&
    order.fulfilment === "delivery" &&
    order.assignedTo !== null &&
    (can("order.assign") || can("order.deliver"))
  )
    actions.push("dispatch");
  if (
    next.includes("delivered") &&
    can("order.deliver") &&
    ((order.status === "out_for_delivery" && order.fulfilment === "delivery") ||
      order.fulfilment === "pickup")
  )
    actions.push("deliver");
  // ONL-31: the rider cannot deliver and asks for the order to be taken back. A courier parcel's
  // own tracking says when it is delivered or comes back (ONL-18).
  if (
    order.status === "out_for_delivery" &&
    order.fulfilment === "delivery" &&
    can("order.deliver") &&
    !order.returnRequest
  )
    actions.push("request-return");
  if (next.includes("cancelled") && can("order.manage")) actions.push("cancel");
  if (next.includes("returned") && can("order.manage")) actions.push("return");
  return actions;
}

/** ONL-31: one product refused at the door, as the deliver dialog holds it. */
export interface RefusedLine {
  readonly qtyMilli: number | null;
  readonly reason: OrderReturnReason;
}

/** The `rejected` lines of the deliver body: the product that went out, the amount refused. */
export function rejectedBody(
  items: readonly Pick<OrderItemDto, "id" | "variant" | "substitute">[],
  refused: Readonly<Record<string, RefusedLine>>,
) {
  return items.flatMap((item) => {
    const line = refused[item.id];
    if (!line || !line.qtyMilli || line.qtyMilli <= 0) return [];
    return [
      {
        variantId: item.substitute?.id ?? item.variant.id,
        qtyMilli: line.qtyMilli,
        reason: line.reason,
      },
    ];
  });
}

/** The cash due the API worked out, from a COD_MISMATCH refusal; null for any other error. */
export function codDueFromError(error: unknown): number | null {
  if (!(error instanceof ApiError) || error.rule !== "COD_MISMATCH") return null;
  const details = error.details;
  return typeof details === "object" &&
    details !== null &&
    "codDuePaisa" in details &&
    typeof details.codDuePaisa === "number"
    ? details.codDuePaisa
    : null;
}

/** Packing needs every line decided (picked, short, substituted or removed). */
export function allPicked(items: readonly Pick<OrderItemDto, "status">[]): boolean {
  return items.length > 0 && items.every((item) => item.status !== "pending");
}

/** One line for staff and the rider: house, area, upazila, district and postcode (ONL-35). */
export function addressText(address: Readonly<Record<string, unknown>> | null): string | null {
  return addressLine(address);
}

export const ORDER_STATUS_TONES: Readonly<
  Record<OrderStatus, "neutral" | "info" | "warning" | "success" | "destructive">
> = {
  placed: "warning",
  confirmed: "info",
  picking: "info",
  packed: "info",
  out_for_delivery: "info",
  delivered: "success",
  cancelled: "neutral",
  returned: "destructive",
};

/** "3 Dec, 10:00–12:00", or null without a slot. */
const OPEN_STATUSES: ReadonlySet<string> = new Set([
  "placed",
  "confirmed",
  "picking",
  "packed",
  "out_for_delivery",
]);

/** A pickup, or a delivery at a chosen time; a courier parcel goes when the courier comes. */
export const takesSlot = (order: { fulfilment: OrderFulfilment; speed: DeliverySpeed }) =>
  order.fulfilment === "pickup" || (order.fulfilment === "delivery" && order.speed === "scheduled");

/** ONL-21: when it goes out — the slot, express, next day, or as soon as ready. */
export function whenText(
  order: Pick<OrderDto, "slotDate" | "slot" | "fulfilment" | "speed">,
  formatDay: (date: string) => string,
): string {
  if (order.fulfilment === "delivery" && order.speed === "express") return "Express";
  if (order.fulfilment === "delivery" && order.speed === "next_day")
    return order.slotDate ? `Next day, ${formatDay(order.slotDate)}` : "Next day";
  return slotText(order, formatDay) ?? "As soon as ready";
}

/** VAT-22: the delivery line as a label, with the VAT its fee includes when there is any. */
export function deliveryLabel(
  deliveryVatPaisa: number | undefined,
  deliveryVatRateBp?: number,
): string {
  if (!deliveryVatPaisa || deliveryVatPaisa <= 0) return "Delivery";
  const rate = deliveryVatRateBp ? `${formatPercent(deliveryVatRateBp)} ` : "";
  return `Delivery (VAT ${rate}${formatBDT(paisa(deliveryVatPaisa))} incl.)`;
}

/** ONL-33: the guideline deadlines an open order has missed, in words. */
export function overdueText(overdue: readonly ("handover" | "delivery")[]): string {
  if (overdue.includes("delivery")) return "Past the delivery deadline";
  return "Past the handover deadline";
}

/** ONL-20: an open order past its expected time. */
export function isLate(order: Pick<OrderDto, "status" | "etaAt">, now: Date = new Date()): boolean {
  return (
    OPEN_STATUSES.has(order.status) &&
    Boolean(order.etaAt) &&
    new Date(order.etaAt ?? "").getTime() < now.getTime()
  );
}

export function slotText(
  order: Pick<OrderDto, "slotDate" | "slot">,
  formatDay: (date: string) => string,
): string | null {
  if (!order.slotDate) return null;
  return order.slot
    ? `${formatDay(order.slotDate)}, ${order.slot.startTime}–${order.slot.endTime}`
    : formatDay(order.slotDate);
}
