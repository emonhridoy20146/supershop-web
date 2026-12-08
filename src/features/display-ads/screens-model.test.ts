import {
  DISPLAY_SURFACE_LABELS,
  DISPLAY_SURFACES,
  uuidv7,
  type SignageScreenDto,
} from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { emptyPlaylist, playlistBody, newItem } from "./display-ads-model";
import {
  createScreenBody,
  emptyScreen,
  formOfScreen,
  patchScreenBody,
  placeText,
  playerPaths,
  recentRange,
  screenPlaysHref,
  screenProblems,
  screenState,
  seenText,
  surfacesText,
  toggleSurface,
} from "./screens-model";

const BRANCH = { id: uuidv7(), code: "DHK", name: "Dhanmondi" };
const TEXT_LIMIT = 120;
const LONG_TEXT = "x".repeat(TEXT_LIMIT + 1);
const MINUTES_AGO = 5;
const MS_PER_MINUTE = 60_000;
const NOW = new Date("2026-12-08T10:00:00.000Z");

function screen(overrides: Partial<SignageScreenDto> = {}): SignageScreenDto {
  return {
    id: uuidv7(),
    branch: BRANCH,
    name: "Entrance",
    location: "By the door",
    orientation: "landscape",
    isActive: true,
    lastSeenAt: "2026-12-08T09:55:00.000Z",
    lastPlayAt: null,
    silent: false,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  } as SignageScreenDto;
}

describe("in-store screens (ADS-01, D-223)", () => {
  it("reads a screen's state: off, silent, not connected, playing", () => {
    expect(screenState(screen({ isActive: false, silent: true }))).toBe("off");
    expect(screenState(screen({ silent: true }))).toBe("silent");
    expect(screenState(screen({ lastSeenAt: null }))).toBe("never_seen");
    expect(screenState(screen())).toBe("live");
  });

  it("says when it was last seen, and where it hangs", () => {
    const fiveMinutesAgo = new Date(NOW.getTime() - MINUTES_AGO * MS_PER_MINUTE).toISOString();
    expect(seenText(fiveMinutesAgo, NOW)).toBe("5 min ago");
    expect(seenText(null, NOW)).toBe("Never");
    expect(placeText(screen())).toBe("By the door · Landscape (wide)");
    expect(placeText(screen({ location: null, orientation: "portrait" }))).toBe("Portrait (tall)");
  });

  it("needs a branch and a name within limits", () => {
    expect(screenProblems(emptyScreen(""))).toEqual({
      branchId: "Choose the branch the screen is in",
      name: "Give the screen a name",
    });
    const long = { ...emptyScreen(BRANCH.id), name: LONG_TEXT, location: LONG_TEXT };
    expect(Object.keys(screenProblems(long)).toSorted()).toEqual(["location", "name"]);
    expect(screenProblems({ ...emptyScreen(BRANCH.id), name: "Entrance" })).toEqual({});
  });

  it("creates with trimmed text and an empty location as none", () => {
    const id = uuidv7();
    const body = createScreenBody(
      { ...emptyScreen(BRANCH.id), name: "  Entrance ", location: "  " },
      id,
    );
    expect(body).toEqual({
      id,
      branchId: BRANCH.id,
      name: "Entrance",
      location: null,
      orientation: "landscape",
      isActive: true,
    });
  });

  it("sends only what changed, and nothing when nothing did", () => {
    const current = screen();
    expect(patchScreenBody(formOfScreen(current), current)).toBeNull();
    const patch = patchScreenBody(
      { ...formOfScreen(current), location: "", orientation: "portrait" },
      current,
    );
    expect(patch).toEqual({
      location: null,
      orientation: "portrait",
      ifUnmodifiedSince: current.updatedAt,
    });
  });

  it("gives the player's addresses and the report link for the last seven days", () => {
    const id = uuidv7();
    expect(playerPaths(id)).toEqual({
      schedule: `GET /api/v1/signage-screens/${id}/schedule`,
      plays: `POST /api/v1/signage-screens/${id}/plays`,
    });
    const range = recentRange("2026-12-08");
    expect(range).toEqual({ from: "2026-12-02", to: "2026-12-08" });
    expect(screenPlaysHref("/marketing/display-plays", id, range)).toBe(
      `/marketing/display-plays?surface=in_store_screen&screenId=${id}&from=2026-12-02&to=2026-12-08`,
    );
  });
});

describe("playlist surfaces (ADS-01, D-223)", () => {
  it("reads where a playlist plays", () => {
    expect(surfacesText(["customer_display"], DISPLAY_SURFACE_LABELS)).toBe("Customer displays");
    expect(surfacesText(["customer_display", "in_store_screen"], DISPLAY_SURFACE_LABELS)).toBe(
      "Customer displays and in-store screens",
    );
    expect(surfacesText([], DISPLAY_SURFACE_LABELS)).toBe("Nowhere");
  });

  it("ticks surfaces in the shared order", () => {
    expect(toggleSurface(["in_store_screen"], "customer_display", true, DISPLAY_SURFACES)).toEqual([
      "customer_display",
      "in_store_screen",
    ]);
    expect(
      toggleSurface(["customer_display", "in_store_screen"], "customer_display", false, [
        ...DISPLAY_SURFACES,
      ]),
    ).toEqual(["in_store_screen"]);
  });

  it("defaults a new playlist to the customer displays and refuses none", () => {
    const form = {
      ...emptyPlaylist(),
      name: "Eid",
      items: [newItem({ id: uuidv7(), url: "https://files.example/a.png" })],
    };
    expect(form.surfaces).toEqual(["customer_display"]);
    const ok = playlistBody({ ...form, surfaces: ["in_store_screen"] }, uuidv7());
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.body.surfaces).toEqual(["in_store_screen"]);
    const none = playlistBody({ ...form, surfaces: [] }, uuidv7());
    expect(none.ok).toBe(false);
    if (!none.ok) expect(none.problems.surfaces).toBe("Choose where the playlist plays");
  });
});
