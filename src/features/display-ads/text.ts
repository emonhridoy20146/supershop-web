import type { DisplayPlaylistScheduleDto, DisplaySurface } from "@supershop/shared";
import { formatDate } from "@/lib/format";

/*
 * CFD-09, ADS-01: how playlists, schedules and screens read, with no schema behind them, so
 * lists and reports load these without the forms' checks (05 §11).
 */

export const SCREENS = "/marketing/screens";

export const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const SECONDS_PER_MINUTE = 60;
/** ISO weekdays: 1 is Monday. */
export const ALL_DAYS = DAY_NAMES.map((_, index) => index + 1);
const WEEKDAY_COUNT = 5;
const WEEKDAYS = ALL_DAYS.slice(0, WEEKDAY_COUNT);
const WEEKEND = ALL_DAYS.slice(WEEKDAY_COUNT);

export function daysText(days: readonly number[]): string {
  const sorted = [...days].sort((a, b) => a - b);
  const same = (set: readonly number[]) =>
    set.length === sorted.length && set.every((day, index) => sorted[index] === day);
  if (same(ALL_DAYS)) return "Every day";
  if (same(WEEKDAYS)) return "Mon–Fri";
  if (same(WEEKEND)) return "Sat–Sun";
  return sorted.map((day) => DAY_NAMES[day - 1] ?? "").join(", ");
}

/** "Every branch · Mon–Fri · 09:00–12:00 · from 1 Dec 2026 · priority 5". */
export function scheduleText(schedule: DisplayPlaylistScheduleDto): string {
  const parts = [schedule.branch?.name ?? "Every branch", daysText(schedule.daysOfWeek)];
  parts.push(
    schedule.windows.length === 0
      ? "all day"
      : schedule.windows.map((window) => `${window.from}–${window.to}`).join(", "),
  );
  if (schedule.startsOn && schedule.endsOn)
    parts.push(`${formatDate(schedule.startsOn)} to ${formatDate(schedule.endsOn)}`);
  else if (schedule.startsOn) parts.push(`from ${formatDate(schedule.startsOn)}`);
  else if (schedule.endsOn) parts.push(`until ${formatDate(schedule.endsOn)}`);
  if (schedule.priority > 0) parts.push(`priority ${schedule.priority}`);
  return parts.join(" · ");
}

/** "45 s", "2 min", "1 min 30 s". */
export function durationText(seconds: number): string {
  if (seconds < SECONDS_PER_MINUTE) return `${seconds} s`;
  const minutes = Math.floor(seconds / SECONDS_PER_MINUTE);
  const rest = seconds % SECONDS_PER_MINUTE;
  return rest === 0 ? `${minutes} min` : `${minutes} min ${rest} s`;
}

/** "Customer displays and in-store screens", in the shared order. */
export function surfacesText(
  surfaces: readonly DisplaySurface[],
  labels: Readonly<Record<DisplaySurface, string>>,
): string {
  const names = surfaces.map((surface) => labels[surface]);
  if (names.length <= 1) return names[0] ?? "Nowhere";
  const last = names.at(-1) ?? "";
  return `${names.slice(0, -1).join(", ")} and ${last.toLowerCase()}`;
}
