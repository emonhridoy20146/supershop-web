import {
  activeDisplayPlaylist,
  type DisplayPlaylistDto,
  type DisplayScheduleDto,
} from "@supershop/shared";

/**
 * CFD-09 (D-196): the counter keeps the branch's ad playlists and picks the live one itself, so the
 * customer display keeps playing offline. Each picture shown becomes a play; plays wait in the
 * browser and go to the server in batches, each with its own id, so a batch sent twice counts once.
 */

const MS_PER_SECOND = 1000;
/** A picture on screen for less than this was not seen (a bill started at once). */
export const MIN_PLAY_MS = 1000;
/** The longest one play may run (the server's limit). */
const MAX_PLAYED_MS = 3_600_000;
/** Most plays in one upload (the server's limit). */
export const PLAYS_PER_UPLOAD = 200;
/** Plays kept while the server cannot be reached; the oldest go first beyond this. */
export const MAX_WAITING_PLAYS = 5000;

/** One picture of the playlist the display shows. */
export interface ShownItem {
  readonly id: string;
  readonly url: string;
  readonly seconds: number;
  readonly title: string | null;
}

/** The playlist the display shows between bills. */
export interface ShownPlaylist {
  readonly id: string;
  readonly items: readonly ShownItem[];
}

/** What `POST /pos/display-plays` takes for one play. */
export interface DisplayPlay {
  readonly id: string;
  readonly playlistId: string;
  readonly itemId: string;
  readonly startedAt: string;
  readonly playedMs: number;
  readonly completed: boolean;
}

export function shownPlaylist(playlist: DisplayPlaylistDto | null): ShownPlaylist | null {
  if (!playlist || playlist.items.length === 0) return null;
  return {
    id: playlist.id,
    items: playlist.items.map((item) => ({
      id: item.id,
      url: item.file.url,
      seconds: item.durationSeconds,
      title: item.title,
    })),
  };
}

/** The playlist live at the branch now, from the downloaded schedule (null: the idle pictures). */
export function livePlaylist(
  schedule: DisplayScheduleDto | null,
  branchId: string,
  atMs: number,
): ShownPlaylist | null {
  if (!schedule || schedule.branchId !== branchId) return null;
  return shownPlaylist(activeDisplayPlaylist(schedule.playlists, branchId, atMs));
}

/** How long a picture stays up, in milliseconds. */
export function itemMs(item: ShownItem): number {
  return item.seconds * MS_PER_SECOND;
}

/** A play from when a picture went up and came down; null when it was up too briefly to count. */
export function playOf(input: {
  readonly id: string;
  readonly playlistId: string;
  readonly itemId: string;
  readonly startedAtMs: number;
  readonly endedAtMs: number;
  readonly completed: boolean;
}): DisplayPlay | null {
  const playedMs = Math.min(MAX_PLAYED_MS, Math.max(0, input.endedAtMs - input.startedAtMs));
  if (!input.completed && playedMs < MIN_PLAY_MS) return null;
  return {
    id: input.id,
    playlistId: input.playlistId,
    itemId: input.itemId,
    startedAt: new Date(input.startedAtMs).toISOString(),
    playedMs,
    completed: input.completed,
  };
}

/** Adds plays to those waiting, once each, keeping at most `MAX_WAITING_PLAYS` (newest). */
export function withPlays(
  waiting: readonly DisplayPlay[],
  added: readonly DisplayPlay[],
): DisplayPlay[] {
  const known = new Set(waiting.map((play) => play.id));
  const merged = [...waiting, ...added.filter((play) => !known.has(play.id))];
  return merged.slice(Math.max(0, merged.length - MAX_WAITING_PLAYS));
}

/** Takes the plays just sent off the waiting list. */
export function withoutPlays(
  waiting: readonly DisplayPlay[],
  sent: readonly DisplayPlay[],
): DisplayPlay[] {
  const gone = new Set(sent.map((play) => play.id));
  return waiting.filter((play) => !gone.has(play.id));
}

/** Where a browser keeps things between visits (window.localStorage, or a stand-in in tests). */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function playsKey(branchId: string): string {
  return `supershop-display-plays:${branchId}`;
}

function scheduleKey(branchId: string): string {
  return `supershop-display-schedule:${branchId}`;
}

function parsed<T>(text: string | null, isShape: (value: unknown) => value is T): T | null {
  if (!text) return null;
  try {
    const value: unknown = JSON.parse(text);
    return isShape(value) ? value : null;
  } catch {
    return null;
  }
}

function isPlayList(value: unknown): value is DisplayPlay[] {
  return Array.isArray(value);
}

function isSchedule(value: unknown): value is DisplayScheduleDto {
  return typeof value === "object" && value !== null && "playlists" in value;
}

export function readPlays(store: KeyValueStore, branchId: string): DisplayPlay[] {
  return parsed(store.getItem(playsKey(branchId)), isPlayList) ?? [];
}

export function writePlays(store: KeyValueStore, branchId: string, plays: readonly DisplayPlay[]) {
  store.setItem(playsKey(branchId), JSON.stringify(plays));
}

export function readSchedule(store: KeyValueStore, branchId: string): DisplayScheduleDto | null {
  return parsed(store.getItem(scheduleKey(branchId)), isSchedule);
}

export function writeSchedule(store: KeyValueStore, schedule: DisplayScheduleDto) {
  store.setItem(scheduleKey(schedule.branchId), JSON.stringify(schedule));
}

/** The browser's store, or none (private mode, or no window). */
export function browserStore(): KeyValueStore | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}
