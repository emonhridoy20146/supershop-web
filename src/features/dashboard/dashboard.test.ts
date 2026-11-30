import { describe, expect, it } from "vitest";
import { activeHours, hourLabel, niceScale, shortTaka } from "./hourly-chart";
import { changeBp, changeText, lastWeekLabel, shortChange } from "./sales-dashboard";

describe("dashboard comparisons", () => {
  it("works out the change in basis points", () => {
    expect(changeBp(11_250, 10_000)).toBe(1250);
    expect(changeBp(9_700, 10_000)).toBe(-300);
    expect(changeBp(5, 0)).toBeNull();
  });
  it("says it in words", () => {
    expect(changeText(11_250, 10_000, "the day before")).toBe("12.5% up on the day before");
    expect(changeText(9_700, 10_000, "last Monday")).toBe("3% down on last Monday");
    expect(changeText(100, 100, "last Monday")).toBe("same as last Monday");
    expect(changeText(100, 0, "the day before")).toBe("nothing the day before");
    expect(changeText(0, 0, "the day before")).toBe("nothing the day before either");
    expect(shortChange(11_250, 10_000)).toBe("+12.5%");
    expect(shortChange(9_700, 10_000)).toBe("−3%");
    expect(shortChange(1, 0)).toBe("—");
  });
  it("names the same weekday a week before", () => {
    expect(lastWeekLabel("2026-11-30")).toBe("last Monday");
  });
});

describe("hourly chart", () => {
  const points = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    todayPaisa: hour >= 9 && hour <= 20 ? 1000 : 0,
    yesterdayPaisa: hour === 8 ? 500 : 0,
  }));
  it("draws from the first to the last hour that sold on either day", () => {
    const hours = activeHours(points);
    expect(hours[0]?.hour).toBe(8);
    expect(hours.at(-1)?.hour).toBe(20);
    expect(
      activeHours(points.map((point) => ({ ...point, todayPaisa: 0, yesterdayPaisa: 0 }))),
    ).toEqual([]);
  });
  it("labels hours and the axis", () => {
    expect([0, 9, 12, 18].map(hourLabel)).toEqual(["12 am", "9 am", "12 pm", "6 pm"]);
    expect(niceScale(3_700_000)).toEqual({
      top: 4_000_000,
      ticks: [0, 1_000_000, 2_000_000, 3_000_000, 4_000_000],
    });
    expect(niceScale(0).top).toBe(100);
    expect(shortTaka(4_000_000)).toBe("৳40k");
    expect(shortTaka(150_000)).toBe("৳1.5k");
    expect(shortTaka(25_000_000)).toBe("৳2.5L");
    expect(shortTaka(50_00)).toBe("৳50");
  });
});
