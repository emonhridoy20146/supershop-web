import { expect, test } from "@playwright/test";
import type { LikeForLikeDto, LossPreventionDto } from "@supershop/shared";
import { apiOf, requirePassword, signIn } from "./helpers";
import { FIRST_LOAD_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * Task 7.22 (BIZ-06, 07, 09): the insight reports. The owner opens the insights, reads loss
 * prevention per till and a till's indicators, compares like-for-like sales with the days just
 * before (the total matches the API's comparable total), switches category contribution to
 * categories, and opens price changes, customer cohorts and customers at risk.
 */
test.skip(({ isMobile }) => isMobile, "Runs once; reads shared figures");
test.beforeEach(requirePassword);

const MS_PER_DAY = 86_400_000;
const DAYS_BACK = 29;

const PAISA_PER_TAKA = 100;
const FRACTION_DIGITS = 2;

/** "৳1,234.50" as the screen shows money (whole paisa, not negative). */
function shownTaka(amountPaisa: number): string {
  const whole = Math.trunc(amountPaisa / PAISA_PER_TAKA).toLocaleString("en-US");
  const fraction = String(amountPaisa % PAISA_PER_TAKA).padStart(FRACTION_DIGITS, "0");
  return `৳${whole}.${fraction}`;
}

function dhakaDate(offsetDays: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(
    new Date(Date.now() + offsetDays * MS_PER_DAY),
  );
}

test("the owner reads the insight reports", async ({ page }) => {
  await signIn(page);
  const api = apiOf(page, () => null);
  const from = dhakaDate(-DAYS_BACK);
  const to = dhakaDate(0);

  await page.goto("/analytics/insights");
  await expect(page.getByRole("heading", { name: "Insights", exact: true })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page
    .getByRole("link", { name: /^Loss prevention/ })
    .last()
    .click();

  // Loss prevention per till, then one till's indicators.
  await expect(page.getByRole("heading", { name: "Loss prevention" })).toBeVisible();
  await page.goto(`/analytics/insights/loss-prevention?from=${from}&to=${to}`);
  await page.getByLabel("Per", { exact: true }).click();
  await page.getByRole("option", { name: "Per till" }).click();
  // The address carries "by=terminal" (not "by=cashier").
  // https://regex101.com/?regex=by%3Dterminal&testString=%3Ffrom%3D2026-11-08%26by%3Dterminal
  await expect(page).toHaveURL(/by=terminal/);
  const loss = await api.get<LossPreventionDto>(
    `/analytics/loss-prevention?from=${from}&to=${to}&by=terminal`,
  );
  const till = loss.rows[0];
  if (!till) throw new Error("No till sold in the last 30 days");
  await page
    .getByRole("button", { name: till.subject.name })
    .first()
    .click({ timeout: ROUND_TRIP_MS });
  const detail = page.getByRole("dialog", { name: till.subject.name });
  await expect(detail.getByText("Bills voided after payment")).toBeVisible();
  await expect(detail.getByText(`${till.bills.toLocaleString("en-US")} bills`)).toBeVisible();
  await page.keyboard.press("Escape");

  // Like-for-like against the days just before.
  await page.getByRole("link", { name: "Like-for-like" }).click();
  await expect(page.getByRole("heading", { name: "Like-for-like sales" })).toBeVisible();
  await page.getByLabel("Against", { exact: true }).click();
  await page.getByRole("option", { name: "The same number of days just before" }).click();
  // https://regex101.com/?regex=compare%3Dprevious_period&testString=%3Fcompare%3Dprevious_period
  await expect(page).toHaveURL(/compare=previous_period/);
  const lfl = await api.get<LikeForLikeDto>(
    `/analytics/like-for-like?from=${from}&to=${to}&compare=previous_period`,
  );
  await page.goto(
    `/analytics/insights/like-for-like?from=${from}&to=${to}&compare=previous_period`,
  );
  // The table's last row, "Total ৳1,234.00 …" (not a branch row).
  // https://regex101.com/?regex=%5ETotal&testString=Total%20%E0%A7%B31%2C234.00
  await expect(page.getByRole("row", { name: /^Total/ })).toContainText(
    shownTaka(lfl.comparable.salesPaisa),
    { timeout: ROUND_TRIP_MS },
  );

  // Category contribution by category.
  await page.getByRole("link", { name: "Category contribution" }).click();
  await page.getByLabel("By", { exact: true }).click();
  await page.getByRole("option", { name: "By category" }).click();
  // https://regex101.com/?regex=level%3Dcategory&testString=%3Flevel%3Dcategory
  await expect(page).toHaveURL(/level=category/);
  await expect(page.getByRole("columnheader", { name: /^Category/ })).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });

  // Price changes, cohorts and customers at risk open with their table or their empty state.
  await page.getByRole("link", { name: "Price changes" }).click();
  await expect(page.getByRole("heading", { name: "Price changes and sales" })).toBeVisible();
  await expect(
    page.getByRole("table").or(page.getByText("No price changes in these days")).first(),
  ).toBeVisible({ timeout: ROUND_TRIP_MS });
  await page.getByRole("link", { name: "Customer cohorts" }).click();
  await expect(
    page
      .getByRole("table", { name: "Share of each cohort buying again, by month" })
      .or(page.getByText("No customers yet")),
  ).toBeVisible({ timeout: ROUND_TRIP_MS });
  await page.getByRole("link", { name: "Customers at risk" }).click();
  await expect(page.getByRole("heading", { name: "Customers at risk" })).toBeVisible();
  await page.getByLabel("Risk", { exact: true }).click();
  await page.getByRole("option", { name: "Lost: no purchase in a year" }).click();
  // https://regex101.com/?regex=risk%3Dlost&testString=%3Frisk%3Dlost
  await expect(page).toHaveURL(/risk=lost/);
  await expect(
    page.getByRole("table").or(page.getByText("No customers match")).first(),
  ).toBeVisible({ timeout: ROUND_TRIP_MS });
});
