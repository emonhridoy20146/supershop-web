import {
  formatBDT,
  paisa,
  type OrderFulfilment,
  type StoreAccountDto,
  type StoreBranchDto,
  type StoreTierDto,
} from "@supershop/shared";

/**
 * MKT-01 and ONL-18 on the storefront: what the shopper's membership level gives and how far the
 * next one is, the shop's levels for the public membership page, and whether (and for how much)
 * a courier ships for the chosen branch.
 */

const BASIS_POINTS = 10_000;

/** "1.5× points", "2× points"; a plain rate says "Points as usual". */
export function multiplierText(earnMultiplierBp: number): string {
  if (earnMultiplierBp === BASIS_POINTS) return "Points as usual";
  // Two decimals at most; Number() drops the trailing zeros ("1.50" → 1.5).
  const DECIMALS = 2;
  return `${String(Number((earnMultiplierBp / BASIS_POINTS).toFixed(DECIMALS)))}× points`;
}

/** The benefits text as separate lines (the back office writes one per line). */
export function benefitLines(benefits: string | null): string[] {
  return (benefits ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

type Membership = NonNullable<StoreAccountDto["membership"]>;

/** How far along the way to the next level the qualifying spend is, 0–100 (a progress bar). */
export function nextProgress(membership: Membership): number | null {
  if (!membership.next) return null;
  const goal = membership.qualifyingSpendPaisa + membership.next.spendNeededPaisa;
  if (goal <= 0) return null;
  const PERCENT = 100;
  return Math.min(PERCENT, Math.round((membership.qualifyingSpendPaisa / goal) * PERCENT));
}

/** "Spend ৳2,500.00 more within 12 months to reach Gold." */
export function nextText(membership: Membership): string | null {
  if (!membership.next) return null;
  return `Spend ${formatBDT(paisa(membership.next.spendNeededPaisa))} more within ${membership.windowMonths} months to reach ${membership.next.name}.`;
}

/** The levels from the entry level up (the API sends them by rank). */
export const tiersInOrder = (tiers: readonly StoreTierDto[]) =>
  tiers.toSorted((a, b) => a.rank - b.rank);

/** "From ৳10,000.00 spent" or "From your first purchase". */
export function tierThreshold(tier: Pick<StoreTierDto, "minSpendPaisa">): string {
  return tier.minSpendPaisa > 0
    ? `From ${formatBDT(paisa(tier.minSpendPaisa))} spent`
    : "From your first purchase";
}

// Courier ---------------------------------------------------------------------------------------

type BranchOffer = Pick<
  StoreBranchDto,
  | "pickup"
  | "zones"
  | "courier"
  | "courierFeeInsidePaisa"
  | "courierFeeOutsidePaisa"
  | "courierHomeDistrict"
>;

/** A courier ships for the branch (an older answer without the field is read as yes). */
export const offersCourier = (branch: Pick<StoreBranchDto, "courier"> | null) =>
  branch?.courier !== false;

/** The courier choice's note: the fees, or why it is not offered. */
export function courierNote(branch: BranchOffer | null): string {
  if (!offersCourier(branch)) return "Not offered by this shop";
  const inside = branch?.courierFeeInsidePaisa;
  const outside = branch?.courierFeeOutsidePaisa;
  if (inside === undefined || outside === undefined)
    return "Outside our delivery areas, anywhere in Bangladesh";
  const home = branch?.courierHomeDistrict;
  if (inside === outside) return `Anywhere in Bangladesh, ${formatBDT(paisa(inside))}`;
  return home
    ? `${formatBDT(paisa(inside))} in ${home}, ${formatBDT(paisa(outside))} elsewhere`
    : `From ${formatBDT(paisa(Math.min(inside, outside)))}, anywhere in Bangladesh`;
}

/** The first way the branch offers: home delivery, then pickup, then courier. */
export function defaultFulfilment(branch: BranchOffer | null): OrderFulfilment {
  if ((branch?.zones ?? 0) > 0) return "delivery";
  if (branch?.pickup) return "pickup";
  if (offersCourier(branch)) return "courier";
  return "delivery";
}

/** CAT-23 (D-190): the cart lines a courier will not carry, from the checkout problems. */
export function courierUnsafeLines(
  problems: readonly { readonly code: string; readonly variantId?: string | null }[],
): ReadonlySet<string> {
  return new Set(
    problems.flatMap((entry) =>
      entry.code === "courier_unsafe" && entry.variantId ? [entry.variantId] : [],
    ),
  );
}
