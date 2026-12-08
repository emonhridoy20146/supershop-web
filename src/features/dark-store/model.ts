import type {
  DarkStoreBoardDto,
  DarkStoreBoardOrderDto,
  DarkStoreSla,
  DarkStoreStage,
  SetDarkStoreSlotsBody,
  SlottingSuggestionDto,
} from "@supershop/shared";

/**
 * ONL-27 (D-209): the dark-store board's clocks, the pick path's link, handover bays and the
 * slotting moves — what the screens show and send, kept out of the components.
 */

export const DARK_STORE = "/online-orders/dark-store";
export const DARK_STORE_SLOTS = `${DARK_STORE}/slots`;
export const PICK_PATH = `${DARK_STORE}/pick`;
/** The API's limit for one pick path. */
export const MAX_PICK_ORDERS = 12;

const MS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;
const MINUTES_PER_HOUR = 60;
const SECONDS_PER_HOUR = SECONDS_PER_MINUTE * MINUTES_PER_HOUR;
const PAD = 2;
/** Under a quarter of the stage left: hurry. */
const HURRY_SHARE = 4;
const BAY_MAX = 12;

/** Seconds left now, counted down from when the board was read; negative once late. */
export function secondsLeftNow(
  order: Pick<DarkStoreBoardOrderDto, "secondsLeft">,
  generatedAt: string,
  now: Date,
): number {
  const elapsed = Math.floor((now.getTime() - new Date(generatedAt).getTime()) / MS_PER_SECOND);
  return order.secondsLeft - Math.max(elapsed, 0);
}

function clock(seconds: number): string {
  const hours = Math.floor(seconds / SECONDS_PER_HOUR);
  const minutes = Math.floor((seconds % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE);
  const rest = seconds % SECONDS_PER_MINUTE;
  if (hours > 0) return `${hours} h ${minutes} min`;
  return `${minutes}:${String(rest).padStart(PAD, "0")}`;
}

/** "4:05 left", "1:30 late", "2 h 10 min left". */
export function timerText(seconds: number): string {
  return seconds >= 0 ? `${clock(seconds)} left` : `${clock(-seconds)} late`;
}

export const STAGE_MINUTES: Readonly<
  Record<DarkStoreStage, keyof Omit<DarkStoreSla, "scheduledLeadMinutes">>
> = {
  accept: "acceptMinutes",
  pick: "pickMinutes",
  handover: "handoverMinutes",
};

export type TimerTone = "destructive" | "warning" | "neutral";

/** Late in red; under a quarter of the stage's minutes left in amber. */
export function timerTone(seconds: number, stage: DarkStoreStage, sla: DarkStoreSla): TimerTone {
  if (seconds < 0) return "destructive";
  const stageSeconds = sla[STAGE_MINUTES[stage]] * SECONDS_PER_MINUTE;
  return seconds * HURRY_SHARE < stageSeconds ? "warning" : "neutral";
}

/** "12 of 14 on time", or "None yet" when nothing finished this stage today. */
export function todayText(count: DarkStoreBoardDto["today"][DarkStoreStage]): string {
  const total = count.onTime + count.late;
  return total === 0 ? "None yet" : `${count.onTime} of ${total} on time`;
}

/** Orders that can still be picked: waiting or being picked (not packed yet). */
export function pickable(order: Pick<DarkStoreBoardOrderDto, "stage">): boolean {
  return order.stage === "accept" || order.stage === "pick";
}

export function pickPathHref(orderIds: readonly string[]): string {
  return `${PICK_PATH}?${new URLSearchParams({ orders: orderIds.join(",") }).toString()}`;
}

/** The order ids from `?orders=a,b`, once each, at most the API's limit. */
export function pickOrderIds(value: string | undefined): string[] {
  const ids = (value ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part !== "");
  return [...new Set(ids)].slice(0, MAX_PICK_ORDERS);
}

/**
 * A bay label as the API stores it: upper case, letters, digits and dashes, starting with a
 * letter or digit, up to 12 characters: "B-03" matches, "-B" and "B 03" do not.
 * https://regex101.com/?regex=%5E%5BA-Z0-9%5D%5BA-Z0-9-%5D*%24&testString=B-03
 */
const BAY = /^[A-Z0-9][A-Z0-9-]*$/u;

export function bayValue(text: string): string {
  return text.trim().toUpperCase();
}

export function bayProblem(text: string): string | undefined {
  const bay = bayValue(text);
  if (bay === "") return undefined;
  if (bay.length > BAY_MAX) return `At most ${BAY_MAX} characters`;
  if (!BAY.test(bay)) return "Letters, digits and dashes, e.g. B-03";
  return undefined;
}

/** The suggestion's moves as one all-or-nothing slot change. */
export function slotMoves(
  branchId: string,
  suggestion: Pick<SlottingSuggestionDto, "lines">,
): SetDarkStoreSlotsBody | null {
  const slots = suggestion.lines
    .filter((line) => line.moves)
    .map((line) => ({ variantId: line.variant.id, binId: line.suggestedBin.id }));
  return slots.length > 0 ? { branchId, slots } : null;
}
