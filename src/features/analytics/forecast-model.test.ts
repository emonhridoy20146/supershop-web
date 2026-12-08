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
  calendarMonths,
  cycleText,
  datesProblem,
  eventRule,
  hijriText,
  liftProblem,
  liftValue,
  missingDates,
  nextText,
  promotionLiftText,
  rampText,
  whenText,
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
  recurrence: "once",
  hijriMonth: null,
  hijriDay: null,
  month: null,
  dayOfMonth: null,
  lengthDays: null,
  rampUpDays: 0,
  rampUpBp: 0,
  rampDownDays: 0,
  rampDownBp: 0,
  standardKey: null,
  next: null,
  confirmedDates: [],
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

const RAMADAN_MONTH = 9;
const RAMADAN_DAYS = 29;
const BUILD_DAYS = 7;
const BUILD_BP = 2_000;
const SETTLE_DAYS = 3;
const SETTLE_BP = -2_000;
const PAYDAY = 31;
const ONE_WEEK = 7;
const HIJRI_YEAR = 1448;
const APRIL = 4;
const BOISHAKH_DAY = 14;
const PUJA_DAYS = 5;
const QUARTER_BP = 2_500;

describe("recurring events (BIZ-11) and ramps (BIZ-12)", () => {
  const ramadan = {
    ...emptyEvent(TODAY),
    name: "Ramadan",
    recurrence: "hijri" as const,
    hijriMonth: String(RAMADAN_MONTH),
    hijriDay: "1",
    lengthDays: String(RAMADAN_DAYS),
    uplift: "25",
    rampUpDays: String(BUILD_DAYS),
    rampUp: "20",
  };

  it("sends only the fields the kind of date uses", () => {
    expect(eventProblems(ramadan)).toEqual({});
    expect(eventBody(ID, ramadan)).toMatchObject({
      recurrence: "hijri",
      startsOn: null,
      endsOn: null,
      hijriMonth: RAMADAN_MONTH,
      hijriDay: 1,
      month: null,
      dayOfMonth: null,
      lengthDays: RAMADAN_DAYS,
      rampUpDays: BUILD_DAYS,
      rampUpBp: BUILD_BP,
      rampDownDays: 0,
      rampDownBp: 0,
    });
  });

  it("asks for what the kind of date needs, in range", () => {
    expect(eventProblems({ ...ramadan, name: "x", hijriMonth: "" }).hijriMonth).toBe(
      "Choose the Hijri month",
    );
    expect(eventProblems({ ...ramadan, hijriDay: "31" }).hijriDay).toBe("A day from 1 to 30");
    expect(eventProblems({ ...ramadan, lengthDays: "1.5" }).lengthDays).toBe("From 1 to 60 days");
    const payday = { ...ramadan, recurrence: "monthly" as const, dayOfMonth: String(PAYDAY) };
    expect(eventProblems(payday)).toEqual({});
  });

  it("needs ramp days for a ramp change", () => {
    expect(eventProblems({ ...ramadan, rampUpDays: "0" }).rampUp).toBe(
      "Set the days of the build-up",
    );
    expect(eventProblems({ ...ramadan, rampDown: "x" }).rampDown).toBe(
      "Write the change as a percentage, e.g. 40 or -20",
    );
  });

  it("sends the whole rule when when-it-falls changes", () => {
    const form = eventForm(eid);
    const changed = eventChanges(eid, { ...form, recurrence: "dated", lengthDays: "5" });
    expect(changed).toMatchObject({
      recurrence: "dated",
      startsOn: null,
      endsOn: null,
      lengthDays: PUJA_DAYS,
      hijriMonth: null,
    });
    expect(
      eventChanges(eid, { ...form, rampDownDays: String(SETTLE_DAYS), rampDown: "-20" }),
    ).toEqual({
      rampDownDays: SETTLE_DAYS,
      rampDownBp: SETTLE_BP,
    });
  });

  it("says when an event falls and how it ramps", () => {
    expect(whenText(eventRule(ramadan))).toBe("From 1 Ramadan · 29 days · every Hijri year");
    expect(
      whenText({
        ...eid,
        recurrence: "monthly",
        startsOn: null,
        endsOn: null,
        dayOfMonth: 1,
        lengthDays: ONE_WEEK,
      }),
    ).toBe("From day 1 · 7 days · every month");
    expect(
      whenText({
        ...eid,
        recurrence: "yearly",
        startsOn: null,
        endsOn: null,
        month: APRIL,
        dayOfMonth: BOISHAKH_DAY,
        lengthDays: 1,
      }),
    ).toBe("From 14 April · 1 day · every year");
    expect(
      whenText({
        ...eid,
        recurrence: "dated",
        startsOn: null,
        endsOn: null,
        lengthDays: PUJA_DAYS,
      }),
    ).toBe("5 days · dates entered each year");
    expect(rampText("up", BUILD_DAYS, BUILD_BP)).toBe("7 days building to +20%");
    expect(rampText("down", SETTLE_DAYS, SETTLE_BP)).toBe("3 days settling from −20%");
    expect(rampText("down", 0, 0)).toBe("None");
  });

  it("names cycles and Hijri dates", () => {
    expect(cycleText("1448", "hijri")).toBe("1448 AH");
    expect(cycleText("2026-12", "monthly")).toBe("December 2026");
    expect(cycleText("2027", "dated")).toBe("2027");
    expect(hijriText({ year: HIJRI_YEAR, month: RAMADAN_MONTH, day: 1 })).toBe("1 Ramadan 1448 AH");
    expect(nextText(null)).toBe("None in the next year");
    expect(datesProblem("2027-03-10", "2027-03-09")).toBe("The event ends before it starts");
  });

  it("reads a promotion's lift, empty meaning learnt", () => {
    expect(liftProblem("")).toBeNull();
    expect(liftValue("")).toBeNull();
    expect(liftValue("25")).toBe(QUARTER_BP);
    expect(liftProblem("600")).toBe("At most 500 %");
    expect(liftProblem("x")).toBe("Write the lift as a percentage, e.g. 25");
    expect(promotionLiftText(null)).toBe("Learnt from past promotions");
    expect(promotionLiftText(QUARTER_BP)).toBe("+25% (set)");
  });

  it("lists the calendar by month", () => {
    const months = calendarMonths({
      from: "2026-12-01",
      to: "2027-03-31",
      events: [
        {
          id: "e1",
          name: "Payday",
          kind: "other",
          recurrence: "monthly",
          isActive: true,
          occurrences: [
            {
              cycle: "2027-01",
              startsOn: "2027-01-01",
              endsOn: "2027-01-07",
              source: "computed",
              impactFrom: "2027-01-01",
              impactTo: "2027-01-07",
              hijri: null,
            },
            {
              cycle: "2026-12",
              startsOn: "2026-12-01",
              endsOn: "2026-12-07",
              source: "computed",
              impactFrom: "2026-12-01",
              impactTo: "2026-12-07",
              hijri: null,
            },
          ],
          missingCycles: [],
        },
      ],
      promotions: [],
    });
    expect(months.map((month) => month.label)).toEqual(["December 2026", "January 2027"]);
    expect(
      missingDates({
        from: "",
        to: "",
        promotions: [],
        events: [
          {
            id: "p",
            name: "Durga Puja",
            kind: "festival",
            recurrence: "dated",
            isActive: true,
            occurrences: [],
            missingCycles: ["2027"],
          },
        ],
      }),
    ).toEqual([{ eventId: "p", name: "Durga Puja", cycle: "2027" }]);
  });
});
