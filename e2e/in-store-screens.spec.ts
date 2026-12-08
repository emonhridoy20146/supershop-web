import { expect, test, type Page } from "@playwright/test";
import type { DisplayScheduleDto, IssuedApiKeyDto, SignageScreenDto } from "@supershop/shared";
import { apiOf, PIXEL_PNG, requirePassword, signIn, uuidv7 } from "./helpers";
import { FIRST_LOAD_MS, LONG_TEST_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * Task 7.E20 part 1 (ADS-01, D-223): a screen is registered on the shop floor; a playlist is made
 * for in-store screens only; the vendor's player, with a key that may only play screens, fetches
 * the screen's schedule and sends a showing. The screen then reads as playing, its last seven days
 * and the proof-of-play report by screen count the showing, and switched off it gets no schedule.
 */
test.skip(({ isMobile }) => isMobile, "Runs once; the player is simulated by API calls");
test.beforeEach(requirePassword);

const API_URL = process.env.E2E_API_URL ?? "http://localhost:4100";
const SCREENS = "/marketing/screens";
const BASE36 = 36;
const CODE_CHARS = 6;
const HTTP_FORBIDDEN = 403;
const HTTP_CONFLICT = 409;
const SHORTEST_SECONDS = 3;
const PLAYED_MS = 3_000;
const TOP_PRIORITY = 100;
const KEY_DAYS = 1;
/** Business dates are Asia/Dhaka (UTC+6). */
const DHAKA_OFFSET_MS = 21_600_000;
const DATE_LENGTH = 10;

const stamp = () => Date.now().toString(BASE36).toUpperCase().slice(-CODE_CHARS);
const today = () => new Date(Date.now() + DHAKA_OFFSET_MS).toISOString().slice(0, DATE_LENGTH);

async function headerAction(page: Page, name: string) {
  const button = page.getByRole("button", { name, exact: true });
  const more = page.getByRole("button", { name: "More actions" });
  await expect(button.or(more).first()).toBeVisible({ timeout: FIRST_LOAD_MS });
  if (await button.isVisible()) return button.click();
  await more.click();
  await page.getByRole("menuitem", { name }).click();
}

async function choose(page: Page, id: string, option: string) {
  await page.locator(`#${id}`).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

test("a screen's player fetches its schedule and its showing is counted", async ({
  page,
  request,
}) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  let branchId: string | null = null;
  const api = apiOf(page, () => branchId);
  const me = await api.get<{ branches: { id: string; name: string }[] }>("/auth/me");
  const branch = me.branches[0];
  if (!branch) throw new Error("The owner has no branch");
  branchId = branch.id;
  const code = stamp();
  const screenName = `E2E screen ${code}`;

  // Register the screen.
  await page.goto(SCREENS);
  await expect(page.getByRole("heading", { name: "In-store screens" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByRole("button", { name: "Register a screen" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Register the screen" }).click();
  await expect(dialog.getByText("Give the screen a name")).toBeVisible();
  await choose(page, "screen-branch", branch.name);
  await dialog.getByLabel("Name").fill(screenName);
  await dialog.getByLabel("Where it hangs").fill("Entrance");
  await choose(page, "screen-orientation", "Portrait (tall)");
  await dialog.getByRole("button", { name: "Register the screen" }).click();
  await page.waitForURL((url) => url.pathname.startsWith(`${SCREENS}/`), {
    timeout: ROUND_TRIP_MS,
  });
  const screenId = new URL(page.url()).pathname.slice(SCREENS.length + 1);
  await expect(page.getByRole("heading", { name: screenName })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(page.getByText("Not connected yet").first()).toBeVisible();
  await expect(page.getByText("Entrance · Portrait (tall)")).toBeVisible();
  await expect(page.getByText(`GET /api/v1/signage-screens/${screenId}/schedule`)).toBeVisible();

  // A second screen of the same name at the branch is refused.
  await page.goto(SCREENS);
  await page.getByRole("button", { name: "Register a screen" }).first().click();
  await choose(page, "screen-branch", branch.name);
  await dialog.getByLabel("Name").fill(screenName);
  await dialog.getByRole("button", { name: "Register the screen" }).click();
  await expect(dialog.getByText("This branch already has a screen with this name")).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  await dialog.getByRole("button", { name: "Cancel" }).click();

  // A playlist for the in-store screens only.
  const playlistName = `E2E in-store ${code}`;
  await page.goto("/marketing/display-ads/new");
  await expect(page.getByRole("heading", { name: "New playlist" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByLabel("Name").fill(playlistName);
  await page.getByLabel("Customer displays").uncheck();
  await page.locator('input[type="file"]').setInputFiles({
    name: "ad.png",
    mimeType: "image/png",
    buffer: PIXEL_PNG,
  });
  await page.getByLabel("Picture 1 title").fill("Rice brand");
  await page.getByLabel("Seconds").fill(String(SHORTEST_SECONDS));
  await page.getByRole("button", { name: "Create playlist" }).click();
  await expect(page.getByText("Choose where the playlist plays")).toBeVisible();
  await page.getByLabel("In-store screens").check();
  await choose(page, "dp-branch-0", branch.name);
  await page.getByLabel("Priority").fill(String(TOP_PRIORITY));
  await page.getByLabel("Until day").fill(today());
  await page.getByRole("button", { name: "Create playlist" }).click();
  await page.waitForURL(
    (url) => url.pathname.startsWith("/marketing/display-ads/") && !url.pathname.endsWith("/new"),
    { timeout: ROUND_TRIP_MS },
  );
  const playlistId = new URL(page.url()).pathname.split("/").pop() ?? "";
  await expect(page.getByText("In-store screens").first()).toBeVisible({ timeout: FIRST_LOAD_MS });

  try {
    // The player holds a key that may only play screens.
    const issued = await api.post<IssuedApiKeyDto>("/api-keys", {
      id: uuidv7(),
      name: `E2E screen player ${code}`,
      scopes: ["signage.play"],
      expiresInDays: KEY_DAYS,
    });
    const bearer = { Authorization: `Bearer ${issued.key}` };
    const refused = await request.get(`${API_URL}/api/v1/signage-screens`, { headers: bearer });
    expect(refused.status()).toBe(HTTP_FORBIDDEN);
    const fetched = await request.get(`${API_URL}/api/v1/signage-screens/${screenId}/schedule`, {
      headers: bearer,
    });
    expect(fetched.ok()).toBe(true);
    const schedule = ((await fetched.json()) as { data: DisplayScheduleDto }).data;
    const playlist = schedule.playlists.find((entry) => entry.id === playlistId);
    const item = playlist?.items[0];
    if (!item) throw new Error("The screen's schedule lacks the new playlist");
    const sent = await request.post(`${API_URL}/api/v1/signage-screens/${screenId}/plays`, {
      headers: bearer,
      data: {
        plays: [
          {
            id: uuidv7(),
            playlistId,
            itemId: item.id,
            startedAt: new Date().toISOString(),
            playedMs: PLAYED_MS,
            completed: true,
          },
        ],
      },
    });
    expect(sent.ok()).toBe(true);

    // The screen now reads as playing, and its last seven days count the showing.
    await page.goto(`${SCREENS}/${screenId}`);
    await expect(page.getByText("Playing").first()).toBeVisible({ timeout: FIRST_LOAD_MS });
    await page.getByRole("tab", { name: "Last 7 days" }).click();
    const shown = page.getByRole("list", { name: "Pictures shown" });
    await expect(shown.getByText("Rice brand")).toBeVisible({ timeout: ROUND_TRIP_MS });
    await expect(shown.getByText(playlistName)).toBeVisible();

    // The proof-of-play report by screen names it and links back to it.
    await page.goto(
      `/marketing/display-plays?groupBy=screen&surface=in_store_screen&from=${today()}&to=${today()}`,
    );
    const row = page.getByRole("link", { name: `${screenName} · ${branch.name}` });
    await expect(row).toBeVisible({ timeout: FIRST_LOAD_MS });
    await row.click();
    await expect(page.getByRole("heading", { name: screenName })).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });

    // Switched off, its player gets nothing.
    await headerAction(page, "Switch off");
    await page.getByRole("dialog").getByRole("button", { name: "Switch off" }).click();
    await expect(page.getByText(`${screenName} is switched off`)).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
    await expect(page.getByText("Switched off").first()).toBeVisible();
    const off = await request.get(`${API_URL}/api/v1/signage-screens/${screenId}/schedule`, {
      headers: bearer,
    });
    expect(off.status()).toBe(HTTP_CONFLICT);
    const listed = await api.get<SignageScreenDto>(`/signage-screens/${screenId}`);
    expect(listed.isActive).toBe(false);
  } finally {
    const current = await api.get<{ isActive: boolean; updatedAt: string }>(
      `/display-playlists/${playlistId}`,
    );
    if (current.isActive)
      await api.patch(`/display-playlists/${playlistId}`, {
        isActive: false,
        ifUnmodifiedSince: current.updatedAt,
      });
  }
});
