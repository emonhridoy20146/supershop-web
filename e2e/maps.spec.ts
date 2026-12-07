import { expect, test } from "@playwright/test";
import type { BranchDto, DeliveryZoneDto, GeoPoint } from "@supershop/shared";
import { apiOf, requirePassword, signIn } from "./helpers";
import { FIRST_LOAD_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * Task 7.19 on 7.9, maps (INT-11, ONL-03, D-171): the branch's pin is typed or found on the
 * (development) map and saved; a delivery zone is drawn as an outline of corners, checked in its
 * picture, and an address pinned inside it is matched to the zone. Needs the API started with
 * MAPS_MODE=fake.
 */
test.skip(({ isMobile }) => isMobile, "Runs once; one branch pin and one zone are enough");
test.beforeEach(requirePassword);

/** Satmatha, Bogura, as the development map answers it. */
const SAT_LAT = 24.8465;
const SAT_LNG = 89.3773;
const SATMATHA: GeoPoint = { lat: SAT_LAT, lng: SAT_LNG };
const CORNER_COUNT = 4;
const STAMP_DIGITS = 6;
const OUTLINE = ["24.85, 89.37", "24.85, 89.38", "24.84, 89.38", "24.84, 89.37"];
/** Two corners: a line, not an area. */
const TOO_FEW_COUNT = 2;
const TOO_FEW = OUTLINE.slice(0, TOO_FEW_COUNT);
const FEE_TAKA = "45";

test("the branch is pinned on the map and a zone is drawn as an outline", async ({ page }) => {
  await signIn(page);
  const me = await apiOf(page, () => null).get<{ branches: { id: string }[] }>("/auth/me");
  const branch = me.branches[0];
  if (!branch) throw new Error("The owner has no branch");
  const api = apiOf(page, () => branch.id);
  const original = (await api.get<BranchDto>(`/branches/${branch.id}`)).location ?? null;
  const stamp = String(Date.now()).slice(-STAMP_DIGITS);
  const zoneName = `Satmatha ring ${stamp}`;
  let zoneId: string | null = null;
  try {
    // The branch pin: typed outside Bangladesh, refused; found on the map, saved.
    await page.goto(`/settings/branches/${branch.id}`);
    const pin = page.getByLabel("Map pin");
    await expect(pin).toBeVisible({ timeout: FIRST_LOAD_MS });
    await pin.fill("51.5, -0.12");
    await page.getByRole("button", { name: "Save branch" }).click();
    await expect(page.locator("#branch-location-error")).toHaveText(
      "This point is not in Bangladesh",
    );
    await page.locator("#branch-map").click();
    await page.keyboard.type("Sat");
    await page.getByRole("option", { name: "Satmatha, Bogura" }).click();
    await expect(page.getByText("Pinned at Satmatha, Bogura.")).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
    await expect(pin).toHaveValue(`${SATMATHA.lat}, ${SATMATHA.lng}`);
    await expect(page.getByRole("link", { name: "See it on Google Maps" })).toHaveAttribute(
      "href",
      `https://www.google.com/maps/search/?api=1&query=${SATMATHA.lat},${SATMATHA.lng}`,
    );
    await page.getByRole("button", { name: "Save branch" }).click();
    await expect
      .poll(async () => (await api.get<BranchDto>(`/branches/${branch.id}`)).location, {
        timeout: ROUND_TRIP_MS,
      })
      .toEqual(SATMATHA);

    // The zone outline: two corners are refused, four draw a picture and are saved.
    await page.goto("/online-orders/zones");
    await page.getByRole("button", { name: "Add zone" }).click();
    const dialog = page.getByRole("dialog", { name: "Add a delivery zone" });
    await dialog.getByLabel("Name").fill(zoneName);
    const corners = dialog.getByLabel("Corners");
    await corners.fill(TOO_FEW.join("\n"));
    await dialog.getByRole("button", { name: "Add zone" }).click();
    await expect(dialog.locator("#zone-outline-error")).toHaveText("Draw at least three corners");
    await corners.fill(OUTLINE.join("\n"));
    await expect(
      dialog.getByRole("img", { name: `Outline of the zone with ${CORNER_COUNT} corners` }),
    ).toBeVisible();
    await dialog.locator("#zone-fee").fill(FEE_TAKA);
    await dialog.getByRole("button", { name: "Add zone" }).click();
    await expect(dialog).toHaveCount(0, { timeout: ROUND_TRIP_MS });
    const card = page.getByRole("listitem").filter({ hasText: zoneName });
    await expect(card).toContainText(`drawn on the map (${CORNER_COUNT} corners)`);

    const zones = await api.get<DeliveryZoneDto[]>(`/delivery-zones?branchId=${branch.id}`);
    const zone = zones.find((row) => row.name === zoneName);
    zoneId = zone?.id ?? null;
    expect(zone?.polygon).toHaveLength(CORNER_COUNT);
    const matched = await api.get<DeliveryZoneDto | null>(
      `/store/zones/match?lat=${SATMATHA.lat}&lng=${SATMATHA.lng}`,
    );
    expect(matched?.name).toBe(zoneName);
  } finally {
    // The courier specs need Satmatha outside every zone, and the branch keeps its own pin.
    if (zoneId)
      await api.post(`/delivery-zones/${zoneId}/deactivate`, { reason: "e2e: maps check done" });
    await api.patch(`/branches/${branch.id}`, { location: original });
  }
});
