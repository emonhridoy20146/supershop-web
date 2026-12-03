import {
  addBusinessDays,
  rosterWeekProblems,
  shiftMinutes,
  type RosterEntryDto,
} from "@supershop/shared";

/** The Saturday that starts the week of a day: the Bangladeshi week runs Saturday–Friday. */
export function weekStartOf(day: string): string {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay(); // 0 Sunday … 6 Saturday
  return addBusinessDays(day, -((weekday + 1) % 7));
}

export function weekDays(weekStart: string): string[] {
  return Array.from({ length: 7 }, (_, index) => addBusinessDays(weekStart, index));
}

/** What a cell of the planner holds: a shift, a day off, or nothing planned. */
export type RosterCell =
  | { readonly kind: "shift"; readonly start: string; readonly end: string }
  | { readonly kind: "day_off" }
  | { readonly kind: "none" };

export const cellKey = (employeeId: string, workDate: string) => `${employeeId}|${workDate}`;

/** The saved roster as cells. */
export function savedCells(entries: readonly RosterEntryDto[]): Map<string, RosterCell> {
  const cells = new Map<string, RosterCell>();
  for (const entry of entries) {
    cells.set(
      cellKey(entry.employee.id, entry.workDate),
      entry.isDayOff || !entry.shiftStart || !entry.shiftEnd
        ? { kind: "day_off" }
        : { kind: "shift", start: entry.shiftStart.slice(0, 5), end: entry.shiftEnd.slice(0, 5) },
    );
  }
  return cells;
}

const same = (a: RosterCell, b: RosterCell) => JSON.stringify(a) === JSON.stringify(b);

/** The cell shown: the unsaved change when there is one, else what is saved. */
export function cellOf(
  saved: ReadonlyMap<string, RosterCell>,
  draft: ReadonlyMap<string, RosterCell>,
  employeeId: string,
  workDate: string,
): RosterCell {
  const key = cellKey(employeeId, workDate);
  return draft.get(key) ?? saved.get(key) ?? { kind: "none" };
}

export type RosterChange =
  | {
      kind: "shift";
      employeeId: string;
      workDate: string;
      shiftStart: string;
      shiftEnd: string;
    }
  | { kind: "day_off" | "clear"; employeeId: string; workDate: string };

/** Unsaved changes as the body of PUT /rosters (cells set back to what is saved are left out). */
export function rosterChanges(
  saved: ReadonlyMap<string, RosterCell>,
  draft: ReadonlyMap<string, RosterCell>,
): RosterChange[] {
  return [...draft.entries()].flatMap(([key, cell]): RosterChange[] => {
    const before = saved.get(key) ?? { kind: "none" };
    if (same(before, cell)) return [];
    const [employeeId = "", workDate = ""] = key.split("|");
    if (cell.kind === "shift")
      return [{ kind: "shift", employeeId, workDate, shiftStart: cell.start, shiftEnd: cell.end }];
    return [{ kind: cell.kind === "day_off" ? "day_off" : "clear", employeeId, workDate }];
  });
}

/** A cell's working minutes. */
export function cellMinutes(cell: RosterCell): number {
  return cell.kind === "shift" ? shiftMinutes(cell.start, cell.end) : 0;
}

export const PROBLEM_LABELS = {
  day_over_10h: "a day over 10 hours",
  week_over_60h: "over 60 hours in the week",
  no_day_off: "no day off",
} as const;

/** HRM-13 for one person's week as planned, and their planned hours. */
export function weekCheck(
  cells: (workDate: string) => RosterCell,
  weekStart: string,
): { minutes: number; problems: (keyof typeof PROBLEM_LABELS)[] } {
  const days = weekDays(weekStart).map((workDate) => {
    const cell = cells(workDate);
    return { workDate, isDayOff: cell.kind !== "shift", minutes: cellMinutes(cell) };
  });
  return {
    minutes: days.reduce((sum, day) => sum + day.minutes, 0),
    problems: rosterWeekProblems(weekStart, days),
  };
}

/** "8h" or "7h 30m". */
export function hoursText(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}
