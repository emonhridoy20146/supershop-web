import { expect, test } from "@playwright/test";
import { requirePassword, signIn } from "./helpers";

/**
 * Task 7.E10, FIN-15 (D-205): the accountant opens the loyalty points liability from the report
 * centre, measures the days that are over by hand (today is refused), and reads the days, the
 * liability and each day's journal.
 */
test.skip(({ isMobile }) => isMobile, "Measuring once is enough");
test.beforeEach(requirePassword);

const FIRST_LOAD_MS = 60_000;
const ROUND_TRIP_MS = 60_000;

/** "2026-12-08" in Dhaka, `days` from today. */
function dhakaDate(days: number): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, "yyyy-mm-dd".length);
}

test("the loyalty points liability is measured and read day by day", async ({ page }) => {
  test.setTimeout(FIRST_LOAD_MS * 3);
  await signIn(page);
  await page.goto("/reports");
  await page
    .getByRole("link", { name: /Loyalty points liability/ })
    .click({ timeout: FIRST_LOAD_MS });
  await expect(page.getByRole("heading", { name: "Loyalty points liability" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });

  await page.getByRole("button", { name: "Measure now" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Up to").fill(dhakaDate(0));
  await dialog.getByRole("button", { name: "Measure" }).click();
  await expect(dialog.getByText("Only a day that is over can be measured")).toBeVisible();
  await dialog.getByLabel("Up to").fill(dhakaDate(-1));
  await dialog.getByRole("button", { name: "Measure" }).click();
  await expect(page.getByText(/measured/).first()).toBeVisible({ timeout: ROUND_TRIP_MS });
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Yesterday is measured; its row is in a period that includes it.
  await page.goto(`/accounting/loyalty-liability?from=${dhakaDate(-1)}&to=${dhakaDate(-1)}`);
  await expect(page.getByText("Liability now").first()).toBeVisible({ timeout: FIRST_LOAD_MS });
  await expect(page.getByText("Measured through").first()).toBeVisible();
  await expect(page.getByRole("table").getByRole("row")).not.toHaveCount(1);
  await expect(page.getByRole("heading", { name: "What these days booked" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Points moved" })).toBeVisible();
});
