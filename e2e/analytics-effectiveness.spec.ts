import { expect, test } from "@playwright/test";
import type { CampaignEffectivenessRowDto, PromotionEffectivenessRowDto } from "@supershop/shared";
import { apiOf, requirePassword, signIn } from "./helpers";
import { FIRST_LOAD_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * MKT-09 (7.14 part 2b, D-179): promotion and campaign results. The owner opens promotion results
 * from the insights (the promotions shown match the API, or the empty state when none ran), then
 * campaign results, widens the response window to 30 days and sees the API's campaigns and their
 * sent total.
 */
test.skip(({ isMobile }) => isMobile, "Runs once; reads shared figures");
test.beforeEach(requirePassword);

const MS_PER_DAY = 86_400_000;
const DAYS_BACK = 29;
const WINDOW = "30";

function dhakaDate(offsetDays: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(
    new Date(Date.now() + offsetDays * MS_PER_DAY),
  );
}

test("the owner reads promotion and campaign results", async ({ page }) => {
  await signIn(page);
  const api = apiOf(page, () => null);
  const from = dhakaDate(-DAYS_BACK);
  const to = dhakaDate(0);

  await page.goto("/analytics/insights");
  await expect(page.getByRole("heading", { name: "Insights", exact: true })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  // The index card's link, whose name starts with its title then its description.
  // https://regex101.com/?regex=%5EPromotion%20results&testString=Promotion%20results%20What%20each%20promotion%20cost
  // "Promotion results What each…" matches; "Campaign results" does not.
  await page
    .getByRole("link", { name: /^Promotion results/ })
    .last()
    .click();
  await expect(page.getByRole("heading", { name: "Promotion results" })).toBeVisible();

  const promotions = await api.get<PromotionEffectivenessRowDto[]>(
    `/analytics/effectiveness/promotions?from=${from}&to=${to}`,
  );
  await page.goto(`/analytics/insights/promotions?from=${from}&to=${to}`);
  const firstPromotion = promotions[0];
  if (firstPromotion) {
    await expect(page.getByText(firstPromotion.promotion.name).first()).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
    // The table's body rows plus its header row.
    await expect(page.getByRole("table").getByRole("row")).toHaveCount(promotions.length + 1);
  } else {
    await expect(page.getByText("No promotion ran in these days")).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
  }

  // Campaign results with a 30-day response window.
  await page.getByRole("link", { name: "Campaign results" }).click();
  await expect(page.getByRole("heading", { name: "Campaign results" })).toBeVisible();
  await page.goto(`/analytics/insights/campaigns?from=${from}&to=${to}`);
  await page.getByRole("combobox", { name: "Counts as a response", exact: true }).click();
  await page.getByRole("option", { name: `Bought within ${WINDOW} days` }).click();
  // https://regex101.com/?regex=window%3D30&testString=%3Ffrom%3D2026-11-08%26window%3D30
  // "?…&window=30" matches; "?…&window=14" does not.
  await expect(page).toHaveURL(/window=30/);
  const campaigns = await api.get<CampaignEffectivenessRowDto[]>(
    `/analytics/effectiveness/campaigns?from=${from}&to=${to}&windowDays=${WINDOW}`,
  );
  const firstCampaign = campaigns[0];
  if (!firstCampaign) {
    await expect(page.getByText("No campaign was launched in these days")).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
    return;
  }
  const sent = campaigns.reduce((total, row) => total + row.sent, 0);
  const figure = page.getByText("Messages sent", { exact: true }).locator("..");
  await expect(figure).toContainText(sent.toLocaleString("en-US"), { timeout: ROUND_TRIP_MS });
  await expect(page.getByText(firstCampaign.campaign.name).first()).toBeVisible();
});
