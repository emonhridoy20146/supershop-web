import { expect, test, type Page } from "@playwright/test";
import { apiOf, requirePassword, signIn } from "./helpers";

/**
 * Task 6.21 on API 6.11 (FIN-02, FIN-09): an asset bought from the safe is registered with a
 * straight-line life, depreciated for the month and sold; a bank loan is recorded with its
 * schedule and its first instalment paid, on the business-wide books.
 */
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");

async function chooseFirst(page: Page, field: string) {
  await page.getByRole("combobox", { name: field }).click();
  await page.getByRole("option").first().click();
}

test("asset → depreciation → sale; loan → schedule → instalment", async ({ page }) => {
  requirePassword();
  test.setTimeout(300_000);
  await signIn(page);
  const stamp = Date.now().toString(36).toUpperCase();

  // FIN-02: a ৳1,20,000 fridge over five years: ৳2,000 a month.
  await page.goto("/accounting/assets/new");
  await page.getByLabel(/^Code/).fill(`FA-${stamp}`);
  await page.getByLabel(/^Name/).fill("Display chiller, 2 door");
  await page.getByLabel(/^Category/).fill("Refrigeration");
  await page.locator("#asset-cost").fill("120000");
  await chooseFirst(page, "Paid from");
  await page.getByLabel(/^Useful life/).fill("60");
  await expect(page.getByText(/First month ৳2,000\.00/)).toBeVisible();
  await page.getByRole("button", { name: "Register asset" }).click();
  await expect(page).toHaveURL(/\/accounting\/assets\/[0-9a-f-]{36}$/, { timeout: 120_000 });
  await expect(page.getByRole("heading", { name: "Display chiller, 2 door" })).toBeVisible();
  const assetUrl = page.url();

  // The accounts run for this month, unless it has run already (runs only go forward).
  const api = apiOf(page, () => null);
  const thisMonth = new Date().toISOString().slice(0, 7);
  const [latest] = await api.get<{ period: string }[]>(
    "/depreciation-runs?book=accounting&pageSize=1",
  );
  if (!latest || latest.period < thisMonth) {
    await page.goto("/accounting/assets/depreciation");
    await page.getByRole("button", { name: "Run depreciation" }).click();
    const run = page.getByRole("dialog");
    await run.getByLabel(/^Through the month of/).fill(thisMonth);
    await run.getByRole("button", { name: "Run" }).click();
    await expect(page).toHaveURL(/\/accounting\/assets\/depreciation\/[0-9a-f-]{36}$/, {
      timeout: 120_000,
    });
    const line = page
      .getByRole("list", { name: "Assets" })
      .getByRole("listitem")
      .filter({ hasText: `FA-${stamp}` });
    await expect(line).toContainText("৳2,000.00");
    await page.goto(assetUrl);
    await expect(page.getByRole("region", { name: "Accounts" })).toContainText("৳1,18,000.00");
  }

  // Sold for ৳1,15,000 into the safe.
  await page.goto(assetUrl);
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Sell or write off" }).click();
  const dispose = page.getByRole("dialog");
  await dispose.locator("#dispose-proceeds").fill("115000");
  await dispose.getByRole("combobox", { name: /^Received into/ }).click();
  await page.getByRole("option").first().click();
  await dispose.getByLabel(/^Reason/).fill("Replaced by a bigger chiller");
  await dispose.getByRole("button", { name: "Record sale" }).click();
  await expect(page.getByText("Asset sold")).toBeVisible();
  await expect(page.getByText("Sold", { exact: true }).first()).toBeVisible();

  // FIN-09: ৳1,20,000 at 12% over 12 months: ৳10,000 principal + ৳1,200 interest first.
  await page.goto("/accounting/loans/new");
  await page.getByLabel(/^Code/).fill(`LN-${stamp}`);
  await page.getByLabel(/^Lender/).fill("Sonali Bank, Rajshahi");
  // On the business's own books (not a branch's): repaid from a business-wide account.
  await page.locator("#loan-principal").fill("120000");
  await page.getByLabel(/^Yearly interest/).fill("12");
  await page.getByLabel(/^Months to repay/).fill("12");
  // D-159 (Q-FIN1): this loan repays equal principal; EMI is the default.
  await page.locator("#loan-method").click();
  await page.getByRole("option", { name: /^Equal principal/ }).click();
  await chooseFirst(page, "Received into");
  const schedule = page.getByLabel("Repayment schedule");
  await expect(schedule.getByRole("listitem")).toHaveCount(12);
  await expect(schedule.getByRole("listitem").first()).toContainText("৳11,200.00");
  await page.getByRole("button", { name: "Record loan" }).click();
  await expect(page).toHaveURL(/\/accounting\/loans\/[0-9a-f-]{36}$/, { timeout: 120_000 });
  await page.getByRole("button", { name: "Pay instalment 1" }).click();
  const pay = page.getByRole("dialog");
  await pay.getByRole("combobox", { name: /^Paid from/ }).click();
  await page.getByRole("option").first().click();
  await pay.getByRole("button", { name: /^Pay/ }).click();
  await expect(page.getByText("Instalment 1 paid")).toBeVisible();
  await expect(page.getByRole("tab", { name: /1\/12 paid/ })).toBeVisible();
  await expect(page.getByText(/Still owed/)).toContainText("৳1,10,000.00");
  await expect(page.getByText("Equal principal plus the month's interest")).toBeVisible();
});
