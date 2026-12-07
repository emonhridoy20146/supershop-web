import type {
  CartCharge,
  CartLine,
  CartPayment,
  CreateSaleBody,
  HeldCartDto,
  HoldCartBody,
  ManualDiscount,
  PricingCart,
  SaleBuyer,
} from "@supershop/shared";
import type { PosCustomer } from "../data-source";
import type { PosPrescription } from "../pharmacy-model";

/** What the counter remembers about a line besides what the engine prices. */
export interface CartLineState extends CartLine {
  /** When the line was added or its quantity last changed by a scan (newest first in focus). */
  readonly touchedAt: number;
  /** POS-24: serial / IMEI of each piece of a serial-tracked product; the quantity follows it. */
  readonly serialNos?: readonly string[];
}

export interface CartState {
  /** The sale's id: also its idempotency key (POS-18). A new bill gets a new id. */
  readonly id: string;
  readonly lines: readonly CartLineState[];
  readonly customer: PosCustomer | null;
  readonly couponCodes: readonly string[];
  readonly billDiscount: ManualDiscount | null;
  readonly charges: readonly CartCharge[];
  readonly payments: readonly CartPayment[];
  readonly declinedRewardPromotionIds: readonly string[];
  readonly notes: string | null;
  /** POS-32: the buyer printed on a large tax invoice (name, address, BIN of a registered buyer). */
  readonly buyer: SaleBuyer | null;
  /** 7.X1: the prescription the bill's prescription-only medicines are sold against. */
  readonly prescription: PosPrescription | null;
  /** The line the keyboard acts on (qty, discount, remove). */
  readonly selectedLineId: string | null;
  /** The bill this cart was recalled from, if any. */
  readonly recalledFrom: { readonly id: string; readonly label: string } | null;
}

export type CartAction =
  | {
      readonly type: "add";
      /** Id for a new line (UUIDv7); unused when the scan merges into an existing line. */
      readonly lineId: string;
      readonly variantId: string;
      readonly qtyMilli: number;
      readonly batchId?: string | null;
      readonly labelPricePaisa?: number | null;
      readonly at: number;
    }
  | {
      /** POS-24: one more piece of a serial-tracked product, named by its serial / IMEI. */
      readonly type: "addSerial";
      readonly lineId: string;
      readonly variantId: string;
      readonly serialNo: string;
      readonly at: number;
    }
  | { readonly type: "removeSerial"; readonly lineId: string; readonly serialNo: string }
  | { readonly type: "setQty"; readonly lineId: string; readonly qtyMilli: number }
  | { readonly type: "remove"; readonly lineId: string }
  | { readonly type: "select"; readonly lineId: string | null }
  | { readonly type: "moveSelection"; readonly delta: number }
  | {
      readonly type: "lineDiscount";
      readonly lineId: string;
      readonly discount: ManualDiscount | null;
    }
  | {
      readonly type: "priceOverride";
      readonly lineId: string;
      readonly override: CartLine["priceOverride"];
    }
  | { readonly type: "billDiscount"; readonly discount: ManualDiscount | null }
  | { readonly type: "customer"; readonly customer: PosCustomer | null }
  | { readonly type: "addCoupon"; readonly code: string }
  | { readonly type: "removeCoupon"; readonly code: string }
  | { readonly type: "addCharge"; readonly charge: CartCharge }
  | { readonly type: "removeCharge"; readonly chargeId: string }
  | { readonly type: "addPayment"; readonly payment: CartPayment }
  | { readonly type: "removePayment"; readonly index: number }
  | { readonly type: "clearPayments" }
  | { readonly type: "declineReward"; readonly promotionId: string }
  | { readonly type: "notes"; readonly notes: string | null }
  | { readonly type: "prescription"; readonly prescription: PosPrescription | null }
  | { readonly type: "buyer"; readonly buyer: SaleBuyer | null }
  | {
      readonly type: "recall";
      readonly held: HeldCartDto;
      readonly customer: PosCustomer | null;
      readonly at: number;
    }
  | { readonly type: "reset"; readonly id: string };

export function emptyCart(id: string): CartState {
  return {
    id,
    lines: [],
    customer: null,
    couponCodes: [],
    billDiscount: null,
    charges: [],
    payments: [],
    declinedRewardPromotionIds: [],
    notes: null,
    buyer: null,
    prescription: null,
    selectedLineId: null,
    recalledFrom: null,
  };
}

