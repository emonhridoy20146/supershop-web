import { expect, test } from "@playwright/test";
import { productWithStock, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Task 6.21 on API 6.10 (FIN-01): freight billed after a receipt is spread over its lines; the
 * share of the units still on hand goes into their cost, the share of units already gone to
 * cost of goods sold, and the transporter is owed the charge.
 */
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");

test("freight on a posted receipt: preview, book, split into stock and COGS", async ({ page }) => {
  requirePassword();
  test.setTimeout(240_000);
  await signIn(page);
  // Twenty pieces at ৳40 (৳800); five are written off, fifteen stay.
  const { api, variantId, receiptId } = await productWithStock(page, { qtyMilli: 20_000 });
  const adjustment = await api.post<{ id: string }>("/adjustments", {
    id: uuidv7(),
    reason: "damage",
    lines: [{ variantId, qtyMilli: -5_000 }],
  });
  const submitted = await api.post<{ status: string }>(`/adjustments/${adjustment.id}/submit`, {});
  expect(submitted.status, "a ৳200 write-off posts without approval").toBe("posted");
  const transporter = await api.post<{ id: string; name: string }>("/suppliers", {
    id: uuidv7(),
    name: `E2E transporter ${Date.now()}`,
  });

  await page.goto(`/purchasing/receipts/${receiptId}`);
  await page
    .getByRole("button", { name: "Add landed cost" })
    .or(page.getByRole("button", { name: "More actions" }))
    .first()
    .click();
  const menuItem = page.getByRole("menuitem", { name: "Add landed cost" });
  if (await menuItem.isVisible()) await menuItem.click();
  await expect(page).toHaveURL(/\/purchasing\/landed-costs\/new\?receipt=/, { timeout: 120_000 });
  await expect(page.getByRole("combobox", { name: "Goods receipt" })).toContainText("GRN-", {
    timeout: 60_000,
  });

  await page.getByRole("combobox", { name: "Billed by" }).click();
  await page.getByPlaceholder(/Search/).fill(transporter.name);
  await page
    .getByRole("option", { name: new RegExp(transporter.name) })
    .first()
    .click();
  await page.locator("#landed-amount").fill("100");
  await page.getByLabel("Bill number").fill("TR-77");

  const split = page.getByLabel("Allocation");
  await expect(split).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("Into the cost of stock on hand").locator("..")).toContainText(
    "৳75.00",
  );
  await expect(page.getByText("To cost of goods already sold").locator("..")).toContainText(
    "৳25.00",
  );

  await page.getByRole("button", { name: "Book landed cost" }).click();
  await expect(page).toHaveURL(/\/purchasing\/landed-costs\/[0-9a-f-]{36}$/, { timeout: 120_000 });
  await expect(page.getByRole("heading", { name: /^Freight on GRN-/ })).toBeVisible();
  await expect(page.getByText("bill TR-77", { exact: false })).toBeVisible();

  // The receipt lists it; the transporter is owed ৳100.
  await page.goto(`/purchasing/receipts/${receiptId}`);
  await expect(page.getByText("Landed costs added later")).toBeVisible({ timeout: 60_000 });
  await page.goto(`/suppliers/${transporter.id}`);
  await expect(page.getByText(/We owe/)).toContainText("৳100.00", { timeout: 60_000 });
});
