import {
  FIXTURE_CODE_PATTERN,
  MAX_DEPTH,
  MAX_FACINGS,
  MAX_FIXTURE_BAYS,
  MAX_FIXTURE_SHELVES,
  MAX_SHELF_POSITIONS,
  MAX_STACK,
  slotCapacityMilli,
  slotMinDisplayMilli,
  type FixtureDto,
  type FixtureKind,
  type PlanogramPositionDto,
  type PlanogramSlotStatus,
} from "@supershop/shared";

/** A badge colour (the `tone` of `<Badge>`). */
export type Tone =
  "neutral" | "primary" | "success" | "warning" | "destructive" | "info" | "outline";

/**
 * CAT-17 (D-186): planograms. A fixture (gondola, chiller…) has bays left to right and shelves
 * counted from the bottom; each slot holds one SKU with its facings, depth and stack. The layout
 * is edited on the page and sent whole.
 */

// Fixture form ----------------------------------------------------------------------------------

export interface FixtureForm {
  readonly code: string;
  readonly name: string;
  readonly kind: FixtureKind;
  readonly aisle: string;
  readonly bays: string;
  readonly shelvesPerBay: string;
  readonly locationId: string;
  readonly notes: string;
}

const DEFAULT_BAYS = "4";
const DEFAULT_SHELVES = "5";

export const emptyFixture: FixtureForm = {
  code: "",
  name: "",
  kind: "gondola",
  aisle: "",
  bays: DEFAULT_BAYS,
  shelvesPerBay: DEFAULT_SHELVES,
  locationId: "",
  notes: "",
};

export function fixtureFormOf(fixture: FixtureDto): FixtureForm {
  return {
    code: fixture.code,
    name: fixture.name,
    kind: fixture.kind,
    aisle: fixture.aisle ?? "",
    bays: String(fixture.bays),
    shelvesPerBay: String(fixture.shelvesPerBay),
    locationId: fixture.location?.id ?? "",
    notes: fixture.notes ?? "",
  };
}

/** A whole number in [min, max], or null. */
export function wholeIn(text: string, min: number, max: number): number | null {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  const value = Number(trimmed);
  return Number.isInteger(value) && value >= min && value <= max ? value : null;
}

export function fixtureProblems(form: FixtureForm): Record<string, string> {
  const problems: Record<string, string> = {};
  if (!FIXTURE_CODE_PATTERN.test(form.code.trim().toUpperCase()))
    problems.code = "Use 1–16 capital letters, digits or dashes";
  if (!form.name.trim()) problems.name = "Give the fixture a name";
  if (wholeIn(form.bays, 1, MAX_FIXTURE_BAYS) === null)
    problems.bays = `Between 1 and ${MAX_FIXTURE_BAYS}`;
  if (wholeIn(form.shelvesPerBay, 1, MAX_FIXTURE_SHELVES) === null)
    problems.shelvesPerBay = `Between 1 and ${MAX_FIXTURE_SHELVES}`;
  return problems;
}

const orNull = (text: string) => (text.trim() === "" ? null : text.trim());

/** The fields both create and update send (call after `fixtureProblems` is empty). */
export function fixtureFields(form: FixtureForm) {
  return {
    code: form.code.trim().toUpperCase(),
    name: form.name.trim(),
    kind: form.kind,
    aisle: orNull(form.aisle),
    bays: wholeIn(form.bays, 1, MAX_FIXTURE_BAYS) ?? 1,
    shelvesPerBay: wholeIn(form.shelvesPerBay, 1, MAX_FIXTURE_SHELVES) ?? 1,
    locationId: orNull(form.locationId),
    notes: orNull(form.notes),
  };
}

/** "Aisle 3 · 4 bays × 5 shelves". */
export function fixtureShape(fixture: Pick<FixtureDto, "aisle" | "bays" | "shelvesPerBay">) {
  const size = `${fixture.bays} bay${fixture.bays === 1 ? "" : "s"} × ${fixture.shelvesPerBay} shel${fixture.shelvesPerBay === 1 ? "f" : "ves"}`;
  return fixture.aisle ? `Aisle ${fixture.aisle} · ${size}` : size;
}

/** "Bay 2, shelf 3, position 1" — shelves count from the bottom. */
export const slotText = (slot: { bay: number; shelf: number; position: number }) =>
  `Bay ${slot.bay}, shelf ${slot.shelf}, position ${slot.position}`;

// Layout ----------------------------------------------------------------------------------------

