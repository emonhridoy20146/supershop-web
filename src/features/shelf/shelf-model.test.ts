import { describe, expect, it } from "vitest";
import {
  changesText,
  countByBay,
  emptyFixture,
  fixtureFields,
  fixtureProblems,
  fixtureShape,
  layoutBody,
  layoutChanges,
  layoutProblems,
  newSlotForm,
  nextPosition,
  shelvesTopDown,
  slotOf,
  slotProblems,
  slotsOn,
  wholeIn,
  type LayoutSlot,
} from "./planogram-model";
import { labelLocationText, onOffer, refreshText } from "./esl-model";

const RICE = { id: "v-rice", sku: "RICE5", name: "Rice 5 kg", unitCode: "pcs" };
const DAL = { id: "v-dal", sku: "DAL", name: "Loose dal", unitCode: "kg", byMeasure: true };
const FIXTURE = { bays: 2, shelvesPerBay: 3 };

const slot = (patch: Partial<LayoutSlot>): LayoutSlot => ({
  key: "k1",
  bay: 1,
  shelf: 1,
  position: 1,
  variant: RICE,
  facings: 2,
  depth: 3,
  stack: 1,
  capacityMilli: null,
  minDisplayMilli: null,
  ...patch,
});

describe("fixture form (CAT-17)", () => {
  it("checks the code, name and size", () => {
    expect(fixtureProblems(emptyFixture)).toEqual({
      code: "Use 1–16 capital letters, digits or dashes",
      name: "Give the fixture a name",
    });
    const form = { ...emptyFixture, code: "a-03", name: "Rice", bays: "0", shelvesPerBay: "21" };
    expect(fixtureProblems(form)).toEqual({
      bays: "Between 1 and 50",
      shelvesPerBay: "Between 1 and 20",
    });
  });

  it("sends trimmed fields, the code in capitals and empty text as null", () => {
    expect(
      fixtureFields({ ...emptyFixture, code: " a-03 ", name: " Rice ", aisle: " ", notes: "" }),
    ).toEqual({
      code: "A-03",
      name: "Rice",
      kind: "gondola",
      aisle: null,
      bays: 4,
      shelvesPerBay: 5,
      locationId: null,
      notes: null,
    });
  });

  it("describes the shape", () => {
    expect(fixtureShape({ aisle: "3", bays: 4, shelvesPerBay: 5 })).toBe(
      "Aisle 3 · 4 bays × 5 shelves",
    );
    expect(fixtureShape({ aisle: null, bays: 1, shelvesPerBay: 1 })).toBe("1 bay × 1 shelf");
  });

  it("reads whole numbers in range only", () => {
    expect(wholeIn("3", 1, 5)).toBe(3);
    expect(wholeIn("2.5", 1, 5)).toBeNull();
    expect(wholeIn("", 1, 5)).toBeNull();
    expect(wholeIn("6", 1, 5)).toBeNull();
  });
});

describe("layout (CAT-17)", () => {
  const slots = [
    slot({ key: "a", position: 2 }),
    slot({ key: "b", position: 1 }),
    slot({ key: "c", shelf: 2 }),
    slot({ key: "d", bay: 2 }),
  ];

  it("lists shelves from the top and slots from the left", () => {
    expect(shelvesTopDown(3)).toEqual([3, 2, 1]);
    expect(slotsOn(slots, 1, 1).map((entry) => entry.key)).toEqual(["b", "a"]);
    expect(nextPosition(slots, 1, 1)).toBe(3);
    expect(nextPosition(slots, 1, 3)).toBe(1);
    expect(countByBay(slots).get(1)).toBe(3);
  });

  it("finds shared places, slots outside the fixture and missing capacity", () => {
    expect(
      layoutProblems(
        [slot({ key: "a" }), slot({ key: "b" }), slot({ key: "c", bay: 3, variant: DAL })],
        FIXTURE,
      ),
    ).toEqual([
      "Bay 1, shelf 1, position 1: two items share it",
      "Bay 3, shelf 1, position 1: outside the fixture",
      "Bay 3, shelf 1, position 1: enter what the shelf holds for Loose dal",
    ]);
  });

  it("counts what changed against the saved layout", () => {
    const saved = [slot({ key: "a" }), slot({ key: "b", position: 2 })];
    const current = [slot({ key: "a", facings: 4 }), slot({ key: "c", position: 3 })];
    const changes = layoutChanges(saved, current);
    expect(changes).toEqual({ added: 1, changed: 1, removed: 1, total: 3 });
    expect(changesText(changes)).toBe("1 added, 1 changed, 1 removed");
    expect(changesText(layoutChanges(saved, saved))).toBe("No changes");
  });

  it("sends the whole layout with the reason or null", () => {
    expect(layoutBody([slot({})], "  ")).toEqual({
      positions: [
        {
          bay: 1,
          shelf: 1,
          position: 1,
          variantId: "v-rice",
          facings: 2,
          depth: 3,
          stack: 1,
          capacityMilli: null,
          minDisplayMilli: null,
        },
      ],
      reason: null,
    });
    expect(layoutBody([], " New season ").reason).toBe("New season");
  });
});

describe("slot form (CAT-17)", () => {
  it("needs an item, a free place inside the fixture and a capacity for loose goods", () => {
    const form = { ...newSlotForm(1, 1, 1), bay: "3" };
    expect(slotProblems(form, FIXTURE, [])).toEqual({
      variant: "Choose the item",
      bay: "Between 1 and 2",
    });
    const loose = { ...newSlotForm(1, 1, 1), variant: DAL };
    expect(slotProblems(loose, FIXTURE, [slot({})])).toEqual({
      capacityMilli: "Goods sold by weight or volume need what the shelf holds",
      position: "Another item is in this position",
    });
    const tooHigh = { ...loose, capacityMilli: 5_000, minDisplayMilli: 6_000, position: "2" };
    expect(slotProblems(tooHigh, FIXTURE, [slot({})])).toEqual({
      minDisplayMilli: "No more than what the shelf holds",
    });
  });

  it("makes the slot from a valid form", () => {
    const form = { ...newSlotForm(2, 3, 4), variant: RICE, facings: "5" };
    expect(slotOf("k9", form, RICE)).toMatchObject({
      key: "k9",
      bay: 2,
      shelf: 3,
      position: 4,
      facings: 5,
    });
  });
});

describe("shelf labels (INT-06)", () => {
  it("says where the label is", () => {
    const location = { fixtureCode: "A-03", aisle: "3", bay: 2, shelf: 1, position: 4 };
    expect(labelLocationText(location)).toBe("Aisle 3 · A-03 bay 2, shelf 1, position 4");
    expect(labelLocationText({ ...location, aisle: null })).toBe("A-03 bay 2, shelf 1, position 4");
    expect(labelLocationText(null)).toBeNull();
  });

  it("shows an offer only when the till charges less", () => {
    expect(onOffer({ pricePaisa: 9_000, regularPricePaisa: 10_000 })).toBe(true);
    expect(onOffer({ pricePaisa: 10_000, regularPricePaisa: 10_000 })).toBe(false);
  });

  it("sums up a refresh", () => {
    expect(refreshText({ added: 3, changed: 8, removed: 1 })).toBe(
      "12 labels to send: 3 new, 8 changed, 1 removed",
    );
    expect(refreshText({ added: 0, changed: 1, removed: 0 })).toBe("1 label to send: 1 changed");
    expect(refreshText({ added: 0, changed: 0, removed: 0 })).toBe(
      "Every label is already up to date",
    );
  });
});
