import type { OrderScheduleDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  cadenceText,
  createScheduleBody,
  earliestRun,
  emptyScheduleForm,
  linesFromCart,
  ordinal,
  scheduleActions,
  scheduleProblems,
  scheduleToForm,
  updateScheduleBody,
  weekdayOf,
} from "./model";

const TODAY = "2026-12-07";
const TOMORROW = "2026-12-08";
/** 13 Dec 2026 is a Sunday. */
const SUNDAY = "2026-12-13";
const SUNDAY_INDEX = 0;
const ID = "01a250ba-0a75-710c-a09f-3bfe9d263d3e";
const BRANCH = "01a24f66-e023-70b6-9ed9-2ac59229baeb";
const VARIANT = "01a250aa-f7d4-741d-9acd-abaa8b8b3ab0";
const SLOT = "01a24f66-e023-70b6-9ed9-2ac59229baec";
const TWO_KG = 2_000;
const FIRST = 1;
const SECOND = 2;
const THIRD = 3;
const FOURTH = 4;
const ELEVENTH = 11;
const TWELFTH = 12;
const TWENTY_FIRST = 21;
const TWENTY_SECOND = 22;

const RICE = linesFromCart([
  {
    variantId: VARIANT,
    name: "Miniket rice",
    qtyMilli: TWO_KG,
    unitLabel: "per kg",
    saleType: "weight",
  },
]);
const ADDRESS = {
  line: "House 7, Road 2",
  area: "Station Road",
  upazila: "",
  district: "",
  division: "",
  postcode: "",
  landmark: "",
};

describe("a scheduled order's form", () => {
  it("starts weekly from tomorrow, with the cart's products", () => {
    const form = emptyScheduleForm(TODAY, RICE);
    expect(form.firstDate).toBe(TOMORROW);
    expect(form.frequency).toBe("weekly");
    expect(form.lines).toEqual([
      expect.objectContaining({ variantId: VARIANT, qtyMilli: TWO_KG, saleType: "weight" }),
    ]);
  });
  it("wants a name, a date from tomorrow, products and an address to deliver to", () => {
    const form = { ...emptyScheduleForm(TODAY, []), firstDate: TODAY, endsOn: "2026-12-01" };
    expect(scheduleProblems(form, TODAY)).toMatchObject({
      name: "Give it a name, e.g. Weekly groceries",
      firstDate: "The first order can be tomorrow at the earliest",
      endsOn: "The end is before the first order",
      lines: "Add at least one product",
      line: expect.any(String),
    });
    const pickup = {
      ...emptyScheduleForm(TODAY, RICE),
      name: "Rice",
      fulfilment: "pickup" as const,
    };
    expect(scheduleProblems(pickup, TODAY)).toEqual({});
  });
  it("sends the slot only for home delivery, and no address for pickup", () => {
    const form = {
      ...emptyScheduleForm(TODAY, RICE),
      name: " Rice ",
      address: ADDRESS,
      slotId: SLOT,
      note: "  ",
    };
    expect(createScheduleBody(ID, BRANCH, form)).toMatchObject({
      id: ID,
      branchId: BRANCH,
      firstDate: TOMORROW,
      name: "Rice",
      slotId: SLOT,
      note: null,
      endsOn: null,
      address: { line: "House 7, Road 2", area: "Station Road" },
      lines: [{ variantId: VARIANT, qtyMilli: TWO_KG }],
    });
    const pickup = updateScheduleBody({ ...form, fulfilment: "pickup" });
    expect(pickup).toMatchObject({ address: null, slotId: null, nextRunOn: TOMORROW });
  });
  it("reads a saved schedule back into the form", () => {
    const schedule = {
      name: "Rice",
      frequency: "monthly",
      nextRunOn: SUNDAY,
      endsOn: null,
      fulfilment: "delivery",
      address: { line: "House 7", area: "Station Road", location: null },
      slot: null,
      paymentMethod: "cod",
      substitutionPreference: "skip",
      note: null,
      lines: [
        { variantId: VARIANT, name: "Rice", sku: "R1", qtyMilli: TWO_KG, substitution: null },
      ],
    } as unknown as OrderScheduleDto;
    const form = scheduleToForm(schedule, TODAY);
    expect(form).toMatchObject({ firstDate: SUNDAY, endsOn: "", slotId: "", note: "" });
    expect(form.address.upazila).toBe("");
    expect(form.lines[0]).not.toHaveProperty("substitution");
  });
});

describe("how a schedule reads", () => {
  it("names the weekday or the day of the month", () => {
    expect(weekdayOf(SUNDAY)).toBe(SUNDAY_INDEX);
    expect(earliestRun(TODAY)).toBe(TOMORROW);
    expect(cadenceText("weekly", SUNDAY)).toBe("Every week on Sunday");
    expect(cadenceText("fortnightly", SUNDAY)).toBe("Every two weeks on Sunday");
    expect(cadenceText("monthly", SUNDAY)).toBe("Every month on the 13th");
    expect(cadenceText("once", SUNDAY)).toBe("Once");
    expect(cadenceText("weekly", null)).toBe("Every week");
  });
  it("writes ordinals", () => {
    expect(
      [FIRST, SECOND, THIRD, FOURTH, ELEVENTH, TWELFTH, TWENTY_FIRST, TWENTY_SECOND].map(ordinal),
    ).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "21st", "22nd"]);
  });
  it("offers what can be done in each state", () => {
    expect(scheduleActions({ status: "active", skipNext: false, nextRunOn: SUNDAY })).toEqual([
      "pause",
      "skip",
      "cancel",
    ]);
    expect(scheduleActions({ status: "active", skipNext: true, nextRunOn: SUNDAY })).toEqual([
      "pause",
      "unskip",
      "cancel",
    ]);
    expect(scheduleActions({ status: "paused", skipNext: false, nextRunOn: null })).toEqual([
      "resume",
      "cancel",
    ]);
    expect(scheduleActions({ status: "ended", skipNext: false, nextRunOn: null })).toEqual([]);
  });
});
