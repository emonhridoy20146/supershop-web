import { uuidv7, type DisplayPlaylistDto, type DisplayScheduleDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  livePlaylist,
  MAX_WAITING_PLAYS,
  MIN_PLAY_MS,
  playOf,
  readPlays,
  readSchedule,
  shownPlaylist,
  withoutPlays,
  withPlays,
  writePlays,
  writeSchedule,
  type DisplayPlay,
  type KeyValueStore,
} from "./display-ads";

const BRANCH = uuidv7();
const OTHER_BRANCH = uuidv7();
const SECONDS = 8;
const STARTED_MS = Date.parse("2026-12-08T04:00:00Z");
const HALF_SECOND_MS = 500;
const FULL_MS = 8000;
const DAYS_IN_WEEK = 7;
/** ISO weekdays 1 (Mon) to 7 (Sun). */
const EVERY_DAY = Array.from({ length: DAYS_IN_WEEK }, (_, index) => index + 1);

function memoryStore(): KeyValueStore {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
  };
}

function playlist(name: string, branchId: string | null, priority: number): DisplayPlaylistDto {
  return {
    id: uuidv7(),
    name,
    isActive: true,
    surfaces: ["customer_display"],
    items: [
      {
        id: uuidv7(),
        file: { id: uuidv7(), url: `https://files.example/${name}.png` },
        durationSeconds: SECONDS,
        title: name,
      },
    ],
    schedules: [
      {
        branch: branchId ? { id: branchId, code: "MN", name: "Main" } : null,
        daysOfWeek: EVERY_DAY,
        windows: [],
        startsOn: null,
        endsOn: null,
        priority,
      },
    ],
    loopSeconds: SECONDS,
    createdBy: null,
    createdAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-01T00:00:00Z",
  };
}

function schedule(playlists: DisplayPlaylistDto[]): DisplayScheduleDto {
  return {
    branchId: BRANCH,
    generatedAt: new Date(STARTED_MS).toISOString(),
    playlists,
    activePlaylistId: null,
  };
}

function play(id: string): DisplayPlay {
  return {
    id,
    playlistId: "p",
    itemId: "i",
    startedAt: new Date(STARTED_MS).toISOString(),
    playedMs: FULL_MS,
    completed: true,
  };
}

describe("screen ads at the counter (CFD-09, D-196)", () => {
  it("plays the live playlist: the branch's own beats every branch at equal priority", () => {
    const everywhere = playlist("Everywhere", null, 0);
    const here = playlist("Here", BRANCH, 0);
    const live = livePlaylist(schedule([everywhere, here]), BRANCH, STARTED_MS);
    expect(live?.id).toBe(here.id);
    expect(live?.items[0]).toMatchObject({ seconds: SECONDS, title: "Here" });
  });

  it("plays nothing for another branch's schedule or without a schedule", () => {
    expect(livePlaylist(null, BRANCH, STARTED_MS)).toBeNull();
    const elsewhere = playlist("Elsewhere", OTHER_BRANCH, 0);
    expect(livePlaylist(schedule([elsewhere]), BRANCH, STARTED_MS)).toBeNull();
    expect(livePlaylist(schedule([elsewhere]), OTHER_BRANCH, STARTED_MS)).toBeNull();
    expect(shownPlaylist({ ...elsewhere, items: [] })).toBeNull();
  });

  it("counts a picture cut short only after a second on screen", () => {
    const base = { id: "a", playlistId: "p", itemId: "i", startedAtMs: STARTED_MS };
    expect(
      playOf({ ...base, endedAtMs: STARTED_MS + HALF_SECOND_MS, completed: false }),
    ).toBeNull();
    expect(
      playOf({ ...base, endedAtMs: STARTED_MS + MIN_PLAY_MS, completed: false })?.playedMs,
    ).toBe(MIN_PLAY_MS);
    expect(playOf({ ...base, endedAtMs: STARTED_MS + FULL_MS, completed: true })).toEqual({
      id: "a",
      playlistId: "p",
      itemId: "i",
      startedAt: "2026-12-08T04:00:00.000Z",
      playedMs: FULL_MS,
      completed: true,
    });
  });

  it("keeps each waiting play once, drops the oldest past the limit, and removes the sent", () => {
    const first = withPlays([], [play("a"), play("b")]);
    expect(withPlays(first, [play("a")]).map((entry) => entry.id)).toEqual(["a", "b"]);
    expect(withoutPlays(first, [play("a")]).map((entry) => entry.id)).toEqual(["b"]);
    const many = Array.from({ length: MAX_WAITING_PLAYS }, (_, index) => play(`p${index}`));
    const kept = withPlays(many, [play("new")]);
    expect(kept).toHaveLength(MAX_WAITING_PLAYS);
    expect(kept.at(-1)?.id).toBe("new");
    expect(kept[0]?.id).toBe("p1");
  });

  it("keeps plays and the schedule in the browser per branch", () => {
    const store = memoryStore();
    writePlays(store, BRANCH, [play("a")]);
    expect(readPlays(store, BRANCH).map((entry) => entry.id)).toEqual(["a"]);
    expect(readPlays(store, OTHER_BRANCH)).toEqual([]);
    writeSchedule(store, schedule([]));
    expect(readSchedule(store, BRANCH)?.branchId).toBe(BRANCH);
    store.setItem(`supershop-display-plays:${BRANCH}`, "not json");
    expect(readPlays(store, BRANCH)).toEqual([]);
  });
});
