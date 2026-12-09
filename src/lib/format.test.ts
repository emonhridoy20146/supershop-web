import { describe, expect, it } from "vitest";
import {
  formatDate,
  formatDateTime,
  formatEta,
  formatPercent,
  formatRelative,
  pastedLinesText,
} from "./format";

describe("display formats (05 §8)", () => {
  it("shows dates and times in Asia/Dhaka", () => {
    // 18:30 UTC on 11 Dec is 00:30 on 12 Dec in Dhaka.
    expect(formatDate("2026-12-11T18:30:00.000Z")).toBe("12 Dec 2026");
    expect(formatDateTime("2026-12-12T09:45:00.000Z")).toBe("12 Dec 2026, 3:45 PM");
    expect(formatDate("2026-12-12")).toBe("12 Dec 2026");
  });

  it("uses relative time only within the last 24 hours", () => {
    const now = new Date("2026-12-12T10:00:00.000Z");
    expect(formatRelative("2026-12-12T09:59:30.000Z", now)).toBe("just now");
    expect(formatRelative("2026-12-12T09:55:00.000Z", now)).toBe("5 min ago");
    expect(formatRelative("2026-12-12T07:00:00.000Z", now)).toBe("3 hours ago");
    expect(formatRelative("2026-12-11T09:00:00.000Z", now)).toBe("11 Dec 2026, 3:00 PM");
  });
});

describe("formatPercent", () => {
  it("shows basis points as a percentage without trailing zeros", () => {
    expect(formatPercent(1500)).toBe("15%");
    expect(formatPercent(750)).toBe("7.5%");
    expect(formatPercent(1525)).toBe("15.25%");
    expect(formatPercent(5)).toBe("0.05%");
    expect(formatPercent(0)).toBe("0%");
    expect(formatPercent(10_000)).toBe("100%");
  });

  it("can leave out the sign for input boxes", () => {
    expect(formatPercent(750, { symbol: false })).toBe("7.5");
  });
});

describe("formatEta", () => {
  it("reads Dhaka midnight as the end of the day before", () => {
    // 00:00 on 4 Dec in Dhaka is 18:00 UTC on 3 Dec.
    expect(formatEta("2026-12-03T18:00:00.000Z")).toBe(`end of ${formatDate("2026-12-03")}`);
  });

  it("gives any other time as a date and time", () => {
    expect(formatEta("2026-12-03T10:30:00.000Z")).toBe(formatDateTime("2026-12-03T10:30:00.000Z"));
  });
});

describe("pastedLinesText", () => {
  const PARCEL = { one: "parcel", other: "parcels" };
  it("counts what was added, with the right word", () => {
    expect(pastedLinesText(1, [], PARCEL)).toBe("1 parcel added");
    expect(pastedLinesText(2, [], PARCEL)).toBe("2 parcels added");
  });
  it("names the rows it skipped", () => {
    expect(pastedLinesText(2, [1], PARCEL)).toBe("2 parcels added; row 1 skipped");
    expect(pastedLinesText(3, [1, 4], { one: "line", other: "lines" })).toBe(
      "3 lines added; rows 1, 4 skipped",
    );
  });
});
