import type { StoreOrderDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  emptyReport,
  reportableItems,
  reportBody,
  reportProblems,
  reportValue,
  windowText,
  type ReportForm,
} from "./problem-model";

const EGGS_LEFT = 12000;
const EGGS_PRICE = 1250;
const MILK_PRICE = 9000;
const TWO = 2000;
const TWO_EGGS = 2500;
const TOO_LONG = 1001;
const ONE = 1000;
const EGGS_TOTAL = 15000;
const RICE_PRICE = 8000;

type Items = StoreOrderDto["items"];
const items: Items = [
  {
    id: "i1",
    variantId: "v1",
    name: "Eggs",
    qtyMilli: EGGS_LEFT,
    unitPricePaisa: EGGS_PRICE,
    lineTotalPaisa: EGGS_TOTAL,
    deliveredQtyMilli: EGGS_LEFT,
    reportableQtyMilli: EGGS_LEFT,
    fresh: false,
  },
  {
    id: "i2",
    variantId: "v2",
    name: "Milk",
    qtyMilli: ONE,
    unitPricePaisa: MILK_PRICE,
    lineTotalPaisa: MILK_PRICE,
    deliveredQtyMilli: ONE,
    reportableQtyMilli: ONE,
    fresh: true,
  },
  {
    id: "i3",
    variantId: "v3",
    name: "Rice",
    qtyMilli: ONE,
    unitPricePaisa: RICE_PRICE,
    lineTotalPaisa: RICE_PRICE,
    deliveredQtyMilli: ONE,
    reportableQtyMilli: 0,
    fresh: false,
  },
];
const window = { endsAt: "2026-12-10T10:00:00.000Z", freshEndsAt: "2026-12-09T10:00:00.000Z" };
const order = { status: "delivered" as const, items, problemWindow: window };
const NOW = new Date("2026-12-08T12:00:00.000Z");
const LATER = new Date("2026-12-11T12:00:00.000Z");

describe("reportableItems", () => {
  it("keeps delivered lines with units left", () => {
    expect(reportableItems(order).map((item) => item.id)).toEqual(["i1", "i2"]);
  });
  it("names what was sent instead", () => {
    const swapped = {
      ...order,
      items: items.map((item) =>
        item.id === "i1" ? { ...item, substitute: { variantId: "v9", name: "Duck eggs" } } : item,
      ),
    };
    expect(reportableItems(swapped)[0]?.name).toBe("Duck eggs (sent instead of Eggs)");
  });
  it("is empty before delivery", () => {
    expect(reportableItems({ ...order, status: "out_for_delivery" })).toEqual([]);
  });
});

describe("windowText", () => {
  it("names both deadlines when a fresh line is open", () => {
    expect(windowText(order, NOW)).toContain("fresh items by");
  });
  it("names one deadline without fresh lines", () => {
    const dry = { ...order, items: [items[0], items[2]].filter((item) => item !== undefined) };
    const text = windowText(dry, NOW);
    expect(text).toContain("Report it by");
    expect(text).not.toContain("fresh");
  });
  it("says the time has passed", () => {
    const closed = { ...order, items: items.map((item) => ({ ...item, reportableQtyMilli: 0 })) };
    expect(windowText(closed, LATER)).toBe(
      "The time to report a problem with this order has passed.",
    );
  });
  it("is null before delivery", () => {
    expect(windowText({ ...order, status: "packed", problemWindow: null }, NOW)).toBeNull();
  });
});

describe("the report form", () => {
  const open = reportableItems(order);
  const filled = (change: Partial<ReportForm> = {}): ReportForm => {
    const base = emptyReport(open, "i1");
    return {
      ...base,
      lines: { ...base.lines, i1: { on: true, qty: "2", kind: "damaged" } },
      note: "Two were broken",
      remedy: "wallet",
      ...change,
    };
  };

  it("starts with the chosen line ticked and the delivered units", () => {
    const form = emptyReport(open, "i2");
    expect(form.lines.i2).toEqual({ on: true, qty: "1", kind: "" });
    expect(form.lines.i1?.on).toBe(false);
  });

  it("asks for a line, a note and a remedy", () => {
    expect(reportProblems(emptyReport(open), open)).toEqual({
      lines: "Tick the items that had a problem",
      note: "Tell us what happened",
      remedy: "Choose what you would like",
    });
  });

  it("checks each ticked line", () => {
    const form = filled({
      lines: { i1: { on: true, qty: "13", kind: "" }, i2: { on: true, qty: "0", kind: "missing" } },
    });
    expect(reportProblems(form, open)).toEqual({
      "qty-i1": "At most 12, as delivered",
      "kind-i1": "Say what was wrong",
      "qty-i2": "Enter how many",
    });
  });

  it("limits the note", () => {
    expect(reportProblems(filled({ note: "x".repeat(TOO_LONG) }), open).note).toBe(
      "At most 1000 characters",
    );
  });

  it("values the ticked units", () => {
    expect(reportValue(filled(), open)).toBe(TWO_EGGS);
  });

  it("builds the body from the ticked lines only", () => {
    expect(reportBody("r1", filled({ photoIds: ["f1"] }), open)).toEqual({
      id: "r1",
      lines: [{ itemId: "i1", qtyMilli: TWO, kind: "damaged" }],
      note: "Two were broken",
      photoFileIds: ["f1"],
      remedy: "wallet",
    });
  });
});
