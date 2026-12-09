import {
  formatPercentBp,
  formatQty,
  milliQty,
  paisa,
  savingBelowMrpBp,
  type OrderStatus,
  type SaleType,
  type StoreProductCardDto,
  type StoreProductDto,
  type StoreVariantDto,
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
  /** Why it cannot be bought at this branch (tobacco rules); null when it can. */
  readonly blockedReason: string | null;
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

/** "1 kg", "500 ml" or "pc" as a shopper reads it. */
export function unitLabel(variant: Pick<StoreVariantDto, "unitCode" | "saleType">): string {
  if (variant.saleType === "weight") return "per kg";
  if (variant.saleType === "volume") return "per litre";
  return variant.unitCode === "pc" ? "per piece" : `per ${variant.unitCode}`;
}

/** One SKU of a product as a card or the product page shows it. */
export function storeItemOf(
  product: { slug: string; name: string; imageUrl: string | null },
  variant: StoreVariantDto,
  variantCount = 1,
): StoreItem {
  return {
    variantId: variant.id,
    slug: product.slug,
    name: variantCount > 1 ? `${product.name} — ${variant.name}` : product.name,
    unitLabel: unitLabel(variant),
    saleType: variant.saleType,
    pricePaisa: variant.pricePaisa,
    mrpPaisa: variant.mrpPaisa,
    imageUrl: product.imageUrl,
    stock: variant.stock.state,
    maxQtyMilli:
      variant.stock.state === "out"
        ? 0
        : variant.stock.state === "low"
          ? variant.stock.availableMilli
          : null,
    blockedReason: variant.blockedReason,
  };
}

export function itemOfCard(card: StoreProductCardDto): StoreItem {
  return { ...storeItemOf(card, card.variant), name: card.name };
}

export function itemOfProduct(product: StoreProductDto, variant: StoreVariantDto): StoreItem {
  return storeItemOf(
    { slug: product.slug, name: product.name, imageUrl: product.images[0] ?? null },
    variant,
    product.variants.length,
  );
}

/** ONL-15 (D-172): while the order is out the rider moves: ask every 30 s. */
export const TRACK_POLL_MS = 30_000;
/** Before and after, the order changes slowly. */
const SLOW_POLL_MS = 120_000;
const FINAL: readonly OrderStatus[] = ["delivered", "cancelled", "returned"];

/** How often a tracking view asks again: fast while out, slowly before, never once it is over. */
export function trackingInterval(status: OrderStatus): number | false {
  if (FINAL.includes(status)) return false;
  return status === "out_for_delivery" ? TRACK_POLL_MS : SLOW_POLL_MS;
}

/**
 * ADS-01 (D-224): which sponsored products a browse page asks for — search results when there is
 * a search, else the category page, else the home page; on the first page only, with a branch.
 */
export function sponsoredQueryOf(page: {
  readonly branchId: string | null;
  readonly categoryId: string | null;
  readonly q: string;
  readonly page: number;
}): {
  readonly branchId: string;
  readonly slot: "search" | "category" | "home";
  readonly categoryId?: string;
  readonly q?: string;
} | null {
  if (page.branchId === null || page.page !== 1) return null;
  const q = page.q.trim();
  const category = page.categoryId ? { categoryId: page.categoryId } : {};
  if (q !== "") return { branchId: page.branchId, slot: "search", q, ...category };
  if (page.categoryId) return { branchId: page.branchId, slot: "category", ...category };
  return { branchId: page.branchId, slot: "home" };
}
