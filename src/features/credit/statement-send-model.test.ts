import { describe, expect, it } from "vitest";
import { defaultSendForm, firstOfLastMonth, sendProblems } from "./statement-send-model";

const TODAY = "2026-12-08";

describe("statement period", () => {
  it("defaults to the 1st of last month through today", () => {
    expect(firstOfLastMonth(TODAY)).toBe("2026-11-01");
    expect(firstOfLastMonth("2027-01-15")).toBe("2026-12-01");
    expect(defaultSendForm(TODAY)).toEqual({ from: "2026-11-01", to: TODAY });
  });
  it("checks the period", () => {
    expect(sendProblems(defaultSendForm(TODAY), TODAY)).toEqual({});
    expect(sendProblems({ from: "", to: TODAY }, TODAY)).toEqual({ from: "Enter the first day" });
    expect(sendProblems({ from: "2026-11-01", to: "2026-12-09" }, TODAY)).toEqual({
      to: "Not after today",
    });
    expect(sendProblems({ from: "2026-12-08", to: "2026-12-01" }, TODAY)).toEqual({
      from: "Not after the last day",
    });
    expect(sendProblems({ from: "2025-11-01", to: TODAY }, TODAY)).toEqual({
      from: "At most 366 days",
    });
  });
});
