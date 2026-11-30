import { describe, expect, it } from "vitest";
import { daysLabel, daysPeriod } from "@/features/reports/report-view";
import { parseStatutoryInput, statutoryText } from "./statutory";

describe("statutory values", () => {
  it("writes each kind as people read it", () => {
    expect(statutoryText("rate_bp", 1500)).toBe("15%");
    expect(statutoryText("rate_bp", 750)).toBe("7.5%");
    expect(statutoryText("paisa", 300_000_000)).toBe("৳30,00,000.00");
    expect(statutoryText("days", 1)).toBe("1 day");
    expect(statutoryText("months", 4)).toBe("4 months");
    expect(statutoryText("day_of_month", 15)).toBe("Day 15 of the month");
    expect(statutoryText("count", 2)).toBe("2");
  });
  it("reads what was typed", () => {
    expect(parseStatutoryInput("rate_bp", "7.5")).toBe(750);
    expect(parseStatutoryInput("rate_bp", "15%")).toBe(1500);
    expect(parseStatutoryInput("rate_bp", "abc")).toBeNull();
    expect(parseStatutoryInput("days", "30")).toBe(30);
    expect(parseStatutoryInput("days", "3.5")).toBeNull();
    expect(parseStatutoryInput("day_of_month", "29")).toBeNull();
    expect(parseStatutoryInput("count", "")).toBeNull();
  });
});

describe("days filters of the stock reports", () => {
  it("names the days by report", () => {
    expect(daysLabel("stock_cover")).toBe("Sales rate over the last");
    expect(daysLabel("stock_expiry")).toBe("Expiring within");
    expect(daysLabel("dead_stock")).toBe("Not sold for");
    expect(daysPeriod("stock_cover", 30, "30 Nov 2026")).toBe(
      "Sales rate over the 30 days to 30 Nov 2026",
    );
  });
});
