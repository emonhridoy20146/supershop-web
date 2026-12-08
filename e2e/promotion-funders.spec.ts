import { expect, test } from "@playwright/test";
import { apiOf, openCounter, productWithStock, requirePassword, signIn, uuidv7 } from "./helpers";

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
/** Length of "2026-12-08". */
const DATE_LENGTH = 10;
/** Business dates are Asia/Dhaka (UTC+6). */
const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;
/** Two soaps at ৳60.00, 10% off: ৳12.00 off, half of it (৳6.00) paid by the bank. */
const BILL_QTY = 2;
const RETURN_QTY_MILLI = 1000;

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
  // The offer covers every item: end it so other specs price their bills without it.
  await api.post(`/promotions/${promotion.id}/end`, { reason: "E2E: test offer ends" });
});

test("a funded offer shows the funder's share on the bill and takes it back on a return", async ({
  page,
}) => {
  test.setTimeout(TEST_MS);
  await signIn(page);
  const stamp = Date.now().toString(STAMP_RADIX).toUpperCase();
  const name = `E2E Wallet ${stamp}`;
  const { api, barcode, variantId, branchId } = await productWithStock(page);
  const funder = await api.post<{ id: string }>("/promotion-funders", {
    id: uuidv7(),
    code: `E2EW${stamp}`,
    name,
    kind: "bank",
  });
  // Only this test's product: other specs price their bills without it.
  const promotion = await api.post<{ id: string }>("/promotions", {
    id: uuidv7(),
    name: `E2E funded offer ${stamp}`,
    config: { type: "percent", percentBp: OFFER_BP },
    startsAt: new Date(Date.now() - STARTED_MS_AGO).toISOString(),
    targets: [{ type: "variant", id: variantId }],
    funding: {
      source: "bank",
      funderId: funder.id,
      shareBp: SHARE_BP,
      campaignCapPaisa: null,
      perCustomerCapPaisa: null,
    },
  });
  try {
    const scan = await openCounter(page);
    await scan.fill(`${BILL_QTY}*${barcode}`);
    await scan.press("Enter");
    await page.keyboard.press("F12");
    // https://regex101.com/?regex=%5EExact&testString=Exact%20%E0%A7%B3108.00
    await page.getByRole("button", { name: /^Exact/ }).click();
    const saleResponse = page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/v1/sales") && response.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Complete sale", exact: false }).click();
    const sale = (
      (await (await saleResponse).json()) as {
        data: { id: string; lines: { id: string }[] };
      }
    ).data;

    await page.goto(`/sales/${sale.id}`);
    await page.getByRole("tab", { name: "Payments" }).click({ timeout: FIRST_LOAD_MS });
    await expect(page.getByText(`৳6.00 funded by ${name}`)).toBeVisible();

    const [line] = sale.lines;
    if (!line) throw new Error("The sale has no line");
    const branchApi = apiOf(page, () => branchId);
    const saleReturn = await branchApi.post<{ id: string }>(`/sales/${sale.id}/returns`, {
      id: uuidv7(),
      lines: [{ saleItemId: line.id, qtyMilli: RETURN_QTY_MILLI }],
      reason: "E2E: one back",
    });
    await page.goto(`/sales/returns/${saleReturn.id}`);
    await page.getByRole("tab", { name: "Funded offers" }).click({ timeout: FIRST_LOAD_MS });
    await expect(page.getByText("Taken off the funders' claims")).toBeVisible();
    await expect(page.getByText(name).first()).toBeVisible();
  } finally {
    await api.post(`/promotions/${promotion.id}/end`, { reason: "E2E: test offer ends" });
  }
});

test("a funder claim covers closed days and the books square per funder", async ({ page }) => {
  test.setTimeout(TEST_MS);
  await signIn(page);
  const stamp = Date.now().toString(STAMP_RADIX).toUpperCase();
  const name = `E2E Claim Bank ${stamp}`;
  const api = apiOf(page, () => null);
  await api.post("/promotion-funders", {
    id: uuidv7(),
    code: `EC${stamp}`,
    name,
    kind: "bank",
    cardBinPrefixes: ["445566"],
    acceptsRewardPoints: false,
  });

  await page.goto("/promotions/claims");
  await expect(page.getByRole("heading", { name: "Funder claims" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByRole("button", { name: "New claim" }).first().click();
  const dialog = page.getByRole("dialog", { name: "New funder claim" });
  await dialog.locator("#claim-funder").click();
  await page.keyboard.type(name);
  await page.getByRole("option", { name }).click();

  // Today is still open: the claim must end yesterday at the latest.
  await dialog
    .locator("#claim-to")
    .fill(new Date(Date.now() + DHAKA_OFFSET_MS).toISOString().slice(0, DATE_LENGTH));
  await dialog.getByRole("button", { name: "Make claim" }).click();
  await expect(dialog.getByText("A claim covers closed days", { exact: false })).toBeVisible();

  // A new bank has funded nothing yet: the server says there is nothing to claim.
  await dialog.locator("#claim-from").fill("2026-01-01");
  await dialog.locator("#claim-to").fill("2026-01-31");
  await dialog.getByRole("button", { name: "Make claim" }).click();
  await expect(dialog.getByText("Nothing funded is left to claim", { exact: false })).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  await dialog.getByRole("button", { name: "Cancel" }).click();

  await page.getByRole("link", { name: "Reconciliation" }).click();
  await expect(page.getByRole("heading", { name: "Funder reconciliation" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(page.getByText("Funder receivable account").first()).toBeVisible();

  // Promotion funding is billed back from a funder claim only, never raised by hand.
  await page.goto("/purchasing/claims/new");
  await page.locator("#claim-type").click({ timeout: FIRST_LOAD_MS });
  await expect(page.getByRole("option", { name: "Damaged goods" })).toBeVisible();
  await expect(page.getByRole("option", { name: "Promotion funding" })).toHaveCount(0);
});
