import type { ForecastEventDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  accuracyText,
  biasText,
  dayReasons,
  emptyEvent,
  eventBody,
  eventChanges,
  eventForm,
  eventProblems,
  eventScope,
  hasHistory,
  historyBars,
  liftText,
  parseUplift,
  runsShort,
  upliftText,
} from "./forecast-model";

const TODAY = "2026-12-07";
const PLUS_FORTY = 4_000;
const MINUS_HALF = -5_000;
const PLUS_TWO_HUNDRED = 20_000;
const LIFT = 23_500;
const WAPE = 2_300;
const BIAS_LOW = -500;
const WEEK = 7;
const SHORT_COVER = 3;
const LONG_COVER = 10;
const FRIDAY_INDEX = 12_000;
const PROMO = 3_000;
const ACTUAL = 4_000;
const FORECAST = 2_000;
const FULL = 100;
const HALF = 50;
const BRANCH = { id: "019a0000-0000-7000-8000-000000000001", name: "Sadar" };
const ID = "019a0000-0000-7000-8000-0000000000e1";

const eid: ForecastEventDto = {
  id: ID,
  name: "Eid ul-Fitr",
  kind: "festival",
  startsOn: "2027-03-08",
  endsOn: "2027-03-12",
  upliftBp: PLUS_FORTY,
  branches: [BRANCH],
  categories: null,
  note: null,
  isActive: true,
  createdAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-01T00:00:00Z",
};

describe("percentages and lift", () => {
  it("reads and writes signed changes", () => {
    expect(parseUplift("40")).toBe(PLUS_FORTY);
    expect(parseUplift("+40%")).toBe(PLUS_FORTY);
    expect(parseUplift("- 50 %")).toBe(MINUS_HALF);
    expect(parseUplift("−50")).toBe(MINUS_HALF);
    expect(parseUplift("200")).toBe(PLUS_TWO_HUNDRED);
    expect(parseUplift("lots")).toBeNull();
    expect(upliftText(PLUS_FORTY)).toBe("+40%");
    expect(upliftText(MINUS_HALF)).toBe("−50%");
    expect(upliftText(0)).toBe("No change");
  });

  it("describes lift, accuracy and bias", () => {
    expect(liftText(LIFT)).toBe("2.35×");
    expect(accuracyText(WAPE)).toBe("Off by 23%");
    expect(accuracyText(null)).toBeNull();
    expect(biasText(BIAS_LOW)).toBe("Too low by 5%");
    expect(biasText(0)).toBe("Even");
  });

  it("warns when stock runs out inside the days looked at", () => {
    expect(runsShort({ coverDays: SHORT_COVER }, WEEK)).toBe(true);
    expect(runsShort({ coverDays: LONG_COVER }, WEEK)).toBe(false);
    expect(runsShort({ coverDays: null }, WEEK)).toBe(false);
  });
});

describe("the detail", () => {
  it("scales history to the largest figure", () => {
    const bars = historyBars([
      { date: "2026-12-05", actualMilli: ACTUAL, forecastMilli: FORECAST },
      { date: "2026-12-06", actualMilli: 0, forecastMilli: null },
    ]);
    expect(bars.map((bar) => [bar.actualPercent, bar.forecastPercent])).toEqual([
      [FULL, HALF],
      [0, null],
    ]);
    expect(hasHistory(bars)).toBe(true);
    expect(hasHistory([{ date: "2026-12-06", actualMilli: 0, forecastMilli: null }])).toBe(false);
  });

  it("says why a day differs", () => {
    expect(
      dayReasons({
        date: "2026-12-11",
        qtyMilli: ACTUAL,
        weekdayIndexBp: FRIDAY_INDEX,
        eventUpliftBp: PLUS_FORTY,
        promotionUpliftBp: PROMO,
        eventNames: ["Eid ul-Fitr"],
        onPromotion: true,
      }),
    ).toEqual(["Weekday +20%", "Eid ul-Fitr +40%", "On promotion +30%"]);
  });
});

describe("the event form", () => {
  it("checks the name, the dates and the change", () => {
    const form = { ...emptyEvent(TODAY), endsOn: "2026-12-01", uplift: "900" };
    expect(eventProblems(form)).toEqual({
      name: "Give the event a name",
      endsOn: "The event ends before it starts",
      uplift: "From −90 % to +500 %",
    });
    expect(eventProblems({ ...form, uplift: "x" }).uplift).toBe(
      "Write the change as a percentage, e.g. 40 or -20",
    );
  });

  it("builds the body, with no list meaning everywhere", () => {
    const form = { ...emptyEvent(TODAY), name: " Winter sale ", uplift: "-20", note: " " };
    expect(eventBody(ID, form)).toMatchObject({
      name: "Winter sale",
      upliftBp: -2_000,
      branchIds: null,
      categoryIds: null,
      note: null,
    });
  });

  it("sends only what changed", () => {
    const form = eventForm(eid);
    expect(form.uplift).toBe("40");
    expect(eventChanges(eid, form)).toEqual({});
    expect(eventChanges(eid, { ...form, branchIds: [], uplift: "-50" })).toEqual({
      upliftBp: MINUS_HALF,
      branchIds: null,
    });
    expect(eventScope(eid)).toBe("Sadar · every product");
  });
});
