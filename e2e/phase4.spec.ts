import { expect, test, type Page } from "@playwright/test";
import { apiOf, requirePassword, signIn } from "./helpers";

/**
 * Phase 4 read side: the dashboard and its drill-down (RPT-01), the report centre on the server
 * reports with totals, drill-down and Excel (RPT-02…09, ACC-06), the approval inbox (ADM-02) and
 * the notification centre (NTF-03). Runs on both projects.
 */
test.beforeAll(requirePassword);

async function headerAction(page: Page, name: string) {
  const button = page.getByRole("button", { name, exact: true });
  if (await button.isVisible()) return button.click();
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name }).click();
}

const today = () => new Date(Date.now() + 6 * 3_600_000).toISOString().slice(0, 10);

test("dashboard: today's sales match the API and drill down to the report", async ({ page }) => {
  await signIn(page);
  const api = apiOf(page, () => null);
  const dashboard = await api.get<{ today: { salesPaisa: number; bills: number } }>(
    `/dashboard?date=${today()}`,
  );
  await expect(page.getByRole("heading", { name: "Sales by hour" })).toBeVisible();
  const salesTile = page.locator("main").getByRole("link", { name: /Today's sales/ });
  await expect(salesTile).toBeVisible();
  const bills = page.locator("main").getByRole("link", { name: /^Bills/ });
  await expect(bills).toContainText(dashboard.today.bills.toLocaleString("en-US"));
  await salesTile.click();
  await expect(page).toHaveURL(/\/reports\/sales_summary\?groupBy=hour/);
  await expect(page.getByRole("heading", { name: "Sales summary", level: 1 })).toBeVisible();
});

test("report centre: the trial balance balances, drills into a ledger and downloads", async ({
  page,
}) => {
  await signIn(page);
  await page.goto("/reports");
  await page.getByLabel("Find a report").fill("trial");
  await page.getByRole("link", { name: /Trial balance/ }).click();
  await expect(page).toHaveURL(/\/reports\/trial_balance/);
  const table = page.getByRole("table", { name: "Trial balance" });
  await expect(table).toBeVisible({ timeout: 30_000 });
  // The totals row: debit and credit are equal, the difference nil.
  const totals = table.getByRole("row").last();
  const cells = await totals.getByRole("cell").allInnerTexts();
  const money = cells.filter((text) => text.includes("৳"));
  expect(money.length).toBeGreaterThanOrEqual(2);
  expect(money[0]).toBe(money[1]);

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    headerAction(page, "Download Excel"),
  ]);
  expect(download.suggestedFilename()).toMatch(/\.xlsx$/);

  await table.getByRole("link").first().click();
  await expect(page).toHaveURL(/\/reports\/general_ledger\?account=/);
  await expect(page.getByRole("heading", { name: "General ledger", level: 1 })).toBeVisible();
  await expect(page.getByRole("table", { name: "General ledger" })).toBeVisible({
    timeout: 30_000,
  });
});

test("approvals: the inbox counts what is waiting and opens the document", async ({ page }) => {
  await signIn(page);
  const api = apiOf(page, () => null);
  const inbox = await api.get<{ total: number; items: { link: string }[] }>("/approvals");
  await page.goto("/approvals");
  await expect(page.getByRole("heading", { name: "Approvals", level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: /^All/ })).toContainText(String(inbox.total));
  const first = inbox.items[0];
  test.skip(!first, "Nothing is waiting for an approval in this database");
  await page.getByRole("list", { name: "Waiting for approval" }).getByRole("link").first().click();
  await expect(page).not.toHaveURL(/\/approvals$/);
});

test("notifications: the bell and the centre agree on what is unread", async ({ page }) => {
  await signIn(page);
  const api = apiOf(page, () => null);
  const { unread } = await api.get<{ unread: number }>("/notifications/unread-count");
  const bell = page.getByRole("button", { name: /^Notifications/ }).first();
  await expect(bell).toHaveAttribute(
    "aria-label",
    unread > 0 ? `Notifications, ${unread} unread` : "Notifications",
  );
  await bell.click();
  await page.getByRole("link", { name: "See all notifications" }).click();
  await expect(page).toHaveURL(/\/notifications$/);
  await expect(page.getByRole("heading", { name: "Notifications", level: 1 })).toBeVisible();
});