/** A scan adds to an existing plain line of the same SKU instead of a new line. */
function mergeTarget(
  lines: readonly CartLineState[],
  action: Extract<CartAction, { type: "add" }>,
) {
  if (action.labelPricePaisa != null) return undefined;
  return lines.find(
    (line) =>
      line.variantId === action.variantId &&
      (line.batchId ?? null) === (action.batchId ?? null) &&
      line.labelPricePaisa == null &&
      line.priceOverride == null &&
      line.manualDiscount == null,
  );
}

const QTY_MAX = 100_000_000;

function selectionAfterRemove(lines: readonly CartLineState[], removedId: string): string | null {
  const index = lines.findIndex((line) => line.id === removedId);
  const rest = lines.filter((line) => line.id !== removedId);
  if (rest.length === 0) return null;
  return (rest[Math.min(index, rest.length - 1)] ?? rest[rest.length - 1])?.id ?? null;
}

/** The counter's bill. Pure: ids and times come in with the actions. */
export function cartReducer(state: CartState, action: CartAction): CartState {
  switch (action.type) {
    case "add": {
      if (!Number.isSafeInteger(action.qtyMilli) || action.qtyMilli <= 0) return state;
      const target = mergeTarget(state.lines, action);
      if (target) {
        const qtyMilli = Math.min(QTY_MAX, target.qtyMilli + action.qtyMilli);
        return {
          ...state,
          lines: state.lines.map((line) =>
            line.id === target.id ? { ...line, qtyMilli, touchedAt: action.at } : line,
          ),
          selectedLineId: target.id,
          payments: [],
        };
      }
      const line: CartLineState = {
        id: action.lineId,
        variantId: action.variantId,
        qtyMilli: action.qtyMilli,
        batchId: action.batchId ?? null,
        labelPricePaisa: action.labelPricePaisa ?? null,
        priceOverride: null,
        manualDiscount: null,
        touchedAt: action.at,
      };
      return { ...state, lines: [...state.lines, line], selectedLineId: line.id, payments: [] };
    }
    case "addSerial": {
      const serialNo = action.serialNo.trim().toUpperCase();
      if (!serialNo || cartSerials(state).has(serialNo)) return state;
      const target = state.lines.find(
        (line) =>
          line.variantId === action.variantId &&
          line.serialNos !== undefined &&
          line.priceOverride == null &&
          line.manualDiscount == null,
      );
      if (target) {
        const serialNos = [...(target.serialNos ?? []), serialNo];
        return {
          ...state,
          lines: state.lines.map((line) =>
            line.id === target.id
              ? { ...line, serialNos, qtyMilli: serialNos.length * 1000, touchedAt: action.at }
              : line,
          ),
          selectedLineId: target.id,
          payments: [],
        };
      }
      const line: CartLineState = {
        id: action.lineId,
        variantId: action.variantId,
        qtyMilli: 1000,
        batchId: null,
        labelPricePaisa: null,
        priceOverride: null,
        manualDiscount: null,
        touchedAt: action.at,
        serialNos: [serialNo],
      };
      return { ...state, lines: [...state.lines, line], selectedLineId: line.id, payments: [] };
    }
    case "removeSerial": {
      const line = state.lines.find((entry) => entry.id === action.lineId);
      if (!line?.serialNos?.includes(action.serialNo)) return state;
      const serialNos = line.serialNos.filter((serialNo) => serialNo !== action.serialNo);
      if (serialNos.length === 0) return cartReducer(state, { type: "remove", lineId: line.id });
      return {
        ...state,
        lines: state.lines.map((entry) =>
          entry.id === line.id ? { ...entry, serialNos, qtyMilli: serialNos.length * 1000 } : entry,
        ),
        payments: [],
      };
    }
    case "setQty": {
      if (!Number.isSafeInteger(action.qtyMilli) || action.qtyMilli < 0) return state;
      if (action.qtyMilli === 0)
        return cartReducer(state, { type: "remove", lineId: action.lineId });
      // A serial-tracked line counts its serials: scan or remove a serial to change it.
      if (state.lines.find((line) => line.id === action.lineId)?.serialNos !== undefined)
        return state;
      return {
        ...state,
        lines: state.lines.map((line) =>
          line.id === action.lineId
            ? { ...line, qtyMilli: Math.min(QTY_MAX, action.qtyMilli) }
            : line,
        ),
        payments: [],
      };
    }
    case "remove": {
      if (!state.lines.some((line) => line.id === action.lineId)) return state;
      return {
        ...state,
        lines: state.lines.filter((line) => line.id !== action.lineId),
        selectedLineId:
          state.selectedLineId === action.lineId
            ? selectionAfterRemove(state.lines, action.lineId)
            : state.selectedLineId,
        payments: [],
      };
    }
    case "select":
      return { ...state, selectedLineId: action.lineId };
    case "moveSelection": {
      if (state.lines.length === 0) return state;
      const index = state.lines.findIndex((line) => line.id === state.selectedLineId);
      const from = index === -1 ? state.lines.length : index;
      const next = Math.max(0, Math.min(state.lines.length - 1, from + action.delta));
      return { ...state, selectedLineId: state.lines[next]?.id ?? null };
    }
    case "lineDiscount":
      return {
        ...state,
        lines: state.lines.map((line) =>
          line.id === action.lineId ? { ...line, manualDiscount: action.discount } : line,
        ),
        payments: [],
      };
    case "priceOverride":
      return {
        ...state,
        lines: state.lines.map((line) =>
          line.id === action.lineId ? { ...line, priceOverride: action.override ?? null } : line,
        ),
        payments: [],
      };
    case "billDiscount":
      return { ...state, billDiscount: action.discount, payments: [] };
    case "customer":
      // Points and credit belong to the customer: payments made with them go with the customer.
      return {
        ...state,
        customer: action.customer,
        payments: state.payments.filter(
          (payment) =>
            action.customer?.id === state.customer?.id ||
            !["points", "credit", "store_credit"].includes(payment.method),
        ),
      };
    case "addCoupon": {
      const code = action.code.trim().toUpperCase();
      if (code === "" || state.couponCodes.includes(code) || state.couponCodes.length >= 5)
        return state;
      return { ...state, couponCodes: [...state.couponCodes, code], payments: [] };
    }
    case "removeCoupon":
      return {
        ...state,
        couponCodes: state.couponCodes.filter((code) => code !== action.code),
        payments: [],
      };
    case "addCharge":
      if (state.charges.length >= 10) return state;
      return { ...state, charges: [...state.charges, action.charge], payments: [] };
    case "removeCharge":
      return {
        ...state,
        charges: state.charges.filter((charge) => charge.id !== action.chargeId),
        payments: [],
      };
    case "addPayment":
      if (state.payments.length >= 10) return state;
      return { ...state, payments: [...state.payments, action.payment] };
    case "removePayment":
      return { ...state, payments: state.payments.filter((_, index) => index !== action.index) };
    case "clearPayments":
      return { ...state, payments: [] };
    case "declineReward":
      if (state.declinedRewardPromotionIds.includes(action.promotionId)) return state;
      return {
        ...state,
        declinedRewardPromotionIds: [...state.declinedRewardPromotionIds, action.promotionId],
        payments: [],
      };
    case "notes":
      return { ...state, notes: action.notes };
    case "buyer":
      return { ...state, buyer: action.buyer };
    case "prescription":
      return { ...state, prescription: action.prescription };
    case "recall": {
      const { cart } = action.held;
      const lines = cart.lines.map(({ serialNos, ...line }) => ({
        ...line,
        touchedAt: action.at,
        ...(serialNos.length > 0 ? { serialNos } : {}),
      }));
      return {
        ...state,
        lines,
        customer: action.customer,
        couponCodes: cart.couponCodes,
        billDiscount: cart.billDiscount,
        charges: cart.charges,
        payments: [],
        declinedRewardPromotionIds: cart.declinedRewardPromotionIds,
        buyer: cart.buyer ?? null,
        prescription: null,
        selectedLineId: lines[lines.length - 1]?.id ?? null,
        recalledFrom: { id: action.held.id, label: action.held.label },
      };
    }
    case "reset":
      return emptyCart(action.id);
  }
}

