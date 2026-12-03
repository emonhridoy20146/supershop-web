import { expect, test } from "@playwright/test";
import { apiOf, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Task 6.21 on API 6.13 (FIN-05, FIN-06, FIN-11): a department is added as a cost centre; a
 * petty cash float is opened, tea is paid out of it against that department and the float is
 * topped back up; the department's budget for the expense is spread over the year and compared
 * with what was spent.
 */
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");

test("cost centre → petty cash spend and top-up → budget against actual", async ({ page }) => {
  requirePassword();
  test.setTimeout(300_000);
  await signIn(page);
  const me = await apiOf(page, () => null).get<{ branches: { id: string }[] }>("/auth/me");
  const branchId = me.branches[0]?.id ?? null;
  const api = apiOf(page, () => branchId);
  const stamp = Date.now().toString(36).toUpperCase().slice(-6);
  const bank = await api.post<{ id: string; name: string }>("/cash-accounts", {
    id: uuidv7(),
    type: "bank",
    name: `E2E Petty Bank ${stamp}`,
    branchId: null,
    bankName: "Test Bank",
    accountNo: `PC-${stamp}`,
    openingBalancePaisa: 5_000_000,
  });

  // FIN-05: the department, for every branch.
  const code = `CC${stamp}`;
  await page.goto("/accounting/cost-centres");
  await page.getByRole("button", { name: "New cost centre" }).click();
  const centre = page.getByRole("dialog");
  await centre.locator("#centre-code").fill(code);
  await centre.locator("#centre-name").fill(`Fresh ${stamp}`);
  await centre.getByRole("button", { name: "Add cost centre" }).click();
  await expect(page.getByText("Cost centre added")).toBeVisible();
  await expect(page.getByRole("list", { name: "Cost centres" })).toContainText(code);

  // FIN-11: a ৳2,000 float from the bank.
  await page.goto("/cash/petty-cash");
  await page.getByRole("button", { name: "New float" }).click();
  const float = page.getByRole("dialog");
  await float.locator("#float-name").fill(`Petty ${stamp}`);
  await float.locator("#float-imprest").fill("2000");
  await float.getByRole("combobox", { name: /^Funded from/ }).click();
  await page.getByRole("option", { name: new RegExp(bank.name) }).click();
  await float.getByRole("button", { name: "Open float" }).click();
  await expect(page.getByText("Float opened")).toBeVisible();
  await page
    .getByRole("list", { name: "Floats" })
    .getByRole("link", { name: new RegExp(`Petty ${stamp}`) })
    .click();
  await expect(page).toHaveURL(/\/cash\/petty-cash\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: `Petty ${stamp}` })).toBeVisible();

  // ৳150 of tea, charged to the department.
  await page.getByRole("button", { name: "Record a spend" }).click();
  const spend = page.getByRole("dialog");
  await spend.getByRole("combobox", { name: /^Expense account/ }).click();
  const expense = page.getByRole("option").first();
  const accountLabel = (await expense.textContent()) ?? "";
  await expense.click();
  await spend.locator("#entry-description").fill("Tea for the stock count");
  await spend.locator("#entry-amount").fill("150");
  await spend.getByRole("combobox", { name: /^Cost centre/ }).click();
  await page.getByRole("option", { name: new RegExp(code) }).click();
  await spend.getByRole("button", { name: "Record spend" }).click();
  await expect(page.getByText("Spend recorded")).toBeVisible();
  const entries = page.getByRole("table");
  await expect(entries).toContainText("Tea for the stock count");
  await expect(entries).toContainText("−৳150.00");
  await expect(page.getByText(/৳150\.00\s*spent since the last top-up/)).toBeVisible();

  // Topped back up to ৳2,000 from the bank; the amount is filled in for us.
  await page.getByRole("button", { name: "Top up", exact: true }).click();
  const topUp = page.getByRole("dialog");
  await expect(topUp.locator("#entry-amount")).toHaveValue(/150/);
  await topUp.getByRole("combobox", { name: /^From/ }).click();
  await page.getByRole("option", { name: new RegExp(bank.name) }).click();
  await topUp.getByRole("button", { name: "Top up", exact: true }).click();
  await expect(page.getByText("Float topped up")).toBeVisible();
  await expect(entries).toContainText("+৳150.00");
  await expect(page.getByText(/spent since the last top-up/)).toBeHidden();

  // FIN-06: ৳12,000 a year for the account in this department, then what was spent against it.
  await page.goto("/accounting/budgets");
  await page.getByRole("combobox", { name: /^Cost centre/ }).click();
  await page.getByRole("option", { name: new RegExp(code) }).click();
  await page.getByRole("tab", { name: "Budget" }).click();
  await page.getByRole("combobox", { name: "Account to add" }).click();
  await page.getByRole("option", { name: accountLabel, exact: true }).click();
  await page.getByRole("button", { name: "Add account" }).click();
  const accountName = accountLabel.split(" · ").slice(1).join(" · ");
  await page.getByRole("button", { name: `Spread a year's amount over ${accountName}` }).click();
  const spread = page.getByRole("dialog");
  await spread.locator("#spread-total").fill("12000");
  await spread.getByRole("button", { name: "Spread" }).click();
  await expect(page.getByRole("table")).toContainText("৳12,000.00");
  await page.getByRole("button", { name: /^Save 12 changes/ }).click();
  await expect(page.getByText("12 amounts saved")).toBeVisible();

  await page.getByRole("tab", { name: "Against actual" }).click();
  const actual = page.getByRole("list", { name: "Budget against actual" }).getByRole("listitem");
  await expect(actual.filter({ hasText: accountName })).toContainText("৳150.00 of");
  await expect(actual.filter({ hasText: accountName })).toContainText("Better by");
});
