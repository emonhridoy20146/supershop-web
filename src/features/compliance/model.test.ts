import { describe, expect, it } from "vitest";
import { calendarWindow, expiryText, licenceScope, periodLabel } from "./model";

const format = (date: string) => `D${date}`;

describe("compliance words", () => {
  it("says when a licence expires", () => {
    expect(expiryText(null, null, format)).toBe("No expiry date");
    expect(expiryText("2027-01-03", 31, format)).toBe("Expires D2027-01-03 (in 31 days)");
    expect(expiryText("2026-12-04", 1, format)).toBe("Expires D2026-12-04 (in 1 day)");
    expect(expiryText("2026-12-03", 0, format)).toBe("Expires today, D2026-12-03");
    expect(expiryText("2026-11-05", -28, format)).toBe("Expired D2026-11-05 (28 days ago)");
  });

  it("names the scope", () => {
    expect(licenceScope({ branch: { id: "b", code: "B1", name: "Main" }, legalEntity: null })).toBe(
      "B1 · Main",
    );
    expect(licenceScope({ branch: null, legalEntity: { id: "l", name: "SuperShop Ltd" } })).toBe(
      "SuperShop Ltd (company)",
    );
  });

  it("names filing periods", () => {
    expect(periodLabel("2027-03")).toBe("March 2027");
    expect(periodLabel("2026-Q2")).toBe("Q2 2026–27 (Oct–Dec)");
    expect(periodLabel("2026-Q3")).toBe("Q3 2026–27 (Jan–Mar)");
    expect(periodLabel("odd")).toBe("odd");
  });

  it("opens the calendar on last month to three months ahead", () => {
    expect(calendarWindow("2026-12-03")).toEqual({ from: "2026-11-01", to: "2027-03-31" });
    expect(calendarWindow("2027-01-15")).toEqual({ from: "2026-12-01", to: "2027-04-30" });
  });
});
