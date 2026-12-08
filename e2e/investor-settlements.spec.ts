import { expect, test, type Page } from "@playwright/test";
import type { InvestorSettlementDto } from "@supershop/shared";
import { apiOf, requirePassword, signIn, staffUser, uuidv7 } from "./helpers";
import { FIRST_LOAD_MS, LONG_TEST_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * 7.E19 part 2 web (FRN-03, D-221): an investor store charged for electricity is settled. The
 * owner drafts the first month from the store's page and cannot approve their own draft; a second
 * person with the right to settle approves it, which settles the charge, and records the receipt
 * of what the investor owes into a company bank account. The next month is drafted from the
 * settlements list and cancelled with a reason; the store's tab lists both.
 */
test.skip(({ isMobile }) => isMobile, "Runs once; creates a branch, an investor and a user");
test.beforeEach(requirePassword);

/** Dhaka is UTC+6: six hours in milliseconds. */
const DHAKA_OFFSET_MS = 21_600_000;
const MONTH_LENGTH = 7;
const DATE_LENGTH = 10;
const PHONE_DIGITS = 8;
const CODE_DIGITS = 6;
const BASE_36 = 36;
const BRANCH_CODE_CHARS = 3;
const MONTHS_BACK = 2;
const INVESTED_PAISA = 100_000_000;
const SHARE_BP = 4000;
const ELECTRICITY_PAISA = 650_000;

const CHECKER_PERMISSIONS = ["investor.view", "investor.settle", "cash_account.view"];

/** The first day of the month `back` months ago, in Dhaka. */
const monthStart = (back: number) => {
  const now = new Date(Date.now() + DHAKA_OFFSET_MS);
  const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1));
  return first.toISOString().slice(0, DATE_LENGTH);
};
/** The last day of the month `back` months ago, in Dhaka. */
const monthEnd = (back: number) => {
  const start = monthStart(back - 1);
  const day = new Date(`${start}T00:00:00Z`);
  day.setUTCDate(0);
  return day.toISOString().slice(0, DATE_LENGTH);
};

const SETTLEMENTS = "/franchise/settlements/";

/** Waits for a settlement's page other than `not`, and gives its id. */
async function openedSettlement(page: Page, not = "") {
  await page.waitForURL(
    (url) => url.pathname.startsWith(SETTLEMENTS) && url.pathname !== `${SETTLEMENTS}${not}`,
    { timeout: ROUND_TRIP_MS },
  );
  return new URL(page.url()).pathname.slice(SETTLEMENTS.length);
}

async function headerAction(page: Page, name: string) {
  const button = page.getByRole("button", { name, exact: true });
  const more = page.getByRole("button", { name: "More actions" });
  await expect(button.or(more).first()).toBeVisible();
  if (await button.isVisible()) return button.click();
  await more.click();
  await page.getByRole("menuitem", { name }).click();
}

