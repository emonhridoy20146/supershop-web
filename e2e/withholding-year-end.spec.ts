import { expect, test } from "@playwright/test";
import { apiOf, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Task 6.21 on API 6.14 (FIN-08, FIN-10, FIN-12, INT-08): a VDS rule for one transporter; a
 * ৳10,000 bank payment to it withholds ৳1,000 with a certificate and pays ৳9,000; the VDS is
 * deposited under a challan; the year-end screen lists the fiscal years; the auditor workbook and
 * the Tally vouchers download. No year is closed: that would lock the shared dev books.
 */
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");

test("VDS rule → payment withholds → certificate → deposit; year-end; exports", async ({
  page,
}) => {
  requirePassword();
  test.setTimeout(300_000);
  await signIn(page);
  const me = await apiOf(page, () => null).get<{ branches: { id: string }[] }>("/auth/me");
  const branchId = me.branches[0]?.id ?? null;
  const api = apiOf(page, () => branchId);
  const stamp = Date.now().toString(36).toUpperCase().slice(-6);

  // Withholding is switched on for the test and put back as it was afterwards.
  const settings = await api.get<{ key: string; value: unknown }[]>("/settings");
  const before = settings.find((setting) => setting.key === "purchasing.withholdingEnabled");
  await api.put("/settings/purchasing.withholdingEnabled", { value: true });
  try {
    const supplier = await api.post<{ id: string; name: string }>("/suppliers", {
      id: uuidv7(),
      name: `E2E Transport ${stamp}`,
      bin: `00${Date.now().toString().slice(-7)}`,
    });
    const bank = await api.post<{ id: string; name: string }>("/cash-accounts", {
      id: uuidv7(),
      type: "bank",
      name: `E2E VDS Bank ${stamp}`,
      branchId: null,
      bankName: "Test Bank",
      accountNo: `VDS-${stamp}`,
      openingBalancePaisa: 10_000_000,
    });

    // FIN-08: VDS at 10% on this transporter only.
    await page.goto("/accounting/withholding/rules");
    await page.getByRole("button", { name: "New rule" }).click();
    const form = page.getByRole("dialog");
    await form.locator("#rule-name").fill(`VDS on transport ${stamp}`);
    await form.locator("#rule-rate").fill("10");
    await form.locator("#rule-higher").fill("15");
    await form.getByRole("combobox", { name: /^Applies to/ }).click();
    await page.getByRole("option", { name: "Chosen suppliers" }).click();
    await form.locator("#rule-supplier").click();
    await page.getByPlaceholder("Search…").fill(`E2E Transport ${stamp}`);
    await page.getByRole("option", { name: supplier.name }).click();
    await expect(form.getByRole("list", { name: "Chosen suppliers" })).toContainText(supplier.name);
    await form.locator("#rule-service").fill("Transport service");
    await form.getByRole("button", { name: "Add rule" }).click();
    await expect(page.getByText("Rule added")).toBeVisible();
    const rule = page
      .getByRole("list", { name: "Withholding rules" })
      .getByRole("listitem")
      .filter({ hasText: `VDS on transport ${stamp}` });
    await expect(rule).toContainText(`${supplier.name} · Transport service`);
    await expect(rule).toContainText("10%");

    // A ৳10,000 bank transfer: ৳1,000 withheld, ৳9,000 paid out.
    await page.goto(`/purchasing/payments/new?supplier=${supplier.id}`);
    await page.locator("#pay-amount").fill("10000");
    await page.getByRole("combobox", { name: /^Paid by/ }).click();
    await page.getByRole("option", { name: "Bank transfer" }).click();
    await page.getByRole("combobox", { name: /^From/ }).click();
    await page.getByRole("option", { name: new RegExp(bank.name) }).click();
    await page.locator("#pay-reference").fill(`TRX-${stamp}`);
    await expect(page.getByRole("combobox", { name: /^VAT deducted at source/ })).toContainText(
      `VDS on transport ${stamp}`,
    );
    await expect(page.getByText(/10% · ৳1,000\.00/)).toBeVisible();
    await expect(page.getByText(/paid out ৳9,000\.00/)).toBeVisible();
    await page.getByRole("button", { name: "Record payment" }).click();
    await expect(page).toHaveURL(/\/purchasing\/payments\/[0-9a-f-]{36}$/, { timeout: 60_000 });
    await expect(page.getByText("Withheld:")).toBeVisible();
    await expect(page.getByText(/Paid out:\s*৳9,000\.00/)).toBeVisible();
    await page.getByRole("tab", { name: "Withheld" }).click();
    const withheld = page.getByRole("list", { name: "Withheld" }).getByRole("listitem");
    await expect(withheld).toContainText("৳1,000.00");
    await expect(withheld).toContainText(/VDS-?\S+/);
    const download = page.waitForEvent("download");
    await withheld.getByRole("button", { name: /^Download certificate/ }).click();
    expect((await download).suggestedFilename()).toMatch(/\.pdf$/);

    // FIN-18: deposited under a challan from the bank.
    await page.goto("/accounting/withholding");
    await page.getByRole("button", { name: "Record a deposit" }).click();
    const deposit = page.getByRole("dialog");
    const ours = deposit
      .getByRole("list", { name: "Waiting to be deposited" })
      .getByRole("listitem")
      .filter({ hasText: supplier.name });
    await expect(ours).toContainText("৳1,000.00");
    await deposit.locator("#deposit-challan").fill(`CH-${stamp}`);
    await deposit.getByRole("combobox", { name: /^Paid from/ }).click();
    await page.getByRole("option", { name: new RegExp(bank.name) }).click();
    await deposit.getByRole("button", { name: "Record deposit" }).click();
    await expect(page.getByText(new RegExp(`deposited under challan CH-${stamp}`))).toBeVisible();
    await page
      .getByRole("table")
      .getByRole("row")
      .filter({ hasText: supplier.name })
      .first()
      .click();
    await expect(page).toHaveURL(/\/accounting\/withholding\/[0-9a-f-]{36}$/);
    await expect(page.getByText(/Deposited \d/).first()).toBeVisible();
    await expect(page.getByText(`CH-${stamp}`, { exact: true })).toBeVisible();

    // FIN-10: the years and their state (read only).
    await page.goto("/accounting/year-end");
    await expect(
      page.getByRole("list", { name: "Fiscal years" }).getByRole("listitem").first(),
    ).toContainText(/FY \d{4}-\d{2}/);

    // FIN-12 / INT-08: the auditor workbook and the Tally vouchers.
    await page.goto("/accounting/exports");
    const workbook = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download workbook" }).click();
    expect((await workbook).suggestedFilename()).toMatch(/\.xlsx$/);
    const vouchers = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download vouchers" }).click();
    expect((await vouchers).suggestedFilename()).toMatch(/\.xml$/);
  } finally {
    // Back to what it was (a global value; the API removes only branch overrides).
    await api.put("/settings/purchasing.withholdingEnabled", { value: before?.value ?? false });
  }
});
