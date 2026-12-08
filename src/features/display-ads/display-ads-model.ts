import {
  createDisplayPlaylistBodySchema,
  uuidv7,
  type DisplayPlaylistDto,
  type DisplayPlaylistScheduleDto,
  type DisplaySurface,
} from "@supershop/shared";
import { formatDate } from "@/lib/format";

/** CFD-09 (D-196): the playlist editor's form, its API body, and how schedules read. */

export const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
export const DEFAULT_SECONDS = 10;
const SECONDS_PER_MINUTE = 60;
/** ISO weekdays: 1 is Monday. */
const ALL_DAYS = DAY_NAMES.map((_, index) => index + 1);
const WEEKDAY_COUNT = 5;
const WEEKDAYS = ALL_DAYS.slice(0, WEEKDAY_COUNT);
const WEEKEND = ALL_DAYS.slice(WEEKDAY_COUNT);

export interface ItemForm {
  readonly id: string;
  readonly fileId: string;
  /** The picture's address, to show it while editing. */
  readonly url: string;
  readonly title: string;
  readonly seconds: string;
}

export interface ScheduleForm {
  readonly key: string;
  /** Empty: every branch. */
  readonly branchId: string;
  readonly days: readonly number[];
  readonly windows: readonly { readonly from: string; readonly to: string }[];
  readonly startsOn: string;
  readonly endsOn: string;
  readonly priority: string;
}

export interface PlaylistForm {
  readonly name: string;
  readonly isActive: boolean;
  /** Where it plays (D-223): the counters' customer displays, the in-store screens, or both. */
  readonly surfaces: readonly DisplaySurface[];
  readonly items: readonly ItemForm[];
  readonly schedules: readonly ScheduleForm[];
}

export function emptyPlaylist(): PlaylistForm {
  return {
    name: "",
    isActive: true,
    surfaces: ["customer_display"],
    items: [],
    schedules: [newSchedule()],
  };
}

export function newSchedule(): ScheduleForm {
  return {
    key: uuidv7(),
    branchId: "",
    days: ALL_DAYS,
    windows: [],
    startsOn: "",
    endsOn: "",
    priority: "0",
  };
}

export function newItem(file: { id: string; url: string }): ItemForm {
  return {
    id: uuidv7(),
    fileId: file.id,
    url: file.url,
    title: "",
    seconds: String(DEFAULT_SECONDS),
  };
}

export function formOf(playlist: DisplayPlaylistDto): PlaylistForm {
  return {
    name: playlist.name,
    isActive: playlist.isActive,
    surfaces: [...playlist.surfaces],
    items: playlist.items.map((item) => ({
      id: item.id,
      fileId: item.file.id,
      url: item.file.url,
      title: item.title ?? "",
      seconds: String(item.durationSeconds),
    })),
    schedules: playlist.schedules.map((schedule) => ({
      key: uuidv7(),
      branchId: schedule.branch?.id ?? "",
      days: [...schedule.daysOfWeek],
      windows: [...schedule.windows],
      startsOn: schedule.startsOn ?? "",
      endsOn: schedule.endsOn ?? "",
      priority: String(schedule.priority),
    })),
  };
}

/** Moves an entry up (-1) or down (+1); out of range leaves the list as it was. */
export function move<T>(list: readonly T[], index: number, delta: -1 | 1): T[] {
  const target = index + delta;
  const copy = [...list];
  const from = copy[index];
  const to = copy[target];
  if (from === undefined || to === undefined) return copy;
  copy[index] = to;
  copy[target] = from;
  return copy;
}

function wholeNumber(text: string): number {
  const trimmed = text.trim();
  return trimmed === "" ? Number.NaN : Number(trimmed);
}

function fields(form: PlaylistForm) {
  return {
    name: form.name.trim(),
    isActive: form.isActive,
    surfaces: [...form.surfaces],
    items: form.items.map((item) => ({
      id: item.id,
      fileId: item.fileId,
      durationSeconds: wholeNumber(item.seconds),
      title: item.title.trim() === "" ? null : item.title.trim(),
    })),
    schedules: form.schedules.map((schedule) => ({
      branchId: schedule.branchId === "" ? null : schedule.branchId,
      daysOfWeek: [...schedule.days].sort((a, b) => a - b),
      windows: [...schedule.windows],
      startsOn: schedule.startsOn === "" ? null : schedule.startsOn,
      endsOn: schedule.endsOn === "" ? null : schedule.endsOn,
      priority: wholeNumber(schedule.priority),
    })),
  };
}

/** Problems keyed by field path ("items.0.durationSeconds", "schedules.1.daysOfWeek"…). */
export type Problems = Readonly<Record<string, string>>;

/** Words the shared schema uses that a person reads better another way. */
function problemText(path: string, message: string): string {
  if (path === "items") return "Add at least one picture";
  if (path === "surfaces") return "Choose where the playlist plays";
  if (path.endsWith("durationSeconds")) return "Show each picture for 3 to 300 seconds";
  if (path.endsWith("daysOfWeek")) return "Choose at least one day";
  if (path.endsWith("priority")) return "Use a priority from 0 to 100";
  return message;
}

/** The body for `POST /display-playlists` (with `id`) or its PATCH, or what is wrong. */
export function playlistBody(
  form: PlaylistForm,
  id: string,
):
  | { readonly ok: true; readonly body: ReturnType<typeof fields> & { readonly id: string } }
  | { readonly ok: false; readonly problems: Problems } {
  const body = { id, ...fields(form) };
  const parsed = createDisplayPlaylistBodySchema.safeParse(body);
  if (parsed.success) return { ok: true, body };
  // The first problem per field wins.
  const problems = parsed.error.issues.reduce<Record<string, string>>((found, issue) => {
    const path = issue.path.join(".");
    return path in found ? found : { ...found, [path]: problemText(path, issue.message) };
  }, {});
  return { ok: false, problems };
}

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
