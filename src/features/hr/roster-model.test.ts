import type { RosterEntryDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  cellKey,
  cellOf,
  hoursText,
  rosterChanges,
  savedCells,
  weekCheck,
  weekDays,
  weekStartOf,
  type RosterCell,
} from "./roster-model";

const entry = (over: Partial<RosterEntryDto>): RosterEntryDto => ({
  id: "r",
  employee: { id: "e1", code: "E1", name: "Rina" },
  workDate: "2026-12-05",
  isDayOff: false,
  shiftStart: "09:00:00",
  shiftEnd: "17:00:00",
  endsNextDay: false,
  minutes: 480,
  ...over,
});

describe("weeks (Saturday–Friday)", () => {
  it("starts on the Saturday", () => {
    expect(weekStartOf("2026-12-05")).toBe("2026-12-05"); // a Saturday
    expect(weekStartOf("2026-12-03")).toBe("2026-11-28"); // Thursday
    expect(weekStartOf("2026-12-04")).toBe("2026-11-28"); // Friday
    expect(weekDays("2026-12-05")).toEqual([
      "2026-12-05",
      "2026-12-06",
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
    ]);
  });
});

describe("draft and changes", () => {
  const saved = savedCells([
    entry({}),
    entry({ id: "o", workDate: "2026-12-06", isDayOff: true, shiftStart: null, shiftEnd: null }),
  ]);

  it("reads the saved roster and lets the draft win", () => {
    const draft = new Map<string, RosterCell>([[cellKey("e1", "2026-12-06"), { kind: "none" }]]);
    expect(cellOf(saved, draft, "e1", "2026-12-05")).toEqual({
      kind: "shift",
      start: "09:00",
      end: "17:00",
    });
    expect(cellOf(saved, draft, "e1", "2026-12-06")).toEqual({ kind: "none" });
    expect(cellOf(saved, draft, "e1", "2026-12-07")).toEqual({ kind: "none" });
  });

  it("sends only real changes, clearing what is taken off the plan", () => {
    const draft = new Map<string, RosterCell>([
      [cellKey("e1", "2026-12-05"), { kind: "shift", start: "09:00", end: "17:00" }],
      [cellKey("e1", "2026-12-06"), { kind: "none" }],
      [cellKey("e1", "2026-12-07"), { kind: "shift", start: "14:00", end: "22:00" }],
      [cellKey("e1", "2026-12-08"), { kind: "day_off" }],
    ]);
    expect(rosterChanges(saved, draft)).toEqual([
      { kind: "clear", employeeId: "e1", workDate: "2026-12-06" },
      {
        kind: "shift",
        employeeId: "e1",
        workDate: "2026-12-07",
        shiftStart: "14:00",
        shiftEnd: "22:00",
      },
      { kind: "day_off", employeeId: "e1", workDate: "2026-12-08" },
    ]);
  });
});

describe("weekCheck (HRM-13)", () => {
  const shift = (start: string, end: string): RosterCell => ({ kind: "shift", start, end });

  it("adds the hours and finds no problem in a normal week", () => {
    const check = weekCheck(
      (day) => (day === "2026-12-11" ? { kind: "day_off" } : shift("09:00", "17:00")),
      "2026-12-05",
    );
    expect(check).toEqual({ minutes: 6 * 480, problems: [] });
    expect(hoursText(check.minutes)).toBe("48h");
  });

  it("flags a long day, a long week and no day off; a night shift crosses midnight", () => {
    const check = weekCheck(() => shift("20:00", "07:00"), "2026-12-05");
    expect(check.minutes).toBe(7 * 660);
    expect(check.problems).toEqual(["day_over_10h", "week_over_60h", "no_day_off"]);
    expect(hoursText(450)).toBe("7h 30m");
  });
});
