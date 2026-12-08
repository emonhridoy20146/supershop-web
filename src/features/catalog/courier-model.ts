import {
  COURIER_BLOCK_REASON_LABELS,
  courierBlockReasons,
  type CourierBlockReason,
  type CourierHazard,
  type StorageCondition,
} from "@supershop/shared";

/** CAT-23 (D-190): what a product's courier fields mean, in words. */

export interface CourierFields {
  readonly courierSafe: boolean;
  readonly courierHazards: readonly CourierHazard[];
  readonly storageCondition: StorageCondition | null;
}

/** The reasons joined for a sentence: "Liquid, Chilled". */
export function reasonsText(reasons: readonly CourierBlockReason[]): string {
  return reasons.map((reason) => COURIER_BLOCK_REASON_LABELS[reason]).join(", ");
}

/** What the form's current values say about couriers, before any branch allows anything. */
export function courierVerdict(fields: CourierFields): {
  readonly blocked: boolean;
  readonly text: string;
} {
  const reasons = courierBlockReasons(fields);
  if (reasons.length === 0) return { blocked: false, text: "May go by courier." };
  if (reasons.includes("flagged"))
    return { blocked: true, text: "Never sent by courier: it is marked not courier-safe." };
  return {
    blocked: true,
    text: `Kept out of courier shipments (${reasonsText(reasons)}) unless a branch allows them under “Courier may carry”.`,
  };
}

/** The packaging list after ticking or clearing one hazard, in the fixed order. */
export function toggleHazard(
  list: readonly CourierHazard[],
  hazard: CourierHazard,
  on: boolean,
  order: readonly CourierHazard[],
): CourierHazard[] {
  return on
    ? order.filter((entry) => entry === hazard || list.includes(entry))
    : list.filter((entry) => entry !== hazard);
}