export interface LayoutVariant {
  readonly id: string;
  readonly sku: string;
  readonly name: string;
  readonly unitCode: string;
  /** Known only for SKUs picked on this page; weight/volume goods need a capacity. */
  readonly byMeasure?: boolean;
}

export interface LayoutSlot {
  readonly key: string;
  readonly bay: number;
  readonly shelf: number;
  readonly position: number;
  readonly variant: LayoutVariant;
  readonly facings: number;
  readonly depth: number;
  readonly stack: number;
  readonly capacityMilli: number | null;
  readonly minDisplayMilli: number | null;
}

export function layoutOf(positions: readonly PlanogramPositionDto[]): LayoutSlot[] {
  return positions.map((entry) => ({
    key: entry.id,
    bay: entry.bay,
    shelf: entry.shelf,
    position: entry.position,
    variant: entry.variant,
    facings: entry.facings,
    depth: entry.depth,
    stack: entry.stack,
    capacityMilli: entry.capacityMilli,
    minDisplayMilli: entry.minDisplayMilli,
  }));
}

/** Shelves of a bay from the top down, as they are seen standing in front of it. */
export function shelvesTopDown(shelvesPerBay: number): number[] {
  return Array.from({ length: shelvesPerBay }, (_, index) => shelvesPerBay - index);
}

export const baysOf = (bays: number): number[] =>
  Array.from({ length: bays }, (_, index) => index + 1);

export function slotsOn(slots: readonly LayoutSlot[], bay: number, shelf: number): LayoutSlot[] {
  return slots
    .filter((slot) => slot.bay === bay && slot.shelf === shelf)
    .sort((a, b) => a.position - b.position);
}

/** The next free position on a shelf (after the right-most one), or null when it is full. */
export function nextPosition(slots: readonly LayoutSlot[], bay: number, shelf: number) {
  const taken = slotsOn(slots, bay, shelf).map((slot) => slot.position);
  const next = taken.length === 0 ? 1 : Math.max(...taken) + 1;
  return next <= MAX_SHELF_POSITIONS ? next : null;
}

/** Slots per bay, for the bay chooser. */
export function countByBay(slots: readonly LayoutSlot[]): ReadonlyMap<number, number> {
  const counts = new Map<number, number>();
  for (const slot of slots) counts.set(slot.bay, (counts.get(slot.bay) ?? 0) + 1);
  return counts;
}

export const capacityOf = slotCapacityMilli;
export const minDisplayOf = slotMinDisplayMilli;

/** Problems the server would refuse, said where the slot is. */
export function layoutProblems(
  slots: readonly LayoutSlot[],
  fixture: Pick<FixtureDto, "bays" | "shelvesPerBay">,
): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const slot of slots) {
    const where = slotText(slot);
    const place = `${slot.bay}/${slot.shelf}/${slot.position}`;
    if (seen.has(place)) problems.push(`${where}: two items share it`);
    seen.add(place);
    if (slot.bay > fixture.bays || slot.shelf > fixture.shelvesPerBay)
      problems.push(`${where}: outside the fixture`);
    if (slot.variant.byMeasure && slot.capacityMilli === null)
      problems.push(`${where}: enter what the shelf holds for ${slot.variant.name}`);
  }
  return problems;
}

/** The PUT body: the whole layout. */
export function layoutBody(slots: readonly LayoutSlot[], reason: string) {
  return {
    positions: slots.map((slot) => ({
      bay: slot.bay,
      shelf: slot.shelf,
      position: slot.position,
      variantId: slot.variant.id,
      facings: slot.facings,
      depth: slot.depth,
      stack: slot.stack,
      capacityMilli: slot.capacityMilli,
      minDisplayMilli: slot.minDisplayMilli,
    })),
    reason: reason.trim() === "" ? null : reason.trim(),
  };
}

const placeKey = (slot: LayoutSlot) =>
  JSON.stringify([
    slot.bay,
    slot.shelf,
    slot.position,
    slot.variant.id,
    slot.facings,
    slot.depth,
    slot.stack,
    slot.capacityMilli,
    slot.minDisplayMilli,
  ]);

/** How many slots were added, changed or removed against the saved layout. */
export function layoutChanges(saved: readonly LayoutSlot[], current: readonly LayoutSlot[]) {
  const before = new Map(saved.map((slot) => [slot.key, placeKey(slot)]));
  const after = new Map(current.map((slot) => [slot.key, placeKey(slot)]));
  let added = 0;
  let changed = 0;
  for (const [key, value] of after) {
    const old = before.get(key);
    if (old === undefined) added += 1;
    else if (old !== value) changed += 1;
  }
  const removed = [...before.keys()].filter((key) => !after.has(key)).length;
  return { added, changed, removed, total: added + changed + removed };
}