function plainLine(line: CartLineState): CartLine {
  return {
    id: line.id,
    variantId: line.variantId,
    qtyMilli: line.qtyMilli,
    batchId: line.batchId ?? null,
    labelPricePaisa: line.labelPricePaisa ?? null,
    priceOverride: line.priceOverride ?? null,
    manualDiscount: line.manualDiscount ?? null,
  };
}

/** The engine's input for this bill. */
export function toPricingCart(
  state: CartState,
  context: { readonly branchId: string; readonly at: string },
): PricingCart {
  return {
    branchId: context.branchId,
    channel: "pos",
    at: context.at,
    customerId: state.customer?.id ?? null,
    lines: state.lines.map(plainLine),
    charges: state.charges,
    couponCodes: state.couponCodes,
    billDiscount: state.billDiscount,
    payments: state.payments,
    declinedRewardPromotionIds: state.declinedRewardPromotionIds,
  };
}

function manual(discount: ManualDiscount | null | undefined) {
  if (!discount) return null;
  return discount.kind === "percent"
    ? {
        kind: "percent" as const,
        percentBp: discount.percentBp,
        reason: discount.reason ?? null,
        approvalId: discount.approvalId ?? null,
      }
    : {
        kind: "amount" as const,
        amountPaisa: discount.amountPaisa,
        reason: discount.reason ?? null,
        approvalId: discount.approvalId ?? null,
      };
}

