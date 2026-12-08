import {
  addBusinessDays,
  createSignageScreenBodySchema,
  SIGNAGE_ORIENTATIONS,
  updateSignageScreenBodySchema,
  type DisplaySurface,
  type SignageOrientation,
  type SignageScreenDto,
} from "@supershop/shared";
import { formatRelative } from "@/lib/format";

/** ADS-01 (D-223): in-store screens, their form and how their state reads. */

/** The API's silent-screen notifications link here. */
export const SCREENS = "/marketing/screens";
export const screenHref = (id: string): string => `${SCREENS}/${id}`;

/** The plays report key of the counters' plays when grouped by screen. */
export const COUNTER_PLAYS_KEY: DisplaySurface = "customer_display";

export const ORIENTATION_LABELS: Readonly<Record<SignageOrientation, string>> = {
  landscape: "Landscape (wide)",
  portrait: "Portrait (tall)",
};
export const ORIENTATION_OPTIONS = SIGNAGE_ORIENTATIONS.map((value) => ({
  value,
  label: ORIENTATION_LABELS[value],
}));

export type ScreenState = "off" | "never_seen" | "silent" | "live";

export const SCREEN_STATE_LABELS: Readonly<Record<ScreenState, string>> = {
  off: "Switched off",
  never_seen: "Not connected yet",
  silent: "Silent",
  live: "Playing",
};

export const SCREEN_STATE_TONES: Readonly<
  Record<ScreenState, "neutral" | "warning" | "success" | "destructive">
> = {
  off: "neutral",
  never_seen: "warning",
  silent: "destructive",
  live: "success",
};

/**
 * The screen's state: switched off, silent past the branch's limit (the API decides), never
 * fetched its schedule yet, or playing.
 */
export function screenState(
  screen: Pick<SignageScreenDto, "isActive" | "silent" | "lastSeenAt">,
): ScreenState {
  if (!screen.isActive) return "off";
  if (screen.silent) return "silent";
  if (screen.lastSeenAt === null) return "never_seen";
  return "live";
}

/** "5 min ago", a date-time, or "Never". */
export function seenText(at: string | null, now: Date = new Date()): string {
  return at === null ? "Never" : formatRelative(at, now);
}

/** "Rice aisle end cap · Landscape (wide)", or just the orientation. */
export function placeText(screen: Pick<SignageScreenDto, "location" | "orientation">): string {
  return [screen.location, ORIENTATION_LABELS[screen.orientation]].filter(Boolean).join(" · ");
}

/** The addresses the screen's player calls with its API key (scope `signage.play`). */
export function playerPaths(id: string): { readonly schedule: string; readonly plays: string } {
  return {
    schedule: `GET /api/v1/signage-screens/${id}/schedule`,
    plays: `POST /api/v1/signage-screens/${id}/plays`,
  };
}

/** Days the screen page sums plays over, today included. */
export const RECENT_DAYS = 7;

/** The last `RECENT_DAYS` business days, ending today. */
export function recentRange(today: string): { readonly from: string; readonly to: string } {
  return { from: addBusinessDays(today, 1 - RECENT_DAYS), to: today };
}

/** The proof-of-play report for one screen over a range. */
export function screenPlaysHref(
  reportPath: string,
  id: string,
  range: { readonly from: string; readonly to: string },
): string {
  return `${reportPath}?surface=in_store_screen&screenId=${id}&from=${range.from}&to=${range.to}`;
}

// The screen form ------------------------------------------------------------------------------

export interface ScreenForm {
  readonly branchId: string;
  readonly name: string;
  readonly location: string;
  readonly orientation: SignageOrientation;
  readonly isActive: boolean;
}

export type ScreenProblems = Partial<Record<keyof ScreenForm, string>>;

export function emptyScreen(branchId: string): ScreenForm {
  return { branchId, name: "", location: "", orientation: "landscape", isActive: true };
}

export function formOfScreen(screen: SignageScreenDto): ScreenForm {
  return {
    branchId: screen.branch.id,
    name: screen.name,
    location: screen.location ?? "",
    orientation: screen.orientation,
    isActive: screen.isActive,
  };
}

const MAX_NAME = 120;
const MAX_LOCATION = 120;

/** What is wrong with the form, field by field; empty when it can be sent. */
export function screenProblems(form: ScreenForm): ScreenProblems {
  const problems: Record<string, string> = {};
  if (form.branchId === "") problems.branchId = "Choose the branch the screen is in";
  const name = form.name.trim();
  if (name === "") problems.name = "Give the screen a name";
  else if (name.length > MAX_NAME) problems.name = `Keep the name within ${MAX_NAME} characters`;
  if (form.location.trim().length > MAX_LOCATION)
    problems.location = `Keep the location within ${MAX_LOCATION} characters`;
  return problems;
}

const locationOf = (form: ScreenForm): string | null =>
  form.location.trim() === "" ? null : form.location.trim();

/** The body for `POST /signage-screens`. */
export function createScreenBody(form: ScreenForm, id: string) {
  return createSignageScreenBodySchema.parse({
    id,
    branchId: form.branchId,
    name: form.name.trim(),
    location: locationOf(form),
    orientation: form.orientation,
    isActive: form.isActive,
  });
}

/** The body for `PATCH /signage-screens/:id`: only what changed; null when nothing did. */
export function patchScreenBody(form: ScreenForm, screen: SignageScreenDto) {
  const changes = {
    ...(form.name.trim() === screen.name ? {} : { name: form.name.trim() }),
    ...(locationOf(form) === screen.location ? {} : { location: locationOf(form) }),
    ...(form.orientation === screen.orientation ? {} : { orientation: form.orientation }),
    ...(form.isActive === screen.isActive ? {} : { isActive: form.isActive }),
  };
  if (Object.keys(changes).length === 0) return null;
  return updateSignageScreenBodySchema.parse({ ...changes, ifUnmodifiedSince: screen.updatedAt });
}

// Playlist surfaces ----------------------------------------------------------------------------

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

/** Ticks or unticks a surface, keeping the shared order. */
export function toggleSurface(
  surfaces: readonly DisplaySurface[],
  surface: DisplaySurface,
  on: boolean,
  order: readonly DisplaySurface[],
): DisplaySurface[] {
  return order.filter((entry) => (entry === surface ? on : surfaces.includes(entry)));
}
