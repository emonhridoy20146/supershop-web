import { expect, test } from "@playwright/test";
import type { AssortmentRules, ForecastEventDto, VariantClassDto } from "@supershop/shared";
import { productWithStock, requirePassword, signIn } from "./helpers";
import { FIRST_LOAD_MS, LONG_TEST_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * Task 7.22 (BIZ-03, 04, 05, 11): the forecasting screens. The planner runs the forecast, adds an
 * Eid event for one branch (an out-of-range change is caught), lowers it and turns it off,
 * reclassifies the products and finds a new one among them with its suggestion, filters the
 * bought-together pairs, opens a product's forecast, and changes the ABC limits on the rules page
 * (a B share below A is refused). Sales cannot be back-dated through the API before offline sync
 * (phase 9), so a product's forecast here has no history yet and says so.
 */
test.skip(({ isMobile }) => isMobile, "Runs once; the classes and settings are shared");
test.beforeEach(requirePassword);

const RADIX_36 = 36;
const PLUS_FORTY_BP = 4_000;
const MINUS_TWENTY_BP = -2_000;
const B_SHARE_BP = 9_600;

test("the planner runs the forecast, plans an event and reads the classes", async ({ page }) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const { api, name, variantId } = await productWithStock(page);
  const me = await api.get<{ branches: { id: string; name: string }[] }>("/auth/me");
  const branch = me.branches[0];
  if (!branch) throw new Error("The owner has no branch");
  const stamp = Date.now().toString(RADIX_36);

  // Run the forecast.
  await page.goto("/analytics/forecasts");
  await expect(page.getByRole("heading", { name: "Demand forecast" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByRole("button", { name: "Run the forecast now" }).first().click();
  // "Forecast worked out for 12 products at 4 branches" (not "Classes worked out …").
  // https://regex101.com/?regex=%5EForecast%20worked%20out%20for&testString=Forecast%20worked%20out%20for%200%20products%20at%204%20branches
  await expect(page.getByText(/^Forecast worked out for/)).toBeVisible({ timeout: ROUND_TRIP_MS });

  // A product's forecast: without past days it says there is none yet.
  await page.goto(`/analytics/forecasts/${variantId}?branch=${branch.id}`);
  await expect(page.getByRole("heading", { name })).toBeVisible({ timeout: FIRST_LOAD_MS });
  await expect(page.getByText("No forecast for this product here yet")).toBeVisible();
  await expect(page.getByText("No sales history in these days.")).toBeVisible();

  // Add an Eid event for the first branch; 900 % is out of range.
  const eventName = `E2E Eid ${stamp}`;
  await page.goto("/analytics/events");
  await expect(page.getByRole("heading", { name: "Forecast events" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByRole("link", { name: "New event" }).first().click();
  await expect(page.getByRole("heading", { name: "New forecast event" })).toBeVisible();
  await page.getByLabel("Name").fill(eventName);
  await page.getByLabel("Change in demand (%)").fill("900");
  await page.getByRole("combobox", { name: "Branches: All branches" }).click();
  await page.getByRole("option", { name: branch.name }).first().click();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Add the event" }).click();
  await expect(page.getByText("From −90 % to +500 %")).toBeVisible();
  await page.getByLabel("Change in demand (%)").fill("40");
  await page.getByRole("button", { name: "Add the event" }).click();
  await expect(page.getByRole("heading", { name: eventName })).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  const eventId = page.url().split("/").pop() ?? "";
  const created = await api.get<ForecastEventDto>(`/forecasting/events/${eventId}`);
  expect(created).toMatchObject({
    upliftBp: PLUS_FORTY_BP,
    branches: [{ id: branch.id }],
    categories: null,
    isActive: true,
  });

  // Lower it, then turn it off.
  await page.getByLabel("Change in demand (%)").fill("-20");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect
    .poll(async () => (await api.get<ForecastEventDto>(`/forecasting/events/${eventId}`)).upliftBp)
    .toBe(MINUS_TWENTY_BP);
  await expect(page.getByText("−20%").first()).toBeVisible();
  await page.getByRole("button", { name: "Turn off" }).click();
  await expect(page.getByText("Turned off")).toBeVisible({ timeout: ROUND_TRIP_MS });
  expect((await api.get<ForecastEventDto>(`/forecasting/events/${eventId}`)).isActive).toBe(false);
  await page.goto(`/analytics/events?active=false&q=${encodeURIComponent(eventName)}`);
  await expect(page.getByRole("table").getByText(eventName)).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });

  // Reclassify and find the new product: no sales yet, so it is kept as new.
  await page.goto("/analytics/assortment");
  await expect(page.getByRole("heading", { name: "Assortment classes" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByRole("button", { name: "Reclassify now" }).first().click();
  // "Classes worked out for 168 products at 4 branches".
  // https://regex101.com/?regex=%5EClasses%20worked%20out%20for&testString=Classes%20worked%20out%20for%20168%20products%20at%204%20branches
  await expect(page.getByText(/^Classes worked out for/)).toBeVisible({ timeout: ROUND_TRIP_MS });
  await page.getByPlaceholder("Search products").fill(name);
  const row = page.getByRole("row").filter({ hasText: name });
  await expect(row).toBeVisible({ timeout: ROUND_TRIP_MS });
  const classes = await api.get<VariantClassDto[]>(
    `/forecasting/assortment?branchId=${branch.id}&q=${encodeURIComponent(name)}`,
  );
  const classified = classes[0];
  if (!classified) throw new Error("The new product was not classified");
  await expect(row).toContainText(`${classified.abc}${classified.xyz}`);
  await expect(row).toContainText(classified.reason);

  // Bought together: only pairs at three times chance or more.
  await page.goto("/analytics/affinity");
  await expect(page.getByRole("heading", { name: "Bought together" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByLabel("Against chance").click();
  await page.getByRole("option", { name: "3× or more" }).click();
  // The address carries the threshold: "minLiftBp=30000", not "minLiftBp=20000".
  // https://regex101.com/?regex=minLiftBp%3D30000&testString=%3FminLiftBp%3D30000
  await expect(page).toHaveURL(/minLiftBp=30000/);
  await expect(page.getByRole("table").or(page.getByText("No pairs match")).first()).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
});

test("the ABC limits are changed on the rules page", async ({ page }) => {
  await signIn(page);
  const { api } = await productWithStock(page);
  const before = (await api.get<{ key: string; value: unknown }[]>("/settings")).find(
    (setting) => setting.key === "inventory.assortmentRules",
  )?.value as AssortmentRules | undefined;
  if (!before) throw new Error("The ABC limits are not listed");
  try {
    await page.goto("/settings/rules");
    const rules = page
      .getByRole("listitem")
      .filter({ has: page.getByText("ABC / XYZ classes", { exact: true }) });
    await expect(rules).toBeVisible({ timeout: FIRST_LOAD_MS });
    const bShare = rules.getByLabel("B: up to share of sales (%)");
    await bShare.fill("50");
    await rules.getByRole("button", { name: "Save" }).click();
    await expect(
      rules.getByText(
        "4–52 weeks; A from 10 to 99 % with B above it; X from 5 to 200 % with Y above it",
      ),
    ).toBeVisible();
    await bShare.fill("96");
    await rules.getByRole("button", { name: "Save" }).click();
    await expect
      .poll(async () => {
        const saved = await api.get<{ key: string; value: AssortmentRules }[]>("/settings");
        return saved.find((setting) => setting.key === "inventory.assortmentRules")?.value.bShareBp;
      })
      .toBe(B_SHARE_BP);
  } finally {
    await api.put("/settings/inventory.assortmentRules", { value: before });
  }
});
