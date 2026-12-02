import { describe, expect, it } from "vitest";
import { planRows, plansBody } from "./count-plans";

describe("cycle-count plans (WMS-10)", () => {
  it("shows every class, with the usual frequency where there is no plan", () => {
    expect(planRows([{ abcClass: "B", frequencyDays: 45, isActive: true }])).toEqual([
      { abcClass: "A", days: "30", isActive: false },
      { abcClass: "B", days: "45", isActive: true },
      { abcClass: "C", days: "90", isActive: false },
    ]);
  });

  it("sends whole days from 1 to 366 and names the class that is wrong", () => {
    const rows = planRows([]);
    expect(plansBody(rows)).toEqual({
      plans: [
        { abcClass: "A", frequencyDays: 30, isActive: false },
        { abcClass: "B", frequencyDays: 60, isActive: false },
        { abcClass: "C", frequencyDays: 90, isActive: false },
      ],
    });
    expect(plansBody([{ abcClass: "A", days: "0", isActive: true }])).toEqual({
      error: "Class A: every 1 to 366 days",
    });
    expect(plansBody([{ abcClass: "C", days: "7.5", isActive: true }])).toEqual({
      error: "Class C: every 1 to 366 days",
    });
  });
});
