import {
  paisa,
  uuidv7,
  type B2bPriceListDto,
  type CatalogSearchResultDto,
  type Paisa,
  type SaleType,
} from "@supershop/shared";

/** One price of the list: the first row of a product starts at 0, later rows are breaks. */
export interface PriceRow {
  readonly key: string;
  readonly variantId: string;
  readonly sku: string;
  readonly name: string;
  readonly unitCode: string;
  readonly allowsFraction: boolean;
  readonly shelfPricePaisa: number;
  readonly minQtyMilli: number | null;
  readonly price: Paisa | null;
}

export interface PriceListForm {
  readonly name: string;
  readonly validFrom: string;
  readonly validTo: string;
  readonly notes: string;
  readonly rows: readonly PriceRow[];
}

export const emptyPriceList: PriceListForm = {
  name: "",
  validFrom: "",
  validTo: "",
  notes: "",
  rows: [],
};

/** A product sold by the piece takes whole quantities only; weight and volume take fractions. */
export const allowsFractionOf = (saleType: SaleType | undefined) => saleType !== "piece";

/** Rows of a saved list, each in its product's unit. */
export function priceListForm(list: B2bPriceListDto): PriceListForm {
  return {
    name: list.name,
    validFrom: list.validFrom ?? "",
    validTo: list.validTo ?? "",
    notes: list.notes ?? "",
    rows: list.items.map((item) => ({
      key: uuidv7(),
      variantId: item.variantId,
      sku: item.sku,
      name: item.name,
      unitCode: item.unitCode ?? "",
      allowsFraction: allowsFractionOf(item.saleType),
      shelfPricePaisa: item.shelfPricePaisa,
      minQtyMilli: item.minQtyMilli,
      price: paisa(item.pricePaisa),
    })),
  };
}

const searchName = (item: CatalogSearchResultDto) =>
  item.variantName && item.variantName !== item.productName
    ? `${item.productName} ${item.variantName}`
    : item.productName;

/** Adds a product at its shelf price from the first unit; a product already listed stays once. */
export function addProduct(rows: readonly PriceRow[], item: CatalogSearchResultDto): PriceRow[] {
  if (rows.some((row) => row.variantId === item.variantId)) return [...rows];
  return [
    ...rows,
    {
      key: uuidv7(),
      variantId: item.variantId,
      sku: item.sku,
      name: searchName(item),
      unitCode: item.unitCode,
      allowsFraction: allowsFractionOf(item.saleType),
      shelfPricePaisa: item.pricePaisa,
      minQtyMilli: 0,
      price: paisa(item.pricePaisa),
    },
  ];
}

/** A quantity break for the product, right after its last row; the quantity is typed next. */
export function addBreak(rows: readonly PriceRow[], variantId: string): PriceRow[] {
  const last = rows.findLastIndex((row) => row.variantId === variantId);
  const model = rows[last];
  if (!model) return [...rows];
  const next = { ...model, key: uuidv7(), minQtyMilli: null, price: null };
  return [...rows.slice(0, last + 1), next, ...rows.slice(last + 1)];
}

/** Removes a row; removing a product's first row removes its breaks too. */
export function removeRow(rows: readonly PriceRow[], key: string): PriceRow[] {
  const row = rows.find((entry) => entry.key === key);
  if (!row) return [...rows];
  if (row.minQtyMilli === 0) return rows.filter((entry) => entry.variantId !== row.variantId);
  return rows.filter((entry) => entry.key !== key);
}

/** Problems keyed by field, and by `row.<key>` for a price row. */
export function priceListProblems(form: PriceListForm): Record<string, string> {
  const problems: Record<string, string> = {};
  if (!form.name.trim()) problems.name = "Name the price list";
  if (form.validFrom && form.validTo && form.validTo < form.validFrom)
    problems.validTo = "The list ends before it starts";
  const seen = new Set<string>();
  form.rows.forEach((row) => {
    const at = `row.${row.key}`;
    const pair = `${row.variantId}@${row.minQtyMilli ?? "?"}`;
    if (row.price === null) problems[at] = "Enter the price";
    else if (row.minQtyMilli === null) problems[at] = "Enter the quantity this price starts at";
    else if (seen.has(pair)) problems[at] = "This quantity is listed twice";
    seen.add(pair);
  });
  return problems;
}

/** The items the API keeps: every product's rows from the smallest quantity up. */
export function priceListItems(rows: readonly PriceRow[]) {
  return rows
    .map((row) => ({
      variantId: row.variantId,
      minQtyMilli: row.minQtyMilli ?? 0,
      pricePaisa: row.price ?? paisa(0),
    }))
    .toSorted((a, b) => a.variantId.localeCompare(b.variantId) || a.minQtyMilli - b.minQtyMilli);
}

export function priceListBody(form: PriceListForm) {
  return {
    name: form.name.trim(),
    validFrom: form.validFrom || null,
    validTo: form.validTo || null,
    notes: form.notes.trim() || null,
    items: priceListItems(form.rows),
  };
}

/** How a list price sits against the shelf: "below", "same" or "above". */
export function againstShelf(row: { pricePaisa: number; shelfPricePaisa: number }) {
  if (row.pricePaisa < row.shelfPricePaisa) return "below" as const;
  return row.pricePaisa === row.shelfPricePaisa ? ("same" as const) : ("above" as const);
}
