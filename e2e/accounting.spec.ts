import { expect, test, type Page } from "@playwright/test";
import { apiOf, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Phase 4 back office: an expense paid from a bank and reversed (ACC-03), a manual journal
 * entry that must balance and its reversal (ACC-05), and the monthly VAT summary (VAT-04).
 * Runs on both projects; on a phone the header actions sit in the "More actions" menu.
 */
test.beforeAll(requirePassword);

/** Runs a page-header action, from its button or from the "More actions" menu. */
async function headerAction(page: Page, name: string) {
  const button = page.getByRole("button", { name, exact: true });
  if (await button.isVisible()) return button.click();
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name }).click();
}

async function choose(page: Page, field: string, option: string | RegExp) {
  await page.getByRole("combobox", { name: field }).click();
  await page.getByRole("option", { name: option }).first().click();
}

/** A company-wide bank account holding ৳50,000, usable from every branch. */
async function bankAccount(page: Page) {
  const api = apiOf(page, () => null);
  const name = `E2E Bank ${Date.now().toString().slice(-6)}`;
  await api.post("/cash-accounts", {
    id: uuidv7(),
    type: "bank",
    name,
    branchId: null,
    bankName: "Test Bank",
    accountNo: "E2E-0001",
    openingBalancePaisa: 5_000_000,
  });
  return name;
}

test("expense: record from a bank account, then reverse it", async ({ page }) => {
  await signIn(page);
  const bank = await bankAccount(page);
  await page.goto("/expenses/new");
  await choose(page, "Category", "General expenses");
  await page.getByLabel("Amount").fill("123.45");
  await page.getByLabel("Paid to").fill("Stationery shop");
  await choose(page, "Paid from", new RegExp(bank));
  await page.getByRole("button", { name: "Record expense" }).click();

  await expect(page).toHaveURL(/\/expenses\/[0-9a-f-]{36}$/);
  await expect(page.getByText("Posted").first()).toBeVisible();
  await expect(page.getByText("৳123.45").first()).toBeVisible();
  await expect(page.getByText(`${bank} (bank account)`)).toBeVisible();

  await headerAction(page, "Reverse expense");
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/Reason/).fill("Entered by mistake");
  await dialog.getByRole("button", { name: "Reverse expense" }).click();
  await expect(
    page
      .getByRole("alert")
      .or(page.getByText(/went back to/))
      .first(),
  ).toContainText(`went back to ${bank}`);
});

test("journal: a manual entry must balance; it posts and reverses", async ({ page }) => {
  await signIn(page);
  await page.goto("/accounting/journals/new");
  await page.getByLabel("What it is for").fill(`E2E accrual ${Date.now()}`);
  await choose(page, "Line 1 account", /Rent/);
  await page.getByLabel("Debit").first().fill("500");
  await choose(page, "Line 2 account", /Bank accounts/);
  await page.getByLabel("Credit").nth(1).fill("400");
  await page.getByRole("button", { name: "Post entry" }).click();
  await expect(page.getByText("Debits and credits must be equal")).toBeVisible();
  await expect(page.getByText("Out by ৳100.00")).toBeVisible();

  await page.getByLabel("Credit").nth(1).fill("500");
  await expect(page.getByText("Balanced")).toBeVisible();
  await expect(page.getByText("Debits and credits must be equal")).toBeHidden();
  await page.getByRole("button", { name: "Post entry" }).click();
  await expect(page).toHaveURL(/\/accounting\/journals\/[0-9a-f-]{36}$/);
  const original = page.url();
  await expect(page.getByRole("table")).toContainText("৳500.00");

  await headerAction(page, "Reverse entry");
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/Reason/).fill("Wrong month");
  await dialog.getByRole("button", { name: "Reverse entry" }).click();
  await expect(page).not.toHaveURL(original);
  await expect(page.getByText("This entry reverses")).toBeVisible();
  await page.goto(original);
  await expect(page.getByText("A reversing entry took this one out of the books")).toBeVisible();
});

test("VAT summary: output VAT is the sum of its rates less returns", async ({ page }) => {
  await signIn(page);
  const api = apiOf(page, () => null);
  const month = new Date(Date.now() + 6 * 3_600_000).toISOString().slice(0, 7);
  const summary = await api.get<{
    output: {
      sales: { vatPaisa: number }[];
      returns: { vatPaisa: number }[];
      netOutputVatPaisa: number;
    };
  }>(`/vat/summary?month=${month}`);
  const byRate =
    summary.output.sales.reduce((sum, line) => sum + line.vatPaisa, 0) -
    summary.output.returns.reduce((sum, line) => sum + line.vatPaisa, 0);
  expect(byRate).toBe(summary.output.netOutputVatPaisa);

  await page.goto("/vat");
  await expect(page.getByRole("heading", { name: "Output VAT (sales)" })).toBeVisible();
  // Integer paisa written as the screen shows it ("10,792.36"), without float arithmetic.
  const paisaValue = Math.abs(summary.output.netOutputVatPaisa);
  const net = `${new Intl.NumberFormat("en-IN").format(Math.trunc(paisaValue / 100))}.${String(paisaValue % 100).padStart(2, "0")}`;
  await expect(
    page
      .getByRole("table", { name: "Output VAT totals" })
      .getByRole("row", { name: /Output VAT, after returns/ }),
  ).toContainText(net);
});