function salePayment(payment: CartPayment): CreateSaleBody["payments"][number] {
  if (payment.method === "points") {
    return { ...(payment.id ? { id: payment.id } : {}), method: "points", points: payment.points };
  }
  return {
    ...(payment.id ? { id: payment.id } : {}),
    method: payment.method,
    amountPaisa: payment.amountPaisa,
    reference: payment.reference ?? null,
    cardBin: payment.cardBin ?? null,
    campaignCode: payment.campaignCode ?? null,
    approvalId: payment.approvalId ?? null,
    intentId: qrIntentOf(payment),
  };
}

/** POS-25: the paid dynamic Bangla QR a counter payment carries, if any. */
export function qrIntentOf(payment: CartPayment): string | null {
  return "intentId" in payment && typeof payment.intentId === "string" ? payment.intentId : null;
}

/** The request that completes the sale; the server prices it again (D-078). */
export function toSaleBody(state: CartState, expectedTotalPaisa: number): CreateSaleBody {
  return {
    id: state.id,
    customerId: state.customer?.id ?? null,
    lines: state.lines.map((line) => ({
      id: line.id,
      variantId: line.variantId,
      qtyMilli: line.qtyMilli,
      batchId: line.batchId ?? null,
      labelPricePaisa: line.labelPricePaisa ?? null,
      priceOverride: line.priceOverride
        ? {
            pricePaisa: line.priceOverride.pricePaisa,
            reason: line.priceOverride.reason ?? null,
            approvalId: line.priceOverride.approvalId ?? null,
          }
        : null,
      manualDiscount: manual(line.manualDiscount),
      serialNos: [...(line.serialNos ?? [])],
    })),
    charges: [...state.charges],
    couponCodes: [...state.couponCodes],
    billDiscount: manual(state.billDiscount),
    payments: state.payments.map(salePayment),
    declinedRewardPromotionIds: [...state.declinedRewardPromotionIds],
    expectedTotalPaisa,
    notes: state.notes,
    buyer: state.buyer ? { ...state.buyer } : null,
    prescriptionId: state.prescription?.id ?? null,
  };
}

/** The request that puts the bill aside (POS-07); payments are not kept. */
export function toHoldBody(state: CartState, id: string, label: string): HoldCartBody {
  const sale = toSaleBody(state, 0);
  return {
    id,
    label,
    cart: {
      customerId: sale.customerId,
      lines: sale.lines,
      charges: sale.charges,
      couponCodes: sale.couponCodes,
      billDiscount: sale.billDiscount,
      declinedRewardPromotionIds: sale.declinedRewardPromotionIds,
      buyer: sale.buyer ?? null,
      payments: [],
    },
  };
}

/** Every serial already on the bill (a unit is sold once). */
export function cartSerials(state: Pick<CartState, "lines">): Set<string> {
  return new Set(state.lines.flatMap((line) => line.serialNos ?? []));
}

/**
 * POS-24: lines of serial-tracked products whose serials do not cover every piece — the bill
 * cannot be paid until each piece is scanned.
 */
export function linesMissingSerials(
  state: Pick<CartState, "lines">,
  isTracked: (variantId: string) => boolean,
): CartLineState[] {
  return state.lines.filter(
    (line) => isTracked(line.variantId) && (line.serialNos?.length ?? 0) * 1000 !== line.qtyMilli,
  );
}
