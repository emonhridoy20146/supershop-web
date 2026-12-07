import { paisa, type CatalogSearchResultDto, type FieldDayDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  addLine,
  collectionBody,
  collectionProblems,
  dayProgress,
  emptyCollection,
  FIELD_COLLECTION_METHODS,
  lastVisitText,
  linesKey,
  MILLI_PER_UNIT,
  orderLines,
  orderProblems,
  phonePoint,
  visitBody,
} from "./model";

const HALF_KG_MILLI = 500;
const AMOUNT_PAISA = 125_000;
/** Two beats: two of the three stops visited. */
const VISITED = 2;
const STOPS = 3;

const item = (variantId: string, saleType: "piece" | "weight") =>
  ({ variantId, saleType }) as CatalogSearchResultDto;

describe("field orders (B2B-06)", () => {
  it("adds each product once, a piece at one and a weighed product at half a unit", () => {
    const once = addLine([], item("a", "piece"));
    const twice = addLine(addLine(once, item("b", "weight")), item("a", "piece"));
    expect(twice.map((line) => [line.item.variantId, line.qtyMilli])).toEqual([
      ["a", MILLI_PER_UNIT],
      ["b", HALF_KG_MILLI],
    ]);
    expect(orderLines(twice)).toEqual([
      { variantId: "a", qtyMilli: MILLI_PER_UNIT },
      { variantId: "b", qtyMilli: HALF_KG_MILLI },
    ]);
  });
});

describe("the rep's day", () => {
  const stop = (visitedToday: boolean) =>
    ({ visitedToday }) as FieldDayDto["beats"][number]["stops"][number];
  it("counts the stops visited today across beats", () => {
    const day = {
      beats: [{ stops: [stop(true), stop(false)] }, { stops: [stop(true)] }],
    } as unknown as FieldDayDto;
    expect(dayProgress(day)).toEqual({ done: VISITED, total: STOPS });
  });

  it("says when the customer was last visited and how it went", () => {
    expect(lastVisitText(null, String)).toBe("Not visited yet");
    expect(lastVisitText({ at: "3 Dec", outcome: "closed" }, String)).toBe("Shop closed · 3 Dec");
  });
});

describe("collections in the field", () => {
  it("needs an amount, and a transaction id for anything but cash", () => {
    expect(collectionProblems(emptyCollection)).toEqual({ amount: "Enter the amount received" });
    expect(
      collectionProblems({ method: "bkash", amount: paisa(AMOUNT_PAISA), reference: " " }),
    ).toEqual({ reference: "Enter the transaction ID" });
    expect(FIELD_COLLECTION_METHODS).not.toContain("card");
  });

  it("settles the oldest bills first and keeps no reference for cash", () => {
    expect(
      collectionBody(
        { method: "cash", amount: paisa(AMOUNT_PAISA), reference: "ignored" },
        "id",
        "customer",
      ),
    ).toEqual({
      id: "id",
      customerId: "customer",
      method: "cash",
      amountPaisa: AMOUNT_PAISA,
      reference: null,
      notes: "Collected on a field visit",
      allocations: [],
    });
  });
});

describe("pricing and the visit (B2B-06)", () => {
  it("knows when the priced lines changed", () => {
    const lines = addLine([], item("a", "piece"));
    expect(linesKey(lines)).toBe(`a:${MILLI_PER_UNIT}`);
    expect(linesKey([{ item: item("a", "piece"), qtyMilli: HALF_KG_MILLI }])).not.toBe(
      linesKey(lines),
    );
  });

  it("asks for a product and a quantity on every line", () => {
    expect(orderProblems([])).toEqual({ lines: "Add at least one product" });
    expect(orderProblems([{ item: item("a", "piece"), qtyMilli: 0 }])).toEqual({
      lines: "Enter a quantity on every line",
    });
    expect(orderProblems(addLine([], item("a", "piece")))).toEqual({});
  });

  it("links the order or the money and drops an empty note", () => {
    const stop = { customer: { id: "c" } } as Parameters<typeof visitBody>[0]["stop"];
    expect(
      visitBody({
        id: "v",
        stop,
        beatId: "b",
        outcome: "order",
        location: null,
        note: " ",
        salesOrderId: "o",
      }),
    ).toEqual({
      id: "v",
      customerId: "c",
      beatId: "b",
      outcome: "order",
      location: null,
      note: null,
      salesOrderId: "o",
      paymentId: null,
    });
    expect(
      visitBody({ id: "v", stop, beatId: "b", outcome: "closed", location: null, note: " Shut " })
        .note,
    ).toBe("Shut");
  });
});

describe("the visit location", () => {
  /** Satmatha, Bogura, and a point in the sea far off Bangladesh. */
  const BOGURA = { latitude: 24.8465, longitude: 89.3773 };
  const AT_SEA = { latitude: 10, longitude: 80 };

  it("keeps a fix in Bangladesh and drops one outside", () => {
    expect(phonePoint(BOGURA)).toEqual({ lat: BOGURA.latitude, lng: BOGURA.longitude });
    expect(phonePoint(AT_SEA)).toBeNull();
  });
});
