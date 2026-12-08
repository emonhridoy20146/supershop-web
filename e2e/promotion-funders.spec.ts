import { expect, test } from "@playwright/test";
import { apiOf, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * PRC-14/16 (D-191, 7.E3 part 1): the funders register holds the banks and wallets that pay for
 * offers; a bank that takes reward points needs its card BINs. A promotion paid partly by a bank
 * names it, its share and its caps.
 */

const FIRST_LOAD_MS = 60_000;
const ROUND_TRIP_MS = 15_000;
const SHARE_BP = 5000;
const CAMPAIGN_CAP_PAISA = 5_000_000;
const TEST_MS = 180_000;
const STAMP_RADIX = 36;
const OFFER_BP = 1000;
const STARTED_MS_AGO = 60_000;

test.beforeEach(() => requirePassword());

test("a bank funder is registered and pays half of a promotion", async ({ page }) => {
  test.setTimeout(TEST_MS);
  await signIn(page);
  const stamp = Date.now().toString(STAMP_RADIX).toUpperCase();
  const name = `E2E Bank ${stamp}`;

  await page.goto("/promotions/funders");
  await expect(page.getByRole("heading", { name: "Funders" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByRole("button", { name: "Add funder" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Add a funder" });
  await dialog.locator("#funder-code").fill(`E2E${stamp}`);
  await dialog.locator("#funder-name").fill(name);
  await dialog.locator("#funder-kind").click();
  await page.getByRole("option", { name: "Bank", exact: true }).click();
  await dialog.getByRole("switch", { name: "Takes reward points at the counter" }).click();
  await dialog.getByRole("button", { name: "Add funder" }).click();
  await expect(dialog.getByText("Give the bank's card BINs", { exact: false })).toBeVisible();

  await dialog.locator("#funder-bins").fill("432156");
  await dialog.getByRole("button", { name: "Add funder" }).click();
  await expect(dialog).toBeHidden({ timeout: ROUND_TRIP_MS });
  await expect(page.getByText(`${name} added`)).toBeVisible();
  await expect(page.getByText(name).first()).toBeVisible();

  const api = apiOf(page, () => null);
  const [funder] = await api.get<{ id: string; name: string }[]>(
    `/promotion-funders?q=${encodeURIComponent(name)}`,
  );
  if (!funder) throw new Error("The funder was not saved");

  const promotion = await api.post<{ id: string }>("/promotions", {
    id: uuidv7(),
    name: `E2E bank offer ${stamp}`,
    config: { type: "percent", percentBp: OFFER_BP },
    startsAt: new Date(Date.now() - STARTED_MS_AGO).toISOString(),
    appliesToAll: true,
    funding: {
      source: "bank",
      funderId: funder.id,
      shareBp: SHARE_BP,
      campaignCapPaisa: CAMPAIGN_CAP_PAISA,
      perCustomerCapPaisa: null,
    },
  });
  await page.goto(`/promotions/${promotion.id}`);
  await expect(
    page.getByText(`${name} (bank), 50% of each discount; up to ৳50,000.00 in all`),
  ).toBeVisible({ timeout: FIRST_LOAD_MS });
});
