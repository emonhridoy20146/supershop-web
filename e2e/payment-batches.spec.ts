import { expect, test, type Page } from "@playwright/test";
import { apiOf, productWithStock, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Task 6.E4 on the D-149 API (PAY-08, PAY-09): the owner prepares a batch of two supplier
 * transfers from a company bank account — a normal ৳800 one goes by BEFTN, an urgent ৳500 one by
 * NPSB; a supplier without a bank account is refused by name. Someone else approves it and takes
 * the Dutch-Bangla file; the bank's answer pays one transfer and returns the other, which is
 * voided, and the batch is settled.
 */
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");

async function signInAs(page: Page, username: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Phone number or username").fill(username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).not.toHaveURL(/\/login/, { timeout: 60_000 });
  if (page.url().includes("change-password")) {
    const next = `${password}2`;
    await page.getByLabel(/Temporary password|Current password/).fill(password);
    await page.getByLabel("New password", { exact: true }).fill(next);
    await page.getByLabel(/Repeat/).fill(next);
    await page.getByRole("button", { name: /Change password/ }).click();
    await expect(page).not.toHaveURL(/change-password/, { timeout: 60_000 });
  }
}

test("batch → rails → approved by another → bank file → bank's answer", async ({
  page,
  browser,
}) => {
  requirePassword();
  test.setTimeout(300_000);
  await signIn(page);
  const owner = apiOf(page, () => null);
  const stamp = Date.now().toString(36).toUpperCase();
  const digits = Date.now().toString().slice(-9);
  const supplier = async (name: string, withBank: boolean) =>
    owner.post<{ id: string; name: string }>("/suppliers", {
      id: uuidv7(),
      name,
      accounts: withBank
        ? [
            {
              type: "bank",
              bankName: "Sonali Bank",
              branchName: "Rajshahi",
              accountName: name,
              accountNo: `100${digits}`,
              routingNo: "200811234",
              isDefault: true,
            },
          ]
        : [],
    });
  const acme = await supplier(`E2E Acme ${stamp}`, true);
  const bengal = await supplier(`E2E Bengal ${stamp}`, true);
  const nobank = await supplier(`E2E No Bank ${stamp}`, false);
  // What each is owed: one posted receipt each (20 × ৳40 = ৳800).
  await productWithStock(page, { supplierId: acme.id });
  await productWithStock(page, { supplierId: bengal.id });
  const bank = await owner.post<{ id: string; name: string }>("/cash-accounts", {
    id: uuidv7(),
    type: "bank",
    name: `E2E Batch Bank ${stamp}`,
    branchId: null,
    bankName: "Dutch-Bangla Bank",
    accountNo: `BB-${stamp}`,
    openingBalancePaisa: 10_000_000,
  });

  // PAY-08: three transfers; the one without a bank account is refused by name.
  await page.goto("/purchasing/payment-batches/new");
  await page.getByRole("combobox", { name: /^Bank account/ }).click();
  await page.getByRole("option", { name: new RegExp(bank.name) }).click();
  const pick = async (line: number, name: string) => {
    await page.locator(`#batch-line-${line}-supplier`).click();
    await page.getByPlaceholder("Search…").fill(name);
    await page.getByRole("option", { name: new RegExp(name) }).click();
  };
  await pick(1, acme.name);
  // The amount owed is filled in; a normal transfer of it goes by BEFTN.
  await expect(page.locator("#batch-line-1-amount")).toHaveValue(/800/);
  await expect(page.getByText("By BEFTN")).toBeVisible();
  await page.getByRole("button", { name: "Add a supplier" }).click();
  await pick(2, bengal.name);
  await page.locator("#batch-line-2-amount").fill("500");
  await page
    .getByRole("combobox", { name: /^Urgency/ })
    .nth(2)
    .click();
  await page.getByRole("option", { name: "Urgent", exact: true }).click();
  await expect(page.getByText("By NPSB")).toBeVisible();
  await page.getByRole("button", { name: "Add a supplier" }).click();
  await pick(3, nobank.name);
  await page.locator("#batch-line-3-amount").fill("100");
  await page.getByRole("button", { name: "Prepare batch" }).click();
  await expect(page.getByText(new RegExp(`for ${nobank.name}; add it`))).toBeVisible();
  await page.getByRole("button", { name: "Remove transfer 3" }).click();
  await expect(page.getByRole("region", { name: "By rail" })).toContainText("৳1,300.00");
  await page.getByRole("button", { name: "Prepare batch" }).click();
  await expect(page).toHaveURL(/\/purchasing\/payment-batches\/[0-9a-f-]{36}$/, {
    timeout: 60_000,
  });
  const batchId = page.url().split("/").pop() ?? "";
  await expect(page.getByText("Waiting for approval").first()).toBeVisible();
  // The preparer cannot approve their own batch.
  await expect(page.getByText("Waiting for someone else")).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0);

  // Someone else approves and takes the bank file.
  const batch = await owner.get<{ number: string; branch: { id: string } }>(
    `/payment-batches/${batchId}`,
  );
  const role = await owner.post<{ id: string }>("/roles", {
    id: uuidv7(),
    name: `E2E batch approver ${stamp}`,
    permissions: ["dashboard.view", "supplier_payment.view", "payment_batch.approve"],
  });
  const username = `e2ebatch${stamp.toLowerCase()}`;
  const password = `Kestrel-${Date.now()}!x`;
  await owner.post("/users", {
    id: uuidv7(),
    name: `E2E Batch Approver ${stamp}`,
    username,
    roleIds: [role.id],
    branchIds: [batch.branch.id],
    password,
  });
  const approver = await (await browser.newContext()).newPage();
  await signInAs(approver, username, password);
  await approver.goto(`/purchasing/payment-batches/${batchId}`);
  await approver.getByRole("button", { name: "Approve", exact: true }).click();
  await approver.getByRole("dialog").getByRole("button", { name: "Approve", exact: true }).click();
  await expect(approver.getByText(`${batch.number} approved`)).toBeVisible();
  await approver.getByRole("button", { name: "Bank file" }).click();
  const fileDialog = approver.getByRole("dialog");
  await fileDialog.getByRole("combobox", { name: /^Layout/ }).click();
  await approver.getByRole("option", { name: "Dutch-Bangla Bank corporate upload" }).click();
  const file = approver.waitForEvent("download");
  await fileDialog.getByRole("button", { name: "Download" }).click();
  expect((await file).suggestedFilename()).toMatch(/\.(csv|xlsx)$/);
  await expect(approver.getByText(`${batch.number} sent to the bank`)).toBeVisible();
  await expect(approver.getByText("Sent to the bank").first()).toBeVisible();

  // PAY-09: the bank paid Acme and returned Bengal's transfer.
  await page.reload();
  await expect(page.getByText("Sent to the bank").first()).toBeVisible();
  const lines = await owner.get<{ lines: { reference: string; supplier: { id: string } }[] }>(
    `/payment-batches/${batchId}`,
  );
  const refOf = (id: string) =>
    lines.lines.find((line) => line.supplier.id === id)?.reference ?? "";
  // First the bank confirms Acme's transfer; a return needs its reason.
  await page.getByRole("button", { name: "Record the bank's answer" }).click();
  const answer = page.getByRole("dialog");
  await answer.getByRole("combobox", { name: `Answer for ${refOf(bengal.id)}` }).click();
  await page.getByRole("option", { name: "Returned", exact: true }).click();
  await answer.getByRole("button", { name: "Record answer" }).click();
  await expect(answer.getByText(`Give the bank's reason for ${refOf(bengal.id)}`)).toBeVisible();
  await answer.getByRole("combobox", { name: `Answer for ${refOf(bengal.id)}` }).click();
  await page.getByRole("option", { name: "No answer yet" }).click();
  await answer.getByRole("combobox", { name: `Answer for ${refOf(acme.id)}` }).click();
  await page.getByRole("option", { name: "Paid", exact: true }).click();
  await answer.getByRole("button", { name: "Record answer" }).click();
  await expect(page.getByText("The bank's answer is recorded")).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: acme.name })).toContainText("Paid");
  await expect(page.getByText("Sent to the bank").first()).toBeVisible();

  // Then its return file: Bengal's transfer came back, and a line from another batch is named.
  await page.getByRole("button", { name: "Record the bank's answer" }).click();
  await answer.getByLabel("Return file").setInputFiles({
    name: "returns.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      `reference,status,reason\r\n${refOf(bengal.id)},returned,Account closed\r\nPB-OTHER-1,paid,\r\n`,
    ),
  });
  await answer.getByRole("button", { name: "Upload return file" }).click();
  await expect(page.getByText("Not in this batch: PB-OTHER-1")).toBeVisible();
  await expect(page.getByText("The bank's answer is recorded").first()).toBeVisible();
  await expect(page.getByText("Settled").first()).toBeVisible();
  const bengalRow = page.getByRole("row").filter({ hasText: bengal.name });
  await expect(bengalRow).toContainText("Returned");
  await expect(bengalRow).toContainText("Account closed");
  await expect(page.getByRole("row").filter({ hasText: acme.name })).toContainText("Paid");

  // The register lists it as settled.
  await page.goto("/purchasing/payment-batches");
  await expect(page.getByRole("row").filter({ hasText: batch.number })).toContainText("Settled");
});
