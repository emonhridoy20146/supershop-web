import {
  paisa,
  type B2bDocLineDto,
  type BusinessCustomerDto,
  type CatalogSearchResultDto,
  type Paisa,
  type QuoteAction,
  type QuoteDto,
  type QuoteStatus,
} from "@supershop/shared";

/** A line of a quote or sales order as typed: no agreed price means the company's own price. */
export interface DocLine {
  readonly variantId: string;
  readonly name: string;
  readonly sku: string;
  readonly unitCode: string;
  readonly allowsFraction: boolean;
  readonly qtyMilli: number | null;
  readonly agreedPrice: Paisa | null;
  /** The company's price when the line was last priced, for comparison (null until priced). */
  readonly listPricePaisa: number | null;
  readonly note: string;
}

const MILLI_PER_UNIT = 1_000;

const itemName = (item: CatalogSearchResultDto) =>
  item.variantName && item.variantName !== item.productName
    ? `${item.productName} ${item.variantName}`
    : item.productName;

export function lineName(variant: B2bDocLineDto["variant"]): string {
  return variant.name && variant.name !== variant.productName
    ? `${variant.productName} ${variant.name}`
    : variant.productName;
}

/** Adds a product at one unit; a product already on the document is left as it is. */
export function addDocLine(lines: readonly DocLine[], item: CatalogSearchResultDto): DocLine[] {
  if (lines.some((line) => line.variantId === item.variantId)) return [...lines];
  return [
    ...lines,
    {
      variantId: item.variantId,
      name: itemName(item),
      sku: item.sku,
      unitCode: item.unitCode,
      allowsFraction: item.saleType !== "piece",
      qtyMilli: MILLI_PER_UNIT,
      agreedPrice: null,
      listPricePaisa: null,
      note: "",
    },
  ];
}

/** Lines of a saved document: a price equal to the company's own stays "their price". */
export function docLinesFrom(lines: readonly B2bDocLineDto[]): DocLine[] {
  return lines.map((line) => ({
    variantId: line.variant.id,
    name: lineName(line.variant),
    sku: line.variant.sku,
    unitCode: line.variant.unitCode,
    allowsFraction: true,
    qtyMilli: line.qtyMilli,
    agreedPrice:
      line.unitPricePaisa === line.listUnitPricePaisa ? null : paisa(line.unitPricePaisa),
    listPricePaisa: line.listUnitPricePaisa,
    note: line.note ?? "",
  }));
}

export function docLineProblems(lines: readonly DocLine[]): Record<string, string> {
  if (lines.length === 0) return { lines: "Add at least one product" };
  return Object.fromEntries(
    lines.flatMap((line) =>
      line.qtyMilli === null || line.qtyMilli <= 0
        ? [[`line.${line.variantId}`, "Enter the quantity"]]
        : [],
    ),
  );
}

/** The lines the API prices: the agreed price only where one was typed. */
export function docLinesBody(lines: readonly DocLine[]) {
  return lines.map((line) => ({
    variantId: line.variantId,
    qtyMilli: line.qtyMilli ?? 0,
    ...(line.agreedPrice === null ? {} : { unitPricePaisa: line.agreedPrice }),
    ...(line.note.trim() ? { note: line.note.trim() } : {}),
  }));
}

/** The company's default delivery address, or its first. */
export function defaultAddressId(company: BusinessCustomerDto | null): string {
  if (!company) return "";
  return (company.addresses.find((row) => row.isDefault) ?? company.addresses[0])?.id ?? "";
}

/** True when a line's agreed price is below the company's own price (needs approval on a quote). */
export function belowList(line: Pick<B2bDocLineDto, "unitPricePaisa" | "listUnitPricePaisa">) {
  return line.unitPricePaisa < line.listUnitPricePaisa;
}

const DRAFT_MOVES: readonly QuoteAction[] = ["send", "cancel"];
const UNAPPROVED_DRAFT_MOVES: readonly QuoteAction[] = ["submit", "cancel"];
const STATUS_MOVES: Readonly<Partial<Record<QuoteStatus, readonly QuoteAction[]>>> = {
  pending_approval: ["approve", "reject", "cancel"],
  sent: ["accept", "decline", "cancel"],
  accepted: ["cancel"],
};

/** The moves a quote can make now (the API checks them again). */
export function quoteMoves(quote: QuoteDto): readonly QuoteAction[] {
  if (quote.status !== "draft") return STATUS_MOVES[quote.status] ?? [];
  return quote.needsApproval && !quote.approvedBy ? UNAPPROVED_DRAFT_MOVES : DRAFT_MOVES;
}
