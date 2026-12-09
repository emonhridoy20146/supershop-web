import {
  DELIVERY_SPEED_LABELS,
  formatBDT,
  paisa,
  type CheckoutProblem,
  type DeliverySpeed,
  type OrderFulfilment,
  type OrderPaymentMethod,
  type StoreAccountDto,
  type StoreSlotDto,
  type StoreZoneDto,
  type SubstitutionPreference,
} from "@supershop/shared";
import { ApiError } from "@/lib/api";
import { addressBody, addressProblems, type AddressInput } from "./address";
import { takesSlot } from "@/features/orders/api";

export interface CheckoutForm {
  readonly fulfilment: OrderFulfilment;
  /** ONL-35: where to deliver. */
  readonly address: AddressInput;
  /** ONL-21: a time slot, express or next day (delivery only). */
  readonly speed: DeliverySpeed;
  readonly slot: string;
  readonly paymentMethod: OrderPaymentMethod;
  readonly couponCodes: readonly string[];
  readonly points: string;
  readonly note: string;
  readonly contactName: string;
  /** ONL-19: what the shop does when a product is out at picking. */
  readonly substitutionPreference: SubstitutionPreference;
}

/** ONL-21: the speeds the address's zone offers, with what each costs and means. */
export function speedOptions(
  zone: Pick<StoreZoneDto, "express" | "nextDay"> | null,
): { value: DeliverySpeed; label: string; note: string }[] {
  const options: { value: DeliverySpeed; label: string; note: string }[] = [
    { value: "scheduled", label: DELIVERY_SPEED_LABELS.scheduled, note: "Choose a time below" },
  ];
  if (zone?.express)
    options.push({
      value: "express",
      label: DELIVERY_SPEED_LABELS.express,
      note: `Within ${zone.express.minutes} minutes, ${formatBDT(paisa(zone.express.surchargePaisa))} extra`,
    });
  if (zone?.nextDay)
    options.push({
      value: "next_day",
      label: DELIVERY_SPEED_LABELS.next_day,
      note: "Any time tomorrow",
    });
  return options;
}

/** ONL-19: what each choice means for the shopper. */
export const SUBSTITUTION_NOTES: Readonly<Record<SubstitutionPreference, string>> = {
  call_me: "We phone you before replacing anything",
  send_similar: "We send a close match at its own price",
  skip: "We leave it out and you don't pay for it",
};

/** `slotId|date` as the slot radio keeps it. */
export function slotKey(slot: Pick<StoreSlotDto, "slotId" | "date">): string {
  return `${slot.slotId}|${slot.date}`;
}

/** The API body for the quote and the order from what the shopper filled in. */
export function checkoutBody(branchId: string, form: CheckoutForm) {
  const [slotId, slotDate] = form.slot ? form.slot.split("|") : [];
  const points = Number(form.points);
  return {
    branchId,
    fulfilment: form.fulfilment,
    ...(form.fulfilment === "pickup" ? {} : { address: addressBody(form.address) }),
    ...(form.fulfilment === "delivery" ? { speed: form.speed } : {}),
    ...(slotId && slotDate && takesSlot(form) ? { slotId, slotDate } : {}),
    paymentMethod: form.paymentMethod,
    couponCodes: [...form.couponCodes],
    pointsToRedeem: Number.isSafeInteger(points) && points > 0 ? points : 0,
    ...(form.note.trim() ? { note: form.note.trim() } : {}),
    ...(form.contactName.trim() ? { contactName: form.contactName.trim() } : {}),
    substitutionPreference: form.substitutionPreference,
  };
}

/** What still has to be filled in before a quote can be asked for, or null. */
export function formProblem(form: CheckoutForm): string | null {
  if (form.fulfilment !== "pickup") {
    const needDistrict = form.fulfilment === "courier";
    const [first] = Object.values(addressProblems(form.address, { needDistrict }));
    if (first) return first;
  }
  if (form.points.trim() && !/^\d+$/.test(form.points.trim())) return "Points are a whole number";
  return null;
}

/** Slots by day, the order the API gives them; full or closed ones are left out. */
export function slotsByDay(
  slots: readonly StoreSlotDto[],
  now: Date = new Date(),
): { date: string; slots: StoreSlotDto[] }[] {
  const days = new Map<string, StoreSlotDto[]>();
  for (const slot of slots) {
    if (slot.remaining <= 0 || new Date(slot.closesAt) <= now) continue;
    days.set(slot.date, [...(days.get(slot.date) ?? []), slot]);
  }
  return [...days].map(([date, entries]) => ({ date, slots: entries }));
}

/** Why the points typed cannot be used, or null: within the balance, in whole steps. */
export function pointsProblem(
  text: string,
  points: Pick<StoreAccountDto["points"], "balance" | "minRedeemPoints">,
): string | null {
  if (!text.trim()) return null;
  const wanted = Number(text);
  if (!Number.isSafeInteger(wanted) || wanted < 0) return "Points are a whole number";
  if (wanted > points.balance) return `You have ${points.balance} points`;
  if (points.minRedeemPoints > 0 && wanted % points.minRedeemPoints !== 0)
    return `Use points in steps of ${points.minRedeemPoints}`;
  return null;
}

/** Why paying on account is not offered, or null when it is. */
export function creditBlock(credit: StoreAccountDto["credit"]): string | null {
  if (!credit) return "For customers with a credit account at the shop";
  if (credit.onHold) return "Your account is on hold";
  if (credit.availablePaisa <= 0) return "Your credit limit is used up";
  return null;
}

/** The problems with the order from a refused checkout (422 CHECKOUT_BLOCKED). */
export function blockedProblems(
  error: unknown,
): { code: CheckoutProblem; message: string; variantId?: string }[] {
  if (!(error instanceof ApiError) || error.status !== 422) return [];
  const details = error.details as {
    problems?: { code: CheckoutProblem; message: string; variantId?: string }[];
  };
  return Array.isArray(details?.problems) ? details.problems : [];
}
