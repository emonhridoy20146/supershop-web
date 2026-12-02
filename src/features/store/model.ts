import {
  formatPercentBp,
  formatQty,
  milliQty,
  paisa,
  savingBelowMrpBp,
  type SaleType,
} from "@supershop/shared";

/**
 * One product as the storefront shows it (05 §10). The storefront API (task 5.4) fills it in;
 * these components only show it and report quantity changes, the server keeps the cart.
 */
export interface StoreItem {
  readonly variantId: string;
  readonly slug: string;
  readonly name: string;
  /** What one unit is: "1 kg bag", "500 ml", "piece". */
  readonly unitLabel: string;
  readonly saleType: SaleType;
  readonly pricePaisa: number;
  readonly mrpPaisa: number | null;
  readonly imageUrl: string | null;
  /** ONL-04: stock shown with the safety buffer already taken off. */
  readonly stock: "in_stock" | "low" | "out";
  /** The most one order may take, or null for no limit shown. */
  readonly maxQtyMilli: number | null;
}

export interface StoreCategory {
  readonly slug: string;
  readonly name: string;
}

/** How much one tap of + adds: a piece, or half a kilo / litre of loose goods. */
export function qtyStep(saleType: SaleType): number {
  return saleType === "piece" ? 1000 : 500;
}

/** The quantity after one tap of + or −, kept between 0 and the limit. */
export function nextQty(
  current: number,
  step: number,
  max: number | null,
  direction: "up" | "down",
): number {
  if (direction === "down") return Math.max(0, current - step);
  const raised = current + step;
  if (max === null) return raised;
  return Math.min(raised, Math.max(max, current));
}

/** "2" pieces, or "1.5 kg" / "0.5 L" of loose goods. */
export function qtyLabel(qtyMilli: number, saleType: SaleType): string {
  const amount = formatQty(milliQty(qtyMilli))
    .replace(/(\.\d*?)0+$/, "$1")
    .replace(/\.$/, "");
  if (saleType === "weight") return `${amount} kg`;
  if (saleType === "volume") return `${amount} L`;
  return amount;
}

/** "12% off" when the price is below the MRP, else null. */
export function savingLabel(pricePaisa: number, mrpPaisa: number | null): string | null {
  const bp = savingBelowMrpBp(paisa(pricePaisa), mrpPaisa === null ? null : paisa(mrpPaisa));
  // Under 1 % is not worth a badge.
  if (bp < 100) return null;
  return `${formatPercentBp(bp - (bp % 100))}% off`;
}
