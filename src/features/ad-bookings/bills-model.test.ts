import { describe, expect, it } from "vitest";
import {
  adUnitsText,
  billBlock,
  billBody,
  billedUnitsText,
  billThroughDefault,
  canCancelBill,
  clickThroughText,
  guaranteeView,
  hasDelivery,
  performanceQuery,
  playedText,
  vatLineLabel,
} from "./bills-model";

const TODAY = "2026-12-09";
const STANDARD_VAT_BP = 1500;
const PROMISED = 10_000;
const HALF_BP = 5000;
const OVER_BP = 12_500;
const MINUTE_MS = 60_000;
const HOUR_AND_FIVE_MS = 3_900_000;
const TWO_HOURS_MS = 7_200_000;
const SECONDS_MS = 45_000;
const TAP_THROUGH_BP = 250;
const VIEWS = 2400;
const UNITS_FROM = 1200;
const UNITS_TO = 3400;
const HALF_PERCENT = 50;
const FULL_PERCENT = 100;

describe("ad bill readers", () => {
  it("counts units in words, one or many", () => {
    expect(adUnitsText(1, "play")).toBe("1 play");
    expect(adUnitsText(VIEWS, "view")).toBe("2,400 views");
    expect(adUnitsText(0, "play")).toBe("0 plays");
  });

  it("says what a bill charges for since the last one", () => {
    expect(billedUnitsText({ unitsFrom: UNITS_FROM, unitsTo: UNITS_TO, unit: "play" })).toBe(
      "2,200 plays (delivered 1,200 to 3,400)",
    );
  });

  it("names the VAT rate, or why there is none", () => {
    expect(vatLineLabel(STANDARD_VAT_BP)).toBe("VAT at 15%");
    expect(vatLineLabel(0)).toBe("No VAT: not VAT-registered");
  });

  it("shows delivery against the promise, capped at a full bar", () => {
    expect(
      guaranteeView({ guaranteeBp: HALF_BP, guaranteedUnits: PROMISED, unit: "view" }),
    ).toEqual({ percent: HALF_PERCENT, text: "50% of 10,000 views promised" });
    expect(
      guaranteeView({ guaranteeBp: OVER_BP, guaranteedUnits: PROMISED, unit: "play" })?.percent,
    ).toBe(FULL_PERCENT);
    expect(guaranteeView({ guaranteeBp: null, guaranteedUnits: null, unit: "play" })).toBeNull();
  });

  it("reads taps and time on screen", () => {
    expect(clickThroughText(null)).toBe("—");
    expect(clickThroughText(TAP_THROUGH_BP)).toBe("2.5%");
    expect(playedText(SECONDS_MS)).toBe("45 s");
    expect(playedText(MINUTE_MS)).toBe("1 min");
    expect(playedText(HOUR_AND_FIVE_MS)).toBe("1 h 5 min");
    expect(playedText(TWO_HOURS_MS)).toBe("2 h");
  });
});

describe("billing a booking", () => {
  it("bills up to today, or the last day once it has ended", () => {
    expect(billThroughDefault({ endsOn: "2026-12-31" }, TODAY)).toBe(TODAY);
    expect(billThroughDefault({ endsOn: "2026-12-01" }, TODAY)).toBe("2026-12-01");
  });

  it("refuses drafts and bookings that have not started", () => {
    expect(billBlock({ status: "draft", startsOn: "2026-12-01" }, TODAY)).toBe(
      "Book the ad before billing it",
    );
    expect(billBlock({ status: "confirmed", startsOn: "2026-12-10" }, TODAY)).toContain(
      "not started",
    );
    expect(billBlock({ status: "confirmed", startsOn: TODAY }, TODAY)).toBeNull();
    expect(billBlock({ status: "cancelled", startsOn: "2026-12-01" }, TODAY)).toBeNull();
  });

  it("shows delivery for booked and cancelled bookings, not drafts", () => {
    expect(hasDelivery({ status: "draft" })).toBe(false);
    expect(hasDelivery({ status: "confirmed" })).toBe(true);
    expect(hasDelivery({ status: "cancelled" })).toBe(true);
  });

  it("sends a blank note as none", () => {
    expect(billBody("b1", TODAY, "  ")).toEqual({ id: "b1", throughDate: TODAY, note: null });
    expect(billBody("b1", TODAY, " Dec ")).toEqual({ id: "b1", throughDate: TODAY, note: "Dec" });
  });

  it("cancels only the latest bill still issued", () => {
    expect(canCancelBill({ id: "b2", status: "posted" }, { id: "b2" })).toBe(true);
    expect(canCancelBill({ id: "b1", status: "posted" }, { id: "b2" })).toBe(false);
    expect(canCancelBill({ id: "b2", status: "cancelled" }, { id: "b2" })).toBe(false);
    expect(canCancelBill({ id: "b2", status: "posted" }, null)).toBe(false);
  });

  it("leaves out empty dates so the whole run is shown", () => {
    expect(performanceQuery({ from: "", to: "" })).toEqual({ from: undefined, to: undefined });
    expect(performanceQuery({ from: "2026-12-01", to: TODAY })).toEqual({
      from: "2026-12-01",
      to: TODAY,
    });
  });
});
