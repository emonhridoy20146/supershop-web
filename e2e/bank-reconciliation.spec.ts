import { expect, test } from "@playwright/test";
import { apiOf, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Task 6.21 on API 6.12 (FIN-03): a bank statement is imported from CSV; the transfer the books
 * know is matched automatically, the bank charge they do not is booked from the line, and the
 * statement is reconciled with books and bank agreeing.
 */
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");

/** Today in Dhaka, as the bank prints it (day first). */
function dhakaToday(): { iso: string; printed: string } {
  const iso = new Date(Date.now() + 6 * 3_600_000).toISOString().slice(0, 10);
  const [year, month, day] = iso.split("-");
  return { iso, printed: `${day}/${month}/${year}` };
}

test("import → auto-match → book a charge → reconcile", async ({ page }) => {
  requirePassword();
  test.setTimeout(240_000);
  await signIn(page);
  const me = await apiOf(page, () => null).get<{ branches: { id: string }[] }>("/auth/me");
  const branchId = me.branches[0]?.id ?? null;
  const api = apiOf(page, () => branchId);
  const stamp = Date.now().toString().slice(-6);
  const bank = await api.post<{ id: string; name: string }>("/cash-accounts", {
    id: uuidv7(),
    type: "bank",
    name: `E2E Rec Bank ${stamp}`,
    branchId: null,
    bankName: "Test Bank",
    accountNo: `REC-${stamp}`,
    openingBalancePaisa: 5_000_000,
  });
  const other = await api.post<{ id: string }>("/cash-accounts", {
    id: uuidv7(),
    type: "bank",
    name: `E2E Rec Other ${stamp}`,
    branchId: null,
    bankName: "Test Bank",
    accountNo: `OTH-${stamp}`,
    openingBalancePaisa: 0,
  });
  await api.post("/cash-transfers", {
    id: uuidv7(),
    fromAccountId: bank.id,
    toAccountId: other.id,
    amountPaisa: 200_000,
    reference: `TRF-${stamp}`,
  });

  const today = dhakaToday();
  const csv = [
    "Date,Description,Reference,Debit,Credit,Balance",
    `${today.printed},Transfer to own account,TRF-${stamp},"2,000.00",,"48,000.00"`,
    `${today.printed},Account maintenance charge,,115.00,,"47,885.00"`,
  ].join("\n");

  await page.goto("/cash/bank-statements");
  await page.getByRole("button", { name: "Import statement" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox", { name: /^Bank account/ }).click();
  await page.getByRole("option", { name: bank.name }).click();
  // A file over the 10 MB import limit is refused before it is uploaded (8.4, 06 §7).
  await dialog.locator('input[type="file"]').setInputFiles({
    name: "huge.csv",
    mimeType: "text/csv",
    buffer: Buffer.alloc(10 * 1024 * 1024 + 1, "a"),
  });
  await dialog.getByRole("button", { name: "Import" }).click();
  await expect(
    dialog.getByText("The file is larger than 10 MB. Split it and upload each part."),
  ).toBeVisible();
  await dialog.locator('input[type="file"]').setInputFiles({
    name: "statement.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv),
  });
  await dialog.getByRole("button", { name: "Import" }).click();
  await expect(page).toHaveURL(/\/cash\/bank-statements\/[0-9a-f-]{36}$/, { timeout: 120_000 });
  await expect(page.getByText("2 lines imported")).toBeVisible();

  // The transfer is matched automatically (same amount, its reference).
  await page.getByRole("button", { name: "Match automatically" }).click();
  await page
    .getByRole("alertdialog")
    .or(page.getByRole("dialog"))
    .getByRole("button", { name: "Match" })
    .click();
  await expect(page.getByText("1 line matched")).toBeVisible();

  // The bank charge is booked from its line against an expense account.
  const lines = page.getByRole("list", { name: "Statement lines" });
  await lines
    .getByRole("listitem")
    .filter({ hasText: "Account maintenance charge" })
    .getByRole("button", { name: "Book it" })
    .click();
  const post = page.getByRole("dialog");
  await post.getByRole("combobox", { name: /^Expense account/ }).click();
  await page.getByRole("option").first().click();
  await post.getByRole("button", { name: /^Book/ }).click();
  await expect(page.getByText("Line 2 booked")).toBeVisible();
  await expect(page.getByText("Every line is matched or ignored")).toBeVisible();

  await page.getByRole("tab", { name: "Reconciliation" }).click();
  await expect(page.getByText("Books and bank agree")).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Reconcile", exact: true }).click();
  await page
    .getByRole("alertdialog")
    .or(page.getByRole("dialog"))
    .getByRole("button", { name: "Reconcile" })
    .click();
  await expect(page.getByText("Statement reconciled")).toBeVisible();
  await expect(page.getByText("Reconciled", { exact: true }).first()).toBeVisible();
});
