import { expect, test, type Page } from "@playwright/test";
import {
  apiOf,
  e2eCounter,
  portalSignIn,
  productWithStock,
  requirePassword,
  signIn,
  uuidv7,
} from "./helpers";

/**
 * 7.E13 on API 9eac270 (SUP-11, SUP-12, SUP-15, SUP-18, D-211): a supplier's portal user first
 * finds sell-through and the forecast closed; the owner turns on both shares in the supplier's
 * details; the supplier then sees its product's sales by branch, product and day with the
 * near-expiry list, the promotions it funds, its promotion claims, its scorecard, and the
 * forecast with the order plan.
 */
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");

const FIRST_LOAD_MS = 60_000;
const ROUND_TRIP_MS = 15_000;
const LONG_TEST_MS = 360_000;
const SOAP_PRICE_PAISA = 6000;
const ONE_UNIT = 1000;
const OPENING_FLOAT_PAISA = 100_000;
const PHONE_DIGITS = 6;
const BASE36 = 36;
/**
 * The portal's change-password step: "/supplier/change-password?next=…" matches, "/supplier" does
 * not. https://regex101.com/?regex=%5C%2Fsupplier%5C%2Fchange-password&testString=%2Fsupplier%2Fchange-password
 */
const CHANGE_PASSWORD = /\/supplier\/change-password/u;

type Api = Awaited<ReturnType<typeof productWithStock>>["api"];

/** One unit sold at the till, so there is something to sell through. */
async function sellOne(page: Page, api: Api, variantId: string) {
  const open = await api.get<{ id: string } | null>("/shifts/current");
  if (!open)
    await api.post("/shifts", {
      id: uuidv7(),
      terminalId: await e2eCounter(page),
      openingFloatPaisa: OPENING_FLOAT_PAISA,
    });
  await api.post("/sales", {
    id: uuidv7(),
    lines: [{ id: uuidv7(), variantId, qtyMilli: ONE_UNIT }],
    payments: [{ method: "cash", amountPaisa: SOAP_PRICE_PAISA }],
    expectedTotalPaisa: SOAP_PRICE_PAISA,
  });
}

async function portalFirstSignIn(portal: Page, phone: string, temporary: string) {
  await portal.goto("/supplier/login");
  await portalSignIn(portal, phone, temporary);
  await expect(portal).toHaveURL(CHANGE_PASSWORD, { timeout: FIRST_LOAD_MS });
  const chosen = `Ledger-${Date.now()}!`;
  await portal.getByLabel("Temporary password").fill(temporary);
  await portal.getByLabel("New password", { exact: true }).fill(chosen);
  await portal.getByLabel("Repeat the new password").fill(chosen);
  await portal.getByRole("button", { name: "Change password" }).click();
  await expect(portal).not.toHaveURL(CHANGE_PASSWORD, { timeout: FIRST_LOAD_MS });
}

test("supplier insights: shared by the owner, then read in the portal", async ({
  page,
  browser,
}) => {
  requirePassword();
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const stamp = Date.now().toString(BASE36).toUpperCase();
  const supplier = await apiOf(page, () => null).post<{ id: string; name: string }>("/suppliers", {
    id: uuidv7(),
    name: `E2E Insights Supplier ${stamp}`,
  });
  const { api, name, variantId } = await productWithStock(page, { supplierId: supplier.id });
  await sellOne(page, api, variantId);

  const phone = `01755${Date.now().toString().slice(-PHONE_DIGITS)}`;
  const portalUser = await api.post<{ temporaryPassword?: string }>(
    `/suppliers/${supplier.id}/users`,
    { id: uuidv7(), name: `E2E Insights ${stamp}`, phone },
  );
  if (!portalUser.temporaryPassword) throw new Error("No temporary password was made");
  const portal = await (await browser.newContext()).newPage();
  await portalFirstSignIn(portal, phone, portalUser.temporaryPassword);

  // Not shared yet: no sell-through or forecast in the nav, and the pages say so.
  const nav = portal.getByRole("navigation", { name: "Portal" });
  await expect(nav.getByRole("link", { name: "Scorecard" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(nav.getByRole("link", { name: "Sell-through" })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: "Forecast" })).toHaveCount(0);
  await portal.goto("/supplier/forecast");
  await expect(portal.getByText("The shop does not share this with you")).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });

  // The owner shares stock and the forecast from the supplier's details.
  await page.goto(`/suppliers/${supplier.id}`);
  await page.getByLabel("Show stock in the supplier portal").click({ timeout: FIRST_LOAD_MS });
  await page.getByLabel("Share the forecast in the supplier portal").click();
  await page.getByRole("button", { name: "Save supplier" }).click();
  await expect(page.getByText("Supplier saved")).toBeVisible({ timeout: ROUND_TRIP_MS });

  // SUP-11: sell-through by branch, product and day, and the near-expiry list.
  await portal.goto("/supplier/sell-through");
  await expect(portal.getByRole("heading", { name: "Sell-through", level: 1 })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(
    portal.getByRole("navigation", { name: "Portal" }).getByRole("link", { name: "Forecast" }),
  ).toBeVisible();
  await expect(portal.getByRole("table", { name: "Sell-through by product" })).toContainText(name, {
    timeout: ROUND_TRIP_MS,
  });
  await expect(portal.getByRole("table", { name: "Sell-through by branch" })).toBeVisible();
  await expect(portal.getByRole("table", { name: "Sales by day" })).toBeVisible();
  await expect(portal.getByText("Near expiry", { exact: true })).toBeVisible();
  await portal.getByLabel("From").fill("2026-01-01");
  await expect(portal.getByText("Choose at most 92 days")).toBeVisible();

  // SUP-12: the promotions it funds, and its promotion claims.
  await portal.goto("/supplier/promotions");
  await expect(portal.getByRole("heading", { name: "Promotions you fund" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(portal.getByText("No promotions you fund")).toBeVisible({ timeout: ROUND_TRIP_MS });
  await portal.goto("/supplier/claims");
  await expect(portal.getByRole("heading", { name: "Promotion claims" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(portal.getByText("No claims", { exact: true })).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });

  // SUP-15: the scorecard, with the delivery it made.
  await portal.goto("/supplier/scorecard");
  await expect(portal.getByRole("heading", { name: "Your scorecard" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(portal.getByText("out of 100")).toBeVisible({ timeout: ROUND_TRIP_MS });
  await expect(portal.getByRole("list", { name: "Score weights" })).toBeVisible();
  await expect(portal.getByRole("table", { name: "Scorecard by month" })).toBeVisible();

  // SUP-18: the forecast and the order plan.
  await portal.goto("/supplier/forecast");
  await expect(portal.getByRole("heading", { name: "Forecast and order plan" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(portal.getByText("Demand forecast")).toBeVisible();
  await expect(portal.getByRole("heading", { name: "Order plan", exact: true })).toBeVisible();
  await expect(portal.getByText("The shop does not share this with you")).toHaveCount(0);
});
