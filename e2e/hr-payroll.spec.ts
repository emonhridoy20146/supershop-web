import { expect, test, type Page } from "@playwright/test";
import { apiOf, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Task 6.22 on API 6.17 (HRM-07, HRM-08, HRM-10, HRM-16): last month's payroll for a branch of
 * its own — a cashier on ৳12,000 basic + ৳6,000 house rent with a ৳1,000 advance recovered at
 * ৳500 a month; a ৳200 uniform deduction is added on the draft; someone else approves it, takes
 * the bank file and records the bank payment. A second worker resigns and is settled.
 */
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");

const iso = (time: number) => new Date(time).toISOString().slice(0, 10);

/** `YYYY-MM` of the month before today (Dhaka). */
function lastMonth(): string {
  const today = iso(Date.now() + 6 * 3_600_000);
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  return month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, "0")}`;
}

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

test("payroll draft → adjustment → approve by another → bank file → paid; settlement", async ({
  page,
  browser,
}) => {
  requirePassword();
  test.setTimeout(300_000);
  await signIn(page);
  const owner = apiOf(page, () => null);
  const stamp = Date.now().toString(36).toUpperCase();
  const code = `P${stamp.slice(-3)}`;
  const branchId = uuidv7();
  await owner.post("/branches", { id: branchId, code, name: `E2E payroll ${stamp}` });
  const api = apiOf(page, () => branchId);
  const period = lastMonth();
  const joinedOn = iso(Date.now() - 400 * 86_400_000);

  const hire = async (name: string) => {
    const employee = await api.post<{ id: string }>("/employees", {
      id: uuidv7(),
      name,
      branchId,
      joinedOn,
      paymentMethod: "bank",
      bankName: "Sonali Bank",
      bankAccountNo: `0123${Date.now().toString().slice(-8)}`,
    });
    await api.post(`/employees/${employee.id}/salary-structures`, {
      id: uuidv7(),
      effectiveFrom: joinedOn,
      components: [
        { component: "basic", amountPaisa: 1_200_000 },
        { component: "house_rent", amountPaisa: 600_000 },
      ],
    });
    // HRM-18: wages go to the bank only with the worker's written consent.
    await api.post(`/employees/${employee.id}/consents`, {
      id: uuidv7(),
      kind: "digital_wage",
      grantedOn: joinedOn,
    });
    return employee;
  };
  const cashier = await hire(`Mitu ${stamp}`);
  const leaver = await hire(`Jamal ${stamp}`);
  const bank = await owner.post<{ id: string; name: string }>("/cash-accounts", {
    id: uuidv7(),
    type: "bank",
    name: `E2E Payroll Bank ${stamp}`,
    branchId: null,
    bankName: "Test Bank",
    accountNo: `PR-${stamp}`,
    openingBalancePaisa: 10_000_000,
  });
  await api.post("/employee-advances", {
    id: uuidv7(),
    employeeId: cashier.id,
    givenOn: `${period}-01`,
    amountPaisa: 100_000,
    monthlyRecoveryPaisa: 50_000,
    cashAccountId: bank.id,
  });

  // HRM-07: the draft for the branch.
  await page.goto("/hr/payroll");
  await page.getByRole("button", { name: "New payroll run" }).click();
  const create = page.getByRole("dialog");
  await create.locator("#run-period").fill(period);
  await create.getByRole("combobox", { name: /^Staff of/ }).click();
  await page.getByRole("option", { name: new RegExp(`^${code} · `) }).click();
  await create.getByRole("button", { name: "Work it out" }).click();
  await expect(page).toHaveURL(/\/hr\/payroll\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  const runId = page.url().split("/").pop() ?? "";
  await expect(page.getByText("Draft").first()).toBeVisible();

  // The cashier's payslip: basic, house rent, the advance recovery; then a uniform deduction.
  await page.getByRole("button", { name: new RegExp(`^Mitu ${stamp}`) }).click();
  const slip = page.getByRole("dialog");
  await expect(slip.getByRole("table", { name: "Earnings" })).toContainText("৳12,000.00");
  await expect(slip.getByRole("table", { name: "Deductions" })).toContainText("৳500.00");
  const before = await api.get<{ payslips: { employee: { id: string }; netPaisa: number }[] }>(
    `/payroll-runs/${runId}`,
  );
  const netBefore =
    before.payslips.find((entry) => entry.employee.id === cashier.id)?.netPaisa ?? 0;
  await slip.getByRole("combobox", { name: /^Kind/ }).click();
  await page.getByRole("option", { name: "Deduct" }).click();
  await slip.locator("#adjust-label").fill("Uniform");
  await slip.locator("#adjust-amount").fill("200");
  await slip.getByRole("button", { name: "Add" }).click();
  await expect(page.getByText("Uniform deducted")).toBeVisible();
  await expect(slip.getByRole("list", { name: "Adjustments" })).toContainText("Uniform");
  const after = await api.get<{ payslips: { employee: { id: string }; netPaisa: number }[] }>(
    `/payroll-runs/${runId}`,
  );
  expect(after.payslips.find((entry) => entry.employee.id === cashier.id)?.netPaisa).toBe(
    netBefore - 20_000,
  );
  await page.keyboard.press("Escape");

  // HRM-08: someone else approves, takes the bank file and pays.
  const role = await owner.post<{ id: string }>("/roles", {
    id: uuidv7(),
    name: `E2E payroll approver ${stamp}`,
    permissions: [
      "dashboard.view",
      "employee.view",
      "salary.view",
      "payroll.view",
      "payroll.approve",
      "cash_account.view",
    ],
  });
  const username = `e2epay${stamp.toLowerCase()}`;
  const password = `Pay-${Date.now()}!x`;
  await owner.post("/users", {
    id: uuidv7(),
    name: `E2E Approver ${stamp}`,
    username,
    roleIds: [role.id],
    branchIds: [branchId],
    password,
  });
  const approver = await (await browser.newContext()).newPage();
  await signInAs(approver, username, password);
  await approver.goto(`/hr/payroll/${runId}`);
  await approver.getByRole("button", { name: "Approve", exact: true }).click();
  await approver.getByRole("dialog").getByRole("button", { name: "Approve", exact: true }).click();
  await expect(approver.getByText(/payroll approved$/)).toBeVisible();
  await expect(approver.getByText("Approved").first()).toBeVisible();
  const file = approver.waitForEvent("download");
  await approver.getByRole("button", { name: "Bank file" }).click();
  expect((await file).suggestedFilename()).toMatch(/\.csv$/);
  await approver.getByRole("button", { name: "Record payment" }).click();
  const pay = approver.getByRole("dialog");
  await pay.getByRole("combobox", { name: /^From/ }).click();
  await approver.getByRole("option", { name: new RegExp(bank.name) }).click();
  await pay.locator("#pay-reference").fill(`BATCH-${stamp}`);
  await pay.getByRole("button", { name: "Record payment" }).click();
  await expect(approver.getByText("Bank transfer salaries recorded as paid")).toBeVisible();
  await expect(approver.getByText("Paid").first()).toBeVisible();

  // HRM-10: the second worker resigns; dues worked out, approved by the approver and paid.
  await page.goto("/hr/settlements");
  await page.getByRole("button", { name: "Settle someone leaving" }).click();
  const settle = page.getByRole("dialog");
  await settle.locator("#settle-employee").click();
  await page.getByPlaceholder("Search…").fill(`Jamal ${stamp}`);
  await page.getByRole("option", { name: new RegExp(`Jamal ${stamp}`) }).click();
  await settle.getByRole("button", { name: "Work out the dues" }).click();
  await expect(page).toHaveURL(/\/hr\/settlements\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  await expect(page.getByRole("heading", { name: `Jamal ${stamp}` })).toBeVisible();
  await expect(page.getByText("Net due").first()).toBeVisible();
  const settlementUrl = page.url().replace(/^https?:\/\/[^/]+/, "");
  await approver.goto(settlementUrl);
  await approver.getByRole("button", { name: "Approve", exact: true }).click();
  await approver.getByRole("dialog").getByRole("button", { name: "Approve", exact: true }).click();
  await expect(approver.getByText("Final settlement approved")).toBeVisible();
  await approver.getByRole("button", { name: "Record payment" }).click();
  const settlePay = approver.getByRole("dialog");
  await settlePay.getByRole("combobox", { name: /^Paid from/ }).click();
  await approver.getByRole("option", { name: new RegExp(bank.name) }).click();
  await settlePay.getByRole("button", { name: "Record payment" }).click();
  await expect(approver.getByText("Final dues paid")).toBeVisible();
  const left = await api.get<{ status: string }>(`/employees/${leaver.id}`);
  expect(left.status).toBe("separated");
});
