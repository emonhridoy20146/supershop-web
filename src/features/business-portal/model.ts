import {
  addPaisa,
  lineAmount,
  milliQty,
  paisa,
  type BusinessPortalItemDto,
  type BuyerRole,
  type Paisa,
  type PortalSheetResultDto,
} from "@supershop/shared";

/** A line of a quick order: the product as the portal knows it and how many. */
export interface QuickLine {
  readonly item: BusinessPortalItemDto;
  readonly qtyMilli: number | null;
}

const MILLI_PER_UNIT = 1_000;

/** Adds a product at one unit, or one more unit when it is already on the order. */
export function addItem(lines: readonly QuickLine[], item: BusinessPortalItemDto): QuickLine[] {
  const existing = lines.find((line) => line.item.variantId === item.variantId);
  if (!existing) return [...lines, { item, qtyMilli: MILLI_PER_UNIT }];
  return lines.map((line) =>
    line === existing ? { ...line, qtyMilli: (line.qtyMilli ?? 0) + MILLI_PER_UNIT } : line,
  );
}

/** Lines read from an uploaded sheet: a product already on the order takes the sheet's quantity. */
export function mergeSheet(
  lines: readonly QuickLine[],
  sheet: Pick<PortalSheetResultDto, "lines">,
): QuickLine[] {
  const fromSheet = new Map(sheet.lines.map((row) => [row.item.variantId, row]));
  const kept = lines.map((line) => {
    const row = fromSheet.get(line.item.variantId);
    return row ? { item: row.item, qtyMilli: row.qtyMilli } : line;
  });
  const known = new Set(lines.map((line) => line.item.variantId));
  const added = sheet.lines
    .filter((row) => !known.has(row.item.variantId))
    .map((row) => ({ item: row.item, qtyMilli: row.qtyMilli }));
  return [...kept, ...added];
}

/** The company's price for a quantity: the deepest quantity break it reaches, else the unit price. */
export function priceFor(item: BusinessPortalItemDto, qtyMilli: number | null): Paisa {
  const reached = item.breaks
    .filter((entry) => qtyMilli !== null && qtyMilli >= entry.minQtyMilli)
    .sort((a, b) => b.minQtyMilli - a.minQtyMilli);
  return paisa(reached[0]?.pricePaisa ?? item.unitPricePaisa);
}

/** What the order comes to at the company's prices (the shop prices it again when placed). */
export function estimateTotal(lines: readonly QuickLine[]): Paisa {
  return addPaisa(
    ...lines.map((line) =>
      lineAmount(priceFor(line.item, line.qtyMilli), milliQty(line.qtyMilli ?? 0)),
    ),
  );
}

export function quickProblems(lines: readonly QuickLine[]): Record<string, string> {
  if (lines.length === 0) return { lines: "Add at least one product" };
  return Object.fromEntries(
    lines.flatMap((line) =>
      line.qtyMilli === null || line.qtyMilli <= 0
        ? [[`line.${line.item.variantId}`, "Enter the quantity"]]
        : [],
    ),
  );
}

/** The lines as the portal takes them: by SKU, with the quantity. */
export function quickLinesBody(lines: readonly QuickLine[]) {
  return lines.map((line) => ({ code: line.item.sku, qtyMilli: line.qtyMilli ?? 0 }));
}

/** What a buyer's role lets them do in the portal (the API checks again). */
export interface BuyerCan {
  readonly order: boolean;
  readonly approve: boolean;
  readonly finance: boolean;
}

const ROLE_CAN: Readonly<Record<BuyerRole, BuyerCan>> = {
  buyer: { order: true, approve: false, finance: false },
  approver: { order: true, approve: true, finance: true },
  finance: { order: false, approve: false, finance: true },
};

export function buyerCan(role: BuyerRole): BuyerCan {
  return ROLE_CAN[role];
}

/** What happens to an order the buyer places. */
export function placedText(role: BuyerRole): string {
  return buyerCan(role).approve
    ? "Your order goes straight to the shop."
    : "Your order waits for your company's approver before it goes to the shop.";
}
