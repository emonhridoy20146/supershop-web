import { expect, test } from "@playwright/test";
import { apiOf, openCounter, PIXEL_PNG, requirePassword, signIn } from "./helpers";

/**
 * CFD-09 (D-196): a screen-ad playlist made in the back office plays on the customer display
 * between bills; the counter uploads each showing, and the proof-of-play report counts it.
 */

const FIRST_LOAD_MS = 60_000;
const ROUND_TRIP_MS = 15_000;
const TEST_MS = 240_000;
const STAMP_RADIX = 36;
const SHORTEST_SECONDS = 3;
/** Long enough for one picture to be shown to the end. */
const ONE_SHOWING_MS = 5_000;
const TOP_PRIORITY = 100;
const PLAY_POLL_MS = 30_000;
const PLAYLIST_PAGE = 100;
/** Business dates are Asia/Dhaka (UTC+6). */
const DHAKA_OFFSET_MS = 21_600_000;
/** Length of "2026-12-08". */
const DATE_LENGTH = 10;
const PREFIX = "E2E screen ads";

interface PlaylistRow {
  id: string;
  name: string;
  isActive: boolean;
  updatedAt: string;
}

test.beforeAll(requirePassword);
// The POS is built for counters and tablets in landscape (05 §9), not phones.
test.skip(({ isMobile }) => isMobile, "POS flows run at counter size");

function today(): string {
  return new Date(Date.now() + DHAKA_OFFSET_MS).toISOString().slice(0, DATE_LENGTH);
}

test("a playlist is made in the back office, plays on the display, and is counted", async ({
  page,
  context,
}) => {
  test.setTimeout(TEST_MS);
  await signIn(page);
  let branchId: string | null = null;
  const api = apiOf(page, () => branchId);
  const me = await api.get<{ branches: { id: string }[] }>("/auth/me");
  branchId = me.branches[0]?.id ?? null;
  if (!branchId) throw new Error("The owner has no branch");

  // Earlier runs' playlists stop, so this run's is the one that plays.
  const earlier = await api.get<PlaylistRow[]>(
    `/display-playlists?isActive=true&pageSize=${PLAYLIST_PAGE}`,
  );
  await Promise.all(
    earlier
      .filter((entry) => entry.name.startsWith(PREFIX))
      .map((old) =>
        api.patch(`/display-playlists/${old.id}`, {
          isActive: false,
          ifUnmodifiedSince: old.updatedAt,
        }),
      ),
  );

  const stamp = Date.now().toString(STAMP_RADIX).toUpperCase();
  const name = `${PREFIX} ${stamp}`;
  await page.goto("/marketing/display-ads");
  await expect(page.getByRole("heading", { name: "Screen ads" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByRole("link", { name: "New playlist" }).first().click();
  await expect(page.getByRole("heading", { name: "New playlist" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByLabel("Name").fill(name);
  await page.getByRole("button", { name: "Create playlist" }).click();
  await expect(page.getByText("Add at least one picture")).toBeVisible();

  await page.locator('input[type="file"]').setInputFiles({
    name: "ad.png",
    mimeType: "image/png",
    buffer: PIXEL_PNG,
  });
  await page.getByLabel("Picture 1 title").fill("Soap brand");
  await page.getByLabel("Seconds").fill(String(SHORTEST_SECONDS));
  // Only this branch, today, at the top priority.
  await page.locator("#dp-branch-0").click();
  await page.getByRole("option").nth(1).click();
  await page.getByLabel("Priority").fill(String(TOP_PRIORITY));
  await page.getByLabel("Until day").fill(today());
  await page.getByRole("button", { name: "Create playlist" }).click();
  await page.waitForURL(
    (url) =>
      url.pathname.startsWith("/marketing/display-ads/") && !url.pathname.endsWith("/new"),
    { timeout: ROUND_TRIP_MS },
  );
  const playlistId = page.url().split("/").pop() ?? "";
  await expect(page.getByRole("heading", { name })).toBeVisible({ timeout: FIRST_LOAD_MS });

  try {
    // The counter picks it up; the display plays it between bills.
    await openCounter(page);
    const display = await context.newPage();
    await display.goto(
      `/pos/display?channel=${encodeURIComponent(`supershop-pos-display:${branchId}:E2EW`)}`,
    );
    await expect(display.locator(`[data-playlist="${playlistId}"]`)).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });
    await display.waitForTimeout(ONE_SHOWING_MS);
    await display.close();
    // Opening the counter again uploads the plays waiting in the browser.
    await openCounter(page);
    await expect
      .poll(
        async () =>
          (
            await api.get<{ totals: { completedPlays: number } }>(
              `/display-plays?playlistId=${playlistId}&groupBy=item&from=${today()}&to=${today()}`,
            )
          ).totals.completedPlays,
        { timeout: PLAY_POLL_MS },
      )
      .toBeGreaterThan(0);

    // From the playlist's page: its plays from the day it was made, today's included.
    await page.goto(`/marketing/display-ads/${playlistId}`);
    await page.getByRole("button", { name: "Proof of play" }).click({ timeout: FIRST_LOAD_MS });
    await expect(page.getByRole("heading", { name: "Proof of play" })).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });
    await expect(page.getByRole("cell", { name: "Soap brand" })).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
  } finally {
    // It covers the whole branch: stop it so other runs start clean.
    const current = await api.get<PlaylistRow>(`/display-playlists/${playlistId}`);
    if (current.isActive)
      await api.patch(`/display-playlists/${playlistId}`, {
        isActive: false,
        ifUnmodifiedSince: current.updatedAt,
      });
  }

  // Paused, it shows as paused and can be resumed from its page.
  await page.goto(`/marketing/display-ads/${playlistId}`);
  await expect(page.getByText("Paused").first()).toBeVisible({ timeout: FIRST_LOAD_MS });
  await page.getByRole("button", { name: "Resume" }).click();
  await expect(page.getByText("Playlist resumed")).toBeVisible({ timeout: ROUND_TRIP_MS });
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.getByText("Playlist paused")).toBeVisible({ timeout: ROUND_TRIP_MS });
});
