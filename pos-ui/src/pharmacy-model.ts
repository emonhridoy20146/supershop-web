import {
  formatQty,
  milliQty,
  needsPrescription,
  type DrugClass,
  type PrescriptionDto,
} from "@supershop/shared";
import type { CartState } from "./cart/cart";

/** 7.X1 (D-161): the recorded prescription a bill of prescription-only medicines is sold against. */
export interface PosPrescription {
  readonly id: string;
  readonly patientName: string;
  readonly prescriberName: string;
  readonly prescriberRegNo: string;
  readonly issuedOn: string;
  readonly validUntil: string;
  readonly customerId: string | null;
  readonly items: readonly {
    readonly variantId: string;
    readonly name: string;
    readonly remainingMilli: number;
  }[];
}

export function posPrescriptionOf(dto: PrescriptionDto): PosPrescription {
  return {
    id: dto.id,
    patientName: dto.patientName,
    prescriberName: dto.prescriberName,
    prescriberRegNo: dto.prescriberRegNo,
    issuedOn: dto.issuedOn,
    validUntil: dto.validUntil,
    customerId: dto.customer?.id ?? null,
    items: dto.items.map((item) => ({
      variantId: item.variant.id,
      name: item.variant.name,
      remainingMilli: item.remainingMilli,
    })),
  };
}

/** Quantity of each prescription-only medicine on the bill, by SKU (lines of one SKU add up). */
export function rxQuantities(
  cart: Pick<CartState, "lines">,
  drugClassOf: (variantId: string) => DrugClass | null | undefined,
): ReadonlyMap<string, number> {
  return cart.lines
    .filter((line) => needsPrescription(drugClassOf(line.variantId)))
    .reduce(
      (totals, line) =>
        new Map(totals).set(line.variantId, (totals.get(line.variantId) ?? 0) + line.qtyMilli),
      new Map<string, number>(),
    );
}

export type PrescriptionCheck =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly rule: "PRESCRIPTION_REQUIRED" | "PRESCRIPTION_INVALID";
      readonly message: string;
    };

/**
 * What the counter checks before payment (the server checks again, with the latest dispensing):
 * a bill with prescription-only medicines names a prescription that lists each of them with
 * enough left, is still valid today, and belongs to the bill's customer when both are named.
 */
export function checkPrescription(
  cart: Pick<CartState, "lines"> & { readonly customer: { readonly id: string } | null },
  prescription: PosPrescription | null,
  drugClassOf: (variantId: string) => DrugClass | null | undefined,
  nameOf: (variantId: string) => string,
  today: string,
): PrescriptionCheck {
  const needed = rxQuantities(cart, drugClassOf);
  if (needed.size === 0) return { ok: true };
  if (!prescription)
    return {
      ok: false,
      rule: "PRESCRIPTION_REQUIRED",
      message: `Choose the prescription for ${[...needed.keys()].map(nameOf).join(", ")}`,
    };
  if (prescription.validUntil < today)
    return { ok: false, rule: "PRESCRIPTION_INVALID", message: "The prescription has expired" };
  if (cart.customer && prescription.customerId && prescription.customerId !== cart.customer.id)
    return {
      ok: false,
      rule: "PRESCRIPTION_INVALID",
      message: "The prescription belongs to another customer",
    };
  const short = [...needed].find(([variantId, qtyMilli]) => {
    const item = prescription.items.find((entry) => entry.variantId === variantId);
    return !item || item.remainingMilli < qtyMilli;
  });
  if (!short) return { ok: true };
  const item = prescription.items.find((entry) => entry.variantId === short[0]);
  return {
    ok: false,
    rule: "PRESCRIPTION_INVALID",
    message: item
      ? `The prescription has only ${formatQty(milliQty(item.remainingMilli))} left of ${nameOf(short[0])}`
      : `${nameOf(short[0])} is not on the prescription`,
  };
}
