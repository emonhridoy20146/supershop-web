import { expect, test } from "@playwright/test";
import type { CommissionCalculateResultDto, CommissionSchemeDto } from "@supershop/shared";
import { apiOf, requirePassword, signIn } from "./helpers";
import { FIRST_LOAD_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * HRM-09 (7.14 part 2a, D-178): commission schemes. The owner sets a scheme of 2 % of net sales
 * rising to 3 % above ৳50,000, slice by slice, with a ৳10,000 cap; the API holds the rule in
 * basis points and paisa; the preview pays ৳1,900.00 on ৳80,000; the owner renames it, works out
 * the month's commission for it from the earnings page, and turns it off.
 */
test.skip(({ isMobile }) => isMobile, "Runs once; creates a scheme");
test.beforeEach(requirePassword);

const TWO_PERCENT = 200;
const THREE_PERCENT = 300;
const FIFTY_THOUSAND_PAISA = 5_000_000;
const CAP_PAISA = 1_000_000;

test("the owner sets a commission scheme and works out a month", async ({ page }) => {
  await signIn(page);
  const api = apiOf(page, () => null);
  const name = `E2E counter sales ${Date.now()}`;

  await page.goto("/hr/commissions/new");
  await expect(page.getByRole("heading", { name: "New commission scheme" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  // Nothing typed yet: the form asks for a name and a rate.
  await page.getByRole("button", { name: "Save scheme" }).click();
  await expect(page.getByText("Enter a name")).toBeVisible();
  await expect(page.getByText("From 0 % to 100 %")).toBeVisible();

  await page.locator("#scheme-name").fill(name);
  await page.getByRole("combobox", { name: "How tiers apply" }).click();
  await page.getByRole("option", { name: "Each slice pays at its own tier" }).click();
  await page.locator("#tier-0-rate").fill("2");
  await page.getByRole("button", { name: "Add a tier" }).click();
  await page.locator("#tier-1-from").fill("50000");
  await page.locator("#tier-1-rate").fill("3");
  await page.locator("#scheme-cap").fill("10000");
  await page.getByRole("button", { name: "Save scheme" }).click();

  // https://regex101.com/?regex=%2Fhr%2Fcommissions%2F%5B0-9a-f-%5D%7B36%7D%24&testString=%2Fhr%2Fcommissions%2F019a0000-0000-7000-8000-000000000001
  // "/hr/commissions/019a…0001" matches; "/hr/commissions/new" does not.
  await expect(page).toHaveURL(/\/hr\/commissions\/[0-9a-f-]{36}$/, { timeout: ROUND_TRIP_MS });
  const id = new URL(page.url()).pathname.split("/").pop() ?? "";
  const saved = await api.get<CommissionSchemeDto>(`/commissions/schemes/${id}`);
  expect(saved.rule).toMatchObject({
    basis: "net_sales",
    method: "marginal",
    tiers: [
      { from: 0, rate: TWO_PERCENT },
      { from: FIFTY_THOUSAND_PAISA, rate: THREE_PERCENT },
    ],
    capPaisa: CAP_PAISA,
    employeeIds: null,
  });

  // The preview: ৳50,000 at 2 % plus ৳30,000 at 3 %.
  await page.locator("#preview-amount").fill("80000");
  await expect(page.getByRole("status").filter({ hasText: "Pays" })).toContainText("৳1,900.00");

  // Rename it.
  await page.getByRole("tab", { name: "Settings" }).click();
  await page.locator("#scheme-name").fill(`${name} (renamed)`);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("heading", { name: `${name} (renamed)` })).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });

  // Work out this month for it from the earnings page.
  await page.goto("/hr/commissions/earnings");
  await page.getByRole("button", { name: "Work out a month" }).click();
  const dialog = page.getByRole("dialog", { name: "Work out commission" });
  await dialog.getByRole("combobox", { name: "Scheme" }).click();
  await page.getByRole("option", { name: `${name} (renamed)` }).click();
  const calculated = page.waitForResponse(
    (response) => response.url().endsWith("/commissions/calculate") && response.ok(),
  );
  await dialog.getByRole("button", { name: "Work it out" }).click();
  const result = (await (await calculated).json()) as { data: CommissionCalculateResultDto };
  expect(result.data.schemes).toBe(1);
  await expect(dialog).toBeHidden();

  // Turn it off.
  await page.goto(`/hr/commissions/${id}`);
  await page.getByRole("button", { name: "Deactivate" }).click();
  await expect(page.getByRole("button", { name: "Reactivate" })).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  const renamed = await api.get<CommissionSchemeDto>(`/commissions/schemes/${id}`);
  expect(renamed.name).toBe(`${name} (renamed)`);
  expect(renamed.isActive).toBe(false);
});