/** "2 added, 1 changed". */
export function changesText(changes: { added: number; changed: number; removed: number }) {
  const parts = [
    changes.added ? `${changes.added} added` : "",
    changes.changed ? `${changes.changed} changed` : "",
    changes.removed ? `${changes.removed} removed` : "",
  ].filter(Boolean);
  return parts.length === 0 ? "No changes" : parts.join(", ");
}

// Slot form -------------------------------------------------------------------------------------

export interface SlotForm {
  readonly variant: LayoutVariant | null;
  readonly bay: string;
  readonly shelf: string;
  readonly position: string;
  readonly facings: string;
  readonly depth: string;
  readonly stack: string;
  readonly capacityMilli: number | null;
  readonly minDisplayMilli: number | null;
}

export function slotFormOf(slot: LayoutSlot): SlotForm {
  return {
    variant: slot.variant,
    bay: String(slot.bay),
    shelf: String(slot.shelf),
    position: String(slot.position),
    facings: String(slot.facings),
    depth: String(slot.depth),
    stack: String(slot.stack),
    capacityMilli: slot.capacityMilli,
    minDisplayMilli: slot.minDisplayMilli,
  };
}

export function newSlotForm(bay: number, shelf: number, position: number): SlotForm {
  return {
    variant: null,
    bay: String(bay),
    shelf: String(shelf),
    position: String(position),
    facings: "1",
    depth: "1",
    stack: "1",
    capacityMilli: null,
    minDisplayMilli: null,
  };
}

export function slotProblems(
  form: SlotForm,
  fixture: Pick<FixtureDto, "bays" | "shelvesPerBay">,
  others: readonly LayoutSlot[],
): Record<string, string> {
  const problems: Record<string, string> = {};
  if (!form.variant) problems.variant = "Choose the item";
  const bay = wholeIn(form.bay, 1, fixture.bays);
  const shelf = wholeIn(form.shelf, 1, fixture.shelvesPerBay);
  const position = wholeIn(form.position, 1, MAX_SHELF_POSITIONS);
  if (bay === null) problems.bay = `Between 1 and ${fixture.bays}`;
  if (shelf === null) problems.shelf = `Between 1 and ${fixture.shelvesPerBay}`;
  if (position === null) problems.position = `Between 1 and ${MAX_SHELF_POSITIONS}`;
  if (wholeIn(form.facings, 1, MAX_FACINGS) === null)
    problems.facings = `Between 1 and ${MAX_FACINGS}`;
  if (wholeIn(form.depth, 1, MAX_DEPTH) === null) problems.depth = `Between 1 and ${MAX_DEPTH}`;
  if (wholeIn(form.stack, 1, MAX_STACK) === null) problems.stack = `Between 1 and ${MAX_STACK}`;
  if (form.variant?.byMeasure && form.capacityMilli === null)
    problems.capacityMilli = "Goods sold by weight or volume need what the shelf holds";
  if (
    form.capacityMilli !== null &&
    form.minDisplayMilli !== null &&
    form.minDisplayMilli > form.capacityMilli
  )
    problems.minDisplayMilli = "No more than what the shelf holds";
  if (
    bay !== null &&
    shelf !== null &&
    position !== null &&
    others.some((slot) => slot.bay === bay && slot.shelf === shelf && slot.position === position)
  )
    problems.position = "Another item is in this position";
  return problems;
}

/** The slot from a valid form (call after `slotProblems` is empty). */
export function slotOf(key: string, form: SlotForm, variant: LayoutVariant): LayoutSlot {
  return {
    key,
    variant,
    bay: Number(form.bay),
    shelf: Number(form.shelf),
    position: Number(form.position),
    facings: Number(form.facings),
    depth: Number(form.depth),
    stack: Number(form.stack),
    capacityMilli: form.capacityMilli,
    minDisplayMilli: form.minDisplayMilli,
  };
}

// Shelf report ----------------------------------------------------------------------------------

export const SLOT_STATUS_TONES: Readonly<Record<PlanogramSlotStatus, Tone>> = {
  ok: "success",
  replenish: "warning",
  out_of_stock: "destructive",
  backstock: "info",
};

/** What to do about a slot, in a few words. */
export const SLOT_STATUS_ACTIONS: Readonly<Record<PlanogramSlotStatus, string>> = {
  ok: "Nothing to do",
  replenish: "Bring stock from the back",
  out_of_stock: "Reorder or take the label down",
  backstock: "Keep the extra in the back room",
};
