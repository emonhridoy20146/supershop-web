import { expect, test, type Page } from "@playwright/test";
import { apiOf, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Task 6.E5 on the D-150 API (FIN-13, FIN-18, FIN-20): a shop lease in a branch of its own is
 * recorded with its present value previewed; a clerk of that branch books its first two months
 * in order; the tax reconciliation shows the rent against the book expense. The landlord's PSR
 * date is set on the supplier form; the quarterly TDS return downloads; advance tax collected by
 * a supplier is recorded, and an adjustment beyond the balance is refused before one within it.
 */
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");

const month = (offset: number) => {
  const now = new Date(Date.now() + 6 * 3_600_000);
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1));
  return date.toISOString().slice(0, 7);
};
const monthName = (period: string) =>
  new Date(`${period}-01T00:00:00Z`).toLocaleString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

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

test("lease → months booked in order → tax reconciliation; PSR; return; advance tax", async ({
  page,
  browser,
}) => {
  requirePassword();
  test.setTimeout(300_000);
  await signIn(page);
  const owner = apiOf(page, () => null);
  const stamp = Date.now().toString(36).toUpperCase();
  const branch = { id: uuidv7(), code: `T${stamp.slice(-3)}`, name: `E2E lease shop ${stamp}` };
  await owner.post("/branches", branch);
  const landlord = await owner.post<{ id: string; name: string }>("/suppliers", {
    id: uuidv7(),
    name: `E2E Landlord ${stamp}`,
    tin: Date.now().toString().slice(-12).padStart(12, "1"),
  });

  // FIN-13: the lease, starting two months ago, previewed before it is saved.
  const first = month(-2);
  const code = `L${stamp.slice(-6)}`;
  await page.goto("/accounting/leases/new");
  await page.locator("#lease-code").fill(code);
  await page.getByRole("combobox", { name: /^Branch/ }).click();
  await page.getByRole("option", { name: `${branch.code} · ${branch.name}` }).click();
  await page.locator("#lease-description").fill("Ground-floor shop, Saheb Bazar");
  await page.locator("#lease-landlord").click();
  await page.getByPlaceholder("Search…").fill(landlord.name);
  await page.getByRole("option", { name: new RegExp(landlord.name) }).click();
  await page.locator("#lease-start").fill(`${first}-01`);
  await page.locator("#lease-term").fill("12");
  await page.locator("#lease-rent").fill("50000");
  await page.locator("#lease-rate").fill("12");
  const preview = page.getByRole("region", { name: "What the lease books" });
  // 12 × ৳50,000 = ৳6,00,000 of rent; its present value at 12 % is less.
  await expect(preview).toContainText("৳6,00,000.00");
  await expect(preview).toContainText("Right-of-use asset and lease liability");
  await page.getByRole("button", { name: "Save lease" }).click();
  await expect(page).toHaveURL(/\/accounting\/leases\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  const leaseUrl = page.url().replace(/^https?:\/\/[^/]+/, "");
  await expect(page.getByRole("table", { name: "Lease schedule" }).getByRole("row")).toHaveCount(
    13,
  );

  // A clerk of that branch books the first two months, in order.
  const role = await owner.post<{ id: string }>("/roles", {
    id: uuidv7(),
    name: `E2E lease clerk ${stamp}`,
    permissions: ["dashboard.view", "asset.view", "asset.manage"],
  });
  const username = `e2elease${stamp.toLowerCase()}`;
  const password = `Osprey-${Date.now()}!x`;
  await owner.post("/users", {
    id: uuidv7(),
    name: `E2E Clerk ${stamp}`,
    username,
    roleIds: [role.id],
    branchIds: [branch.id],
    password,
  });
  const clerk = await (await browser.newContext()).newPage();
  await signInAs(clerk, username, password);
  await clerk.goto(leaseUrl);
  for (const period of [first, month(-1)]) {
    await clerk.getByRole("button", { name: `Book ${monthName(period)}` }).click();
    await clerk.getByRole("dialog").getByRole("button", { name: "Book" }).click();
    await expect(clerk.getByText(`${monthName(period)}: 1 lease booked`)).toBeVisible();
  }
  await expect(clerk.getByRole("tab", { name: "Schedule (2/12)" })).toBeVisible();
  await expect(
    clerk
      .getByRole("table", { name: "Lease schedule" })
      .getByRole("cell", { name: "Booked", exact: true }),
  ).toHaveCount(2);

  // A second lease of the branch with its first month still open is skipped, not booked out of
  // order, when the next month is run for every lease.
  const second = `M${stamp.slice(-6)}`;
  await owner.post("/leases", {
    id: uuidv7(),
    code: second,
    description: "Back store room",
    branchId: branch.id,
    landlordId: landlord.id,
    startOn: `${first}-01`,
    termMonths: 6,
    monthlyRentPaisa: 1_000_000,
    discountRateBp: 1_000,
  });
  await clerk.goto("/accounting/leases");
  await clerk.getByRole("button", { name: "Book a month" }).click();
  const run = clerk.getByRole("dialog");
  await run.locator("#lease-run-month").fill(month(-1));
  await run.getByRole("button", { name: "Book" }).click();
  await expect(clerk.getByText(`${monthName(month(-1))}: 0 leases booked`)).toBeVisible();
  await expect(
    clerk.getByText(`Not booked: ${second} (book ${monthName(first)} first)`),
  ).toBeVisible();

  // The tax reconciliation: rent against depreciation and interest.
  const fiscal = (period: string) => {
    const [year, mm] = period.split("-").map(Number) as [number, number];
    return mm >= 7 ? year : year - 1;
  };
  await page.goto("/accounting/leases/tax");
  const year = fiscal(first);
  await page.getByRole("combobox", { name: /^Tax year/ }).click();
  await page
    .getByRole("option", { name: `${year}–${String((year + 1) % 100).padStart(2, "0")}` })
    .click();
  // The rent of the booked months in that year: ৳50,000 each.
  const inYear = [first, month(-1)].filter((period) => fiscal(period) === year).length;
  await expect(page.getByRole("row").filter({ hasText: code })).toContainText(
    inYear === 2 ? "৳1,00,000.00" : "৳50,000.00",
  );

  // FIN-18: the landlord's PSR date, on the supplier form.
  await page.goto(`/suppliers/${landlord.id}`);
  await page.locator("#supplier-psr").fill(`${month(6)}-30`);
  await page.getByRole("button", { name: "Save supplier" }).click();
  await expect(page.getByText("Supplier saved")).toBeVisible();
  const saved = await owner.get<{ psrValidUntil: string | null }>(`/suppliers/${landlord.id}`);
  expect(saved.psrValidUntil).toBe(`${month(6)}-30`);

  // The quarterly TDS return, on screen and as Excel.
  await page.goto("/accounting/withholding/return");
  await page.getByRole("combobox", { name: /^Return/ }).click();
  await page.getByRole("option", { name: "Tax deducted at source (TDS)" }).click();
  await expect(page.getByRole("region", { name: "Totals" })).toContainText("Withheld");
  const file = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download (Excel)" }).click();
  expect((await file).suggestedFilename()).toMatch(/\.xlsx$/);

  // FIN-20: advance tax the landlord collected, then adjusted against tax within the balance.
  await page.goto("/accounting/advance-tax");
  await page.getByRole("button", { name: "Record advance tax" }).click();
  const record = page.getByRole("dialog");
  await record.locator("#advance-supplier").click();
  await page.getByPlaceholder("Search…").fill(landlord.name);
  await page.getByRole("option", { name: new RegExp(landlord.name) }).click();
  await record.getByRole("combobox", { name: /^Branch/ }).click();
  await page.getByRole("option", { name: `${branch.code} · ${branch.name}` }).click();
  await record.locator("#advance-amount").fill("1500");
  await record.locator("#advance-reference").fill(`INV-${stamp}`);
  await record.getByRole("button", { name: "Record" }).click();
  await expect(page.getByText("Advance tax recorded", { exact: true })).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: `INV-${stamp}` })).toContainText(
    "৳1,500.00",
  );
  const summary = await owner.get<{ balancePaisa: number }>("/advance-tax/summary");
  expect(summary.balancePaisa).toBeGreaterThanOrEqual(150_000);
  await page.getByRole("button", { name: "Adjust against tax" }).click();
  const adjust = page.getByRole("dialog");
  await adjust.locator("#adjust-amount").fill(String(summary.balancePaisa / 100 + 1));
  await adjust.locator("#adjust-reference").fill(`IT-11GA ${stamp}`);
  await adjust.getByRole("button", { name: "Adjust" }).click();
  await expect(adjust.getByText("That is more than the advance tax still to adjust")).toBeVisible();
  await adjust.locator("#adjust-amount").fill("500");
  await adjust.getByRole("button", { name: "Adjust" }).click();
  await expect(page.getByText("Adjustment recorded")).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: `IT-11GA ${stamp}` })).toContainText(
    "-৳500.00",
  );
});
