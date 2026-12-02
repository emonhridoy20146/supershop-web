import { expect, test, type Page } from "@playwright/test";
import { apiOf, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Task 6.20 on API 6.7 (SRM-03, 04, 05): a supplier's trade terms are recorded on its page; a
 * monthly listing fee accrues for last month and is settled with a debit note; a damage claim is
 * raised, accepted for less and settled; both debit notes reach the supplier's statement.
 */
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");

/** The first day of last month and its label as the accrual dialog shows it. */
function lastMonth(): { first: string; label: string } {
  const now = new Date();
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const month = date.toLocaleString("en-GB", { month: "long", timeZone: "UTC" });
  return {
    first: date.toISOString().slice(0, 10),
    label: `${month} ${date.getUTCFullYear()}`,
  };
}

async function choose(page: Page, field: string, option: string | RegExp) {
  await page.getByRole("combobox", { name: field }).click();
  await page.getByRole("option", { name: option, exact: typeof option === "string" }).click();
}

test("trade terms → accrual → debit note; claim → accept → settle", async ({ page }) => {
  requirePassword();
  test.setTimeout(300_000);
  await signIn(page);
  const api = apiOf(page, () => null);
  const supplier = await api.post<{ id: string; name: string }>("/suppliers", {
    id: uuidv7(),
    name: `E2E trade supplier ${Date.now()}`,
  });
  const month = lastMonth();

  // SRM-03: a monthly listing fee and a quarterly volume rebate, on the supplier's page.
  await page.goto(`/suppliers/${supplier.id}`);
  await page.getByRole("tab", { name: "Trade terms" }).click();
  await expect(page.getByText("No trade terms")).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Add term" }).click();
  let dialog = page.getByRole("dialog");
  await choose(page, "Kind", "Listing fee");
  await dialog.getByLabel("Name").fill("Shelf listing");
  await dialog.getByLabel("Applies from").fill(month.first);
  await dialog.getByLabel("Amount").fill("5000");
  await dialog.getByRole("button", { name: "Add term" }).click();
  await expect(page.getByText("Term added")).toBeVisible();
  await expect(page.getByText("৳5,000.00 a month")).toBeVisible();

  await page.getByRole("button", { name: "Add term" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill("Quarterly volume");
  await dialog.getByLabel("Slab 1: rebate (%)").fill("1");
  await dialog.getByRole("button", { name: "Add slab" }).click();
  await dialog.getByLabel("Slab 2: purchases from").fill("100");
  await dialog.getByLabel("Slab 2: rebate (%)").fill("2.5");
  await dialog.getByRole("button", { name: "Add term" }).click();
  await expect(
    page.getByText(/1% from ৳0\.00 · 2\.5% from ৳100\.00 of purchases a quarter/),
  ).toBeVisible();

  // SRM-04: last month accrues the fee (the rebate earned nothing); settle it with a debit note.
  await page.goto("/purchasing/rebates");
  await page.getByRole("button", { name: "Accrue a period" }).click();
  dialog = page.getByRole("dialog");
  await choose(page, "Period", month.label);
  await choose(page, "Supplier", supplier.name);
  await dialog.getByRole("button", { name: "Accrue" }).click();
  await expect(dialog.getByText("1 accrual made")).toBeVisible();
  await expect(dialog.getByText("Shelf listing")).toBeVisible();
  await dialog.getByRole("button", { name: "Done" }).click();

  await choose(page, "Supplier", supplier.name);
  await page.getByText("Shelf listing").first().click();
  dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Amount to settle")).toHaveValue(/^5,?000(\.00)?$/);
  await dialog.getByRole("button", { name: "Raise debit note" }).click();
  await expect(page).toHaveURL(/\/purchasing\/debit-notes\/[0-9a-f-]{36}$/, { timeout: 120_000 });
  await expect(page.getByText("Rebate or fee").first()).toBeVisible();
  await expect(page.getByText("৳5,000.00").first()).toBeVisible();

  // SRM-05: a damage claim, accepted for less than claimed, settled with a debit note.
  await page.goto(`/purchasing/claims/new?supplier=${supplier.id}`);
  await expect(page.getByRole("combobox", { name: "Supplier" })).toContainText(supplier.name, {
    timeout: 60_000,
  });
  await choose(page, "Kind", "Damaged goods");
  await page.getByLabel("Amount claimed").fill("1200");
  await page.getByLabel("What happened").fill("Four cartons crushed in transit");
  await page.getByRole("button", { name: "Raise claim" }).click();
  await expect(page).toHaveURL(/\/purchasing\/claims\/[0-9a-f-]{36}$/, { timeout: 120_000 });
  await expect(page.getByText("Open", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Accept" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Amount accepted").fill("1000");
  await dialog.getByRole("button", { name: "Accept" }).click();
  await expect(page.getByText("Claim accepted")).toBeVisible();
  await page.getByRole("button", { name: "Settle with a debit note" }).click();
  await page
    .getByRole("alertdialog")
    .or(page.getByRole("dialog"))
    .getByRole("button", { name: "Raise debit note" })
    .click();
  await expect(page).toHaveURL(/\/purchasing\/debit-notes\/[0-9a-f-]{36}$/, { timeout: 120_000 });
  await expect(page.getByRole("link", { name: /^Claim / })).toBeVisible();
  await expect(page.getByText("৳1,000.00").first()).toBeVisible();

  // Both reach the supplier's statement as debit notes.
  await page.goto(`/suppliers/${supplier.id}`);
  await page.getByRole("tab", { name: "Statement" }).click();
  await expect(page.getByRole("table").getByText(/^Debit note DBN-/)).toHaveCount(2, {
    timeout: 60_000,
  });
});