test("a store's month is drafted, approved by a second person, received and cancelled", async ({
  page,
  browser,
}) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const api = apiOf(page, () => null);
  const stamp = Date.now().toString(BASE_36).toUpperCase();
  const branch = {
    id: uuidv7(),
    code: `S${stamp.slice(-BRANCH_CODE_CHARS)}`,
    name: `E2E settled shop ${stamp}`,
  };
  await api.post("/branches", branch);
  const investor = { id: uuidv7(), name: `E2E Settled Investor ${stamp}` };
  await api.post("/investors", {
    ...investor,
    code: `E2S-${String(Date.now()).slice(-CODE_DIGITS)}`,
    phone: `018${String(Date.now()).slice(-PHONE_DIGITS)}`,
  });
  const storeId = uuidv7();
  await api.post("/investor-stores", {
    id: storeId,
    investorId: investor.id,
    branchId: branch.id,
    startsOn: monthStart(MONTHS_BACK),
    investedPaisa: INVESTED_PAISA,
    profitShareBp: SHARE_BP,
    agreementRef: `E2E-SETTLE-${stamp}`,
  });
  const chargeId = uuidv7();
  await api.post("/investor-charges", {
    id: chargeId,
    investorStoreId: storeId,
    kind: "electricity",
    chargedOn: monthStart(MONTHS_BACK),
    amountPaisa: ELECTRICITY_PAISA,
    description: `Electricity ${monthStart(MONTHS_BACK).slice(0, MONTH_LENGTH)}`,
  });
  const bank = `E2E investor bank ${stamp}`;
  await api.post("/cash-accounts", {
    id: uuidv7(),
    type: "bank",
    name: bank,
    branchId: null,
    bankName: "City Bank",
  });

  // The owner drafts the first month from the store's page.
  await page.goto(`/franchise/stores/${storeId}`);
  await expect(page.getByRole("heading", { name: `${branch.name}: ${investor.name}` })).toBeVisible(
    { timeout: FIRST_LOAD_MS },
  );
  await headerAction(page, "Draft a settlement");
  const draft = page.getByRole("dialog");
  await expect(draft.getByText(`${branch.name} · ${investor.name}: from`)).toBeVisible();
  await draft.locator("#settle-to").fill(monthEnd(MONTHS_BACK));
  await draft.getByRole("button", { name: "Draft the settlement" }).click();
  const firstId = await openedSettlement(page);
  const first = await api.get<InvestorSettlementDto>(`/investor-settlements/${firstId}`);
  await expect(page.getByRole("heading", { name: `Settlement ${first.number}` })).toBeVisible();
  await expect(page.getByText("Draft", { exact: true })).toBeVisible();
  await expect(
    page.getByText("You drafted it, so another person with the right to settle approves it."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve", exact: true })).toHaveCount(0);
  const calculation = page.getByRole("table", { name: "Calculation" });
  await expect(
    calculation.getByRole("row").filter({ hasText: "Charges to the investor" }),
  ).toContainText("6,500.00");
  await expect(page.getByText("The investor pays us").first()).toBeVisible();
  await page.getByRole("tab", { name: "Charges (1)" }).click();
  await expect(page.getByRole("link", { name: "Electricity" })).toBeVisible();

  // A second person approves it and records the receipt.
  const checker = await staffUser(browser, page, branch.id, {
    roleKey: "e2e-investor-checker",
    permissions: CHECKER_PERMISSIONS,
    label: "Settler",
  });
  await checker.goto(`/franchise/settlements/${firstId}`);
  await checker.getByRole("button", { name: "Approve", exact: true }).click({
    timeout: FIRST_LOAD_MS,
  });
  const approve = checker.getByRole("dialog");
  await approve.locator("#approve-note").fill("Checked against the electricity bill");
  await approve.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(checker.getByText("Approved, to pay", { exact: true })).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  await checker.getByRole("button", { name: "Record receipt" }).click();
  const receipt = checker.getByRole("dialog");
  await receipt.getByRole("combobox", { name: "Received into" }).click();
  await checker.getByRole("option", { name: bank }).click();
  await receipt.locator("#pay-reference").fill(`TRX-${stamp}`);
  await receipt.getByRole("button", { name: "Record receipt" }).click();
  await expect(checker.getByText("Settled", { exact: true })).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  await checker.getByRole("tab", { name: "Payment" }).click();
  await expect(checker.getByText("Received from the investor")).toBeVisible();
  await expect(checker.getByText(`TRX-${stamp}`)).toBeVisible();
  await checker.context().close();

  // The charge is settled and links to its settlement.
  await page.goto(`/franchise/charges/${chargeId}`);
  await page.getByRole("link", { name: "Open the settlement" }).click({ timeout: FIRST_LOAD_MS });
  await page.waitForURL((url) => url.pathname === `${SETTLEMENTS}${firstId}`);

  // The next month is drafted from the list, then cancelled.
  await page.goto("/franchise/settlements");
  await page.getByRole("button", { name: "Draft a settlement" }).click({ timeout: FIRST_LOAD_MS });
  const next = page.getByRole("dialog");
  await next.getByRole("combobox", { name: "Investor store" }).click();
  await page.getByRole("option", { name: branch.name }).click();
  await expect(next.locator("#settle-to")).toHaveValue(monthEnd(1));
  await next.getByRole("button", { name: "Draft the settlement" }).click();
  const secondId = await openedSettlement(page);
  const second = await api.get<InvestorSettlementDto>(`/investor-settlements/${secondId}`);
  await expect(page.getByRole("heading", { name: `Settlement ${second.number}` })).toBeVisible();
  await headerAction(page, "Cancel the settlement");
  const cancel = page.getByRole("dialog");
  await cancel.locator("#cancel-reason").fill("Waiting for the sales audit");
  await cancel.getByRole("button", { name: "Cancel the settlement" }).click();
  await expect(page.getByText("Cancelled", { exact: true })).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });

  // The store's tab lists both.
  await page.goto(`/franchise/stores/${storeId}`);
  await page.getByRole("tab", { name: "Settlements" }).click({ timeout: FIRST_LOAD_MS });
  const table = page.getByRole("table", { name: "Settlements" });
  await expect(table.getByRole("row").filter({ hasText: first.number })).toContainText("Settled");
  await expect(table.getByRole("row").filter({ hasText: second.number })).toContainText(
    "Cancelled",
  );
});
