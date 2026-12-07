import {
  COLLECTION_METHODS,
  geoPointSchema,
  type GeoPoint,
  VISIT_OUTCOME_LABELS,
  type CatalogSearchResultDto,
  type CollectionMethod,
  type FieldDayDto,
  type Paisa,
  type VisitOutcome,
} from "@supershop/shared";

/** One stop of the rep's day, as the API sends it. */
export type FieldStop = FieldDayDto["beats"][number]["stops"][number];

/** A product line of an order being taken at the customer's shop. */
export interface FieldLine {
  readonly item: CatalogSearchResultDto;
  readonly qtyMilli: number;
}

export const MILLI_PER_UNIT = 1_000;
/** A weighed product starts at half a kilogram, a piece at one. */
const HALF_UNIT_MILLI = 500;

export function firstQtyOf(item: CatalogSearchResultDto): number {
  return item.saleType === "piece" ? MILLI_PER_UNIT : HALF_UNIT_MILLI;
}

/** The order body's lines: every product once, priced by the server (the customer's price today). */
export function orderLines(lines: readonly FieldLine[]) {
  return lines.map((line) => ({ variantId: line.item.variantId, qtyMilli: line.qtyMilli }));
}

/** Adds a product, or leaves the lines alone when it is already there. */
export function addLine(lines: readonly FieldLine[], item: CatalogSearchResultDto): FieldLine[] {
  if (lines.some((line) => line.item.variantId === item.variantId)) return [...lines];
  return [...lines, { item, qtyMilli: firstQtyOf(item) }];
}

/** Outcomes recorded without an order or a payment. */
export const QUIET_OUTCOMES: readonly VisitOutcome[] = ["no_order", "closed", "not_visited"];

export const QUIET_OUTCOME_HINTS: Readonly<Partial<Record<VisitOutcome, string>>> = {
  no_order: "Met the customer; they did not order today.",
  closed: "The shop was shut when you came.",
  not_visited: "You could not get there today.",
};

/** "Took an order · 3 Dec" — the last visit in a line. */
export function lastVisitText(
  lastVisit: FieldStop["lastVisit"],
  formatDate: (value: string) => string,
): string {
  if (!lastVisit) return "Not visited yet";
  return `${VISIT_OUTCOME_LABELS[lastVisit.outcome]} · ${formatDate(lastVisit.at)}`;
}

/** How many of the day's stops are done. */
export function dayProgress(day: FieldDayDto): { readonly done: number; readonly total: number } {
  const stops = day.beats.flatMap((beat) => beat.stops);
  return { done: stops.filter((stop) => stop.visitedToday).length, total: stops.length };
}

// Collection ------------------------------------------------------------------------------------

export interface CollectionForm {
  readonly method: CollectionMethod;
  readonly amount: Paisa | null;
  readonly reference: string;
}

export const emptyCollection: CollectionForm = { method: "cash", amount: null, reference: "" };

/** Methods a rep takes in the field (no card machine with them). */
export const FIELD_COLLECTION_METHODS: readonly CollectionMethod[] = COLLECTION_METHODS.filter(
  (method) => method !== "card",
);

export function collectionProblems(form: CollectionForm): Record<string, string> {
  const problems: Record<string, string> = {};
  if (form.amount === null || form.amount <= 0) problems.amount = "Enter the amount received";
  if (form.method !== "cash" && form.reference.trim() === "")
    problems.reference = "Enter the transaction ID";
  return problems;
}

export function collectionBody(form: CollectionForm, id: string, customerId: string) {
  return {
    id,
    customerId,
    method: form.method,
    amountPaisa: form.amount ?? 0,
    reference: form.method === "cash" ? null : form.reference.trim(),
    notes: "Collected on a field visit",
    allocations: [],
  };
}

// Order pricing -----------------------------------------------------------------------------------

/** The lines as one key: the priced draft is stale once this differs from what was priced. */
export function linesKey(lines: readonly FieldLine[]): string {
  return lines.map((line) => `${line.item.variantId}:${line.qtyMilli}`).join(",");
}

export function orderProblems(lines: readonly FieldLine[]): Record<string, string> {
  if (lines.length === 0) return { lines: "Add at least one product" };
  if (lines.some((line) => line.qtyMilli <= 0)) return { lines: "Enter a quantity on every line" };
  return {};
}

/** The visit body; the location is left out when the phone has none. */
export function visitBody(input: {
  readonly id: string;
  readonly stop: FieldStop;
  readonly beatId: string;
  readonly outcome: VisitOutcome;
  readonly location: GeoPoint | null;
  readonly note: string;
  readonly salesOrderId?: string;
  readonly paymentId?: string;
}) {
  return {
    id: input.id,
    customerId: input.stop.customer.id,
    beatId: input.beatId,
    outcome: input.outcome,
    location: input.location,
    note: input.note.trim() === "" ? null : input.note.trim(),
    salesOrderId: input.salesOrderId ?? null,
    paymentId: input.paymentId ?? null,
  };
}

/** The phone's fix as a visit location; none when it is outside Bangladesh (a bad fix). */
export function phonePoint(coords: {
  readonly latitude: number;
  readonly longitude: number;
}): GeoPoint | null {
  const parsed = geoPointSchema.safeParse({ lat: coords.latitude, lng: coords.longitude });
  return parsed.success ? parsed.data : null;
}
