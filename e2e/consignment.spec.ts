import { expect, test } from "@playwright/test";
import { apiOf, productWithStock, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Task 6.20 on API 6.9 (SRM-09): goods received from a consignment supplier are held as theirs
 * (no bill, no VAT); what is used up shows as owed, is settled into the supplier's account and
 * appears on its statement.
 */
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");

test("consignment receipt → used up → settle → statement", async ({ page }) => {
  requirePassword();
  test.setTimeout(240_000);
  await signIn(page);
  const owner = apiOf(page, () => null);
  const supplier = await owner.post<{ id: string; name: string }>("/suppliers", {
    id: uuidv7(),
    name: `E2E consignment supplier ${Date.now()}`,
    isConsignment: true,
  });
  // Ten pieces at ৳40 arrive on consignment; two are written off as damaged.
  const { api, name, variantId, receiptId } = await productWithStock(page, {
    supplierId: supplier.id,
    qtyMilli: 10_000,
  });
  const adjustment = await api.post<{ id: string }>("/adjustments", {
    id: uuidv7(),
    reason: "damage",
    lines: [{ variantId, qtyMilli: -2_000 }],
  });
  const submitted = await api.post<{ status: string }>(`/adjustments/${adjustment.id}/submit`, {});
  expect(submitted.status, "a ৳80 write-off posts without approval").toBe("posted");

  await page.goto(`/suppliers/${supplier.id}`);
  await expect(page.getByText("Consignment", { exact: true }).first()).toBeVisible({
    timeout: 60_000,
  });
  await page.goto(`/purchasing/receipts/${receiptId}`);
  await expect(page.getByText("Consignment · not a bill")).toBeVisible({ timeout: 60_000 });

  await page.goto("/purchasing/consignment");
  await page.getByRole("combobox", { name: "Supplier" }).click();
  await page.getByRole("option", { name: supplier.name }).click();
  await expect(page.getByText(name).first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("৳80.00").first()).toBeVisible();

  await page.getByRole("tab", { name: "Stock held" }).click();
  await expect(page.getByLabel("Goods held").getByText(name)).toBeVisible();
  await expect(page.getByLabel("Goods held")).toContainText("৳320.00");

  await page.getByRole("tab", { name: "To settle" }).click();
  await page.getByRole("button", { name: "Settle", exact: true }).click();
  await page
    .getByRole("alertdialog")
    .or(page.getByRole("dialog"))
    .getByRole("button", { name: "Settle" })
    .click();
  await expect(page).toHaveURL(/\/purchasing\/consignment\/settlements\/[0-9a-f-]{36}$/, {
    timeout: 120_000,
  });
  await expect(page.getByRole("heading", { name: /^CSG/ })).toBeVisible();
  await expect(page.getByText("৳80.00").first()).toBeVisible();

  // Settled: nothing more to settle; the supplier's statement shows what is now owed.
  await page.goto(`/suppliers/${supplier.id}?tab=statement`);
  await expect(page.getByRole("table").getByText("Consignment sales", { exact: true })).toBeVisible(
    {
      timeout: 60_000,
    },
  );
});
