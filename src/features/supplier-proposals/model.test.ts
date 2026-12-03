import { describe, expect, it } from "vitest";
import {
  addDays,
  bookableStarts,
  closedDaysText,
  costChange,
  isClosedOn,
  runIsFree,
  runText,
} from "./model";

const slot = (startTime: string, endTime: string, free: number) => ({
  startTime,
  endTime,
  capacity: 2,
  booked: 2 - free,
  free,
});
const slots = [
  slot("09:00", "10:00", 2),
  slot("10:00", "11:00", 0),
  slot("11:00", "12:00", 1),
  slot("12:00", "13:00", 1),
];

describe("dock slots", () => {
  it("needs every slot of a run free", () => {
    expect(runIsFree(slots, "09:00", 1)).toBe(true);
    expect(runIsFree(slots, "09:00", 2)).toBe(false);
    expect(runIsFree(slots, "11:00", 2)).toBe(true);
    expect(runIsFree(slots, "12:00", 2)).toBe(false);
    expect(runIsFree(slots, "08:00", 1)).toBe(false);
  });

  it("offers only starts that fit", () => {
    expect(bookableStarts(slots, 1)).toEqual(["09:00", "11:00", "12:00"]);
    expect(bookableStarts(slots, 2)).toEqual(["11:00"]);
    expect(runText(slots, "11:00", 2)).toBe("11:00–13:00");
  });

  it("names the closed days", () => {
    expect(closedDaysText([])).toBeNull();
    expect(closedDaysText([5])).toBe("Closed on Friday");
    expect(closedDaysText([6, 5])).toBe("Closed on Friday and Saturday");
    expect(closedDaysText([0, 5, 6])).toBe("Closed on Sunday, Friday and Saturday");
    // 4 Dec 2026 is a Friday.
    expect(isClosedOn("2026-12-04", [5])).toBe(true);
    expect(isClosedOn("2026-12-05", [5])).toBe(false);
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
});

describe("cost change", () => {
  it("is the new cost less the old, or nothing without an old one", () => {
    expect(costChange(5500, 5000)).toBe(500);
    expect(costChange(4800, 5000)).toBe(-200);
    expect(costChange(5000, null)).toBeNull();
  });
});
