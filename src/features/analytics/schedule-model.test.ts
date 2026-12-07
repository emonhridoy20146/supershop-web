import type { AnalyticsSavedQuery } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  emptySchedule,
  firstRunPreview,
  MAX_RECIPIENTS,
  recipientsOf,
  scheduleBody,
  scheduleChanges,
  scheduleProblems,
  timingText,
} from "./schedule-model";
import { SCREEN_ROWS } from "./workspace-model";

const TODAY = "2026-12-07";
const SATURDAY = 6;
const FIFTH = 5;
const query: AnalyticsSavedQuery = {
  dataset: "sales",
  measures: ["netPaisa"],
  dimensions: ["branch"],
  filters: {},
  sort: null,
  limit: SCREEN_ROWS,
};

describe("recipientsOf", () => {
  it("splits on commas, semicolons, spaces and lines", () => {
    expect(recipientsOf(" a@shop.bd, b@shop.bd;c@shop.bd\nd@shop.bd ")).toEqual([
      "a@shop.bd",
      "b@shop.bd",
      "c@shop.bd",
      "d@shop.bd",
    ]);
    expect(recipientsOf("   ")).toEqual([]);
  });
});

describe("scheduleProblems", () => {
  const ready = { ...emptySchedule("Weekly sales"), recipients: "owner@shop.bd" };

  it("accepts a complete schedule", () => {
    expect(scheduleProblems(ready)).toEqual({});
  });

  it("needs a name and good, distinct addresses", () => {
    expect(scheduleProblems({ ...ready, name: " " })).toHaveProperty("name");
    expect(scheduleProblems({ ...ready, recipients: "" }).recipients).toBe(
      "Add at least one e-mail address",
    );
    expect(scheduleProblems({ ...ready, recipients: "owner@shop.bd, nope" }).recipients).toBe(
      "Not an e-mail address: nope",
    );
    expect(
      scheduleProblems({ ...ready, recipients: "owner@shop.bd OWNER@shop.bd" }).recipients,
    ).toBe("An address is listed twice");
    const many = Array.from({ length: MAX_RECIPIENTS + 1 }, (_, index) => `p${index}@shop.bd`);
    expect(scheduleProblems({ ...ready, recipients: many.join(",") })).toHaveProperty("recipients");
  });

  it("needs the day that goes with the frequency", () => {
    expect(scheduleProblems({ ...ready, weekday: "" })).toHaveProperty("weekday");
    expect(scheduleProblems({ ...ready, frequency: "monthly" })).toHaveProperty("monthDay");
    expect(scheduleProblems({ ...ready, frequency: "daily", weekday: "" })).toEqual({});
  });
});

describe("bodies", () => {
  it("sends only the day that applies", () => {
    const body = scheduleBody(
      "id-1",
      { ...emptySchedule(" Month "), frequency: "monthly", monthDay: "5", recipients: "a@b.bd" },
      query,
    );
    expect(body).toEqual({
      id: "id-1",
      name: "Month",
      query,
      period: "last_week",
      frequency: "monthly",
      weekday: null,
      monthDay: FIFTH,
      recipients: ["a@b.bd"],
      isActive: true,
    });
    expect(scheduleChanges({ ...emptySchedule("W"), recipients: "a@b.bd" })).toMatchObject({
      weekday: SATURDAY,
      monthDay: null,
    });
  });
});

describe("timing", () => {
  it("reads like a sentence", () => {
    expect(timingText({ frequency: "daily", weekday: null, monthDay: null })).toBe("Every day");
    expect(timingText({ frequency: "weekly", weekday: SATURDAY, monthDay: null })).toBe(
      "Every Saturday",
    );
    expect(timingText({ frequency: "monthly", weekday: null, monthDay: FIFTH })).toBe(
      "Every month on day 5",
    );
  });

  it("previews the first email and its days", () => {
    // 7 December 2026 is a Monday: the next Saturday is the 12th, covering the week to Friday.
    expect(firstRunPreview(emptySchedule("W"), TODAY)).toEqual({
      runOn: "2026-12-12",
      from: "2026-12-05",
      to: "2026-12-11",
    });
    expect(
      firstRunPreview({ ...emptySchedule("D"), frequency: "daily", period: "yesterday" }, TODAY),
    ).toEqual({ runOn: TODAY, from: "2026-12-06", to: "2026-12-06" });
    expect(firstRunPreview({ ...emptySchedule("M"), frequency: "monthly" }, TODAY)).toBeNull();
  });
});
