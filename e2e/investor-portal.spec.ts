import { expect, test } from "@playwright/test";
import type { InvestorSettlementDto } from "@supershop/shared";
import { apiOf, portalSignIn, requirePassword, signIn, staffUser, uuidv7 } from "./helpers";
import { FIRST_LOAD_MS, LONG_TEST_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * 7.E19 part 3 web (FRN-05, D-222): the owner gives an investor a portal sign-in from the
 * investor's page. The investor signs in with the temporary password and the SMS code, chooses a
 * password, and reads: the account (what they owe the business), their store and its profit and
 * loss, the approved settlement with its statement PDF (not the next month's draft), the charge,
 * and the account statement. The back office is not theirs.
 */
test.skip(({ isMobile }) => isMobile, "Runs once; creates a branch, an investor and users");
test.beforeEach(requirePassword);

/** Dhaka is UTC+6: six hours in milliseconds. */
const DHAKA_OFFSET_MS = 21_600_000;
const DATE_LENGTH = 10;
const PHONE_DIGITS = 8;
const CODE_DIGITS = 6;
const BASE_36 = 36;
const BRANCH_CODE_CHARS = 3;
const MONTHS_BACK = 2;
const INVESTED_PAISA = 80_000_000;
const SHARE_BP = 3500;
const ELECTRICITY_PAISA = 420_000;

const CHECKER_PERMISSIONS = ["investor.view", "investor.settle"];

/** The first day of the month `back` months ago, in Dhaka. */
const monthStart = (back: number) => {
  const now = new Date(Date.now() + DHAKA_OFFSET_MS);
  const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1));
  return first.toISOString().slice(0, DATE_LENGTH);
};
/** The last day of the month `back` months ago, in Dhaka. */
const monthEnd = (back: number) => {
  const day = new Date(`${monthStart(back - 1)}T00:00:00Z`);
  day.setUTCDate(0);
  return day.toISOString().slice(0, DATE_LENGTH);
};

test("an investor signs in to the portal and reads their store, settlement and account", async ({
  page,
  browser,
}) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const api = apiOf(page, () => null);
  const stamp = Date.now().toString(BASE_36).toUpperCase();
  const branch = {
    id: uuidv7(),
    code: `P${stamp.slice(-BRANCH_CODE_CHARS)}`,
    name: `E2E portal shop ${stamp}`,
  };
  await api.post("/branches", branch);
  const investor = { id: uuidv7(), name: `E2E Portal Investor ${stamp}` };
  const phone = `019${String(Date.now()).slice(-PHONE_DIGITS)}`;
  await api.post("/investors", {
    ...investor,
    code: `E2P-${String(Date.now()).slice(-CODE_DIGITS)}`,
    phone,
  });
  const storeId = uuidv7();
  await api.post("/investor-stores", {
    id: storeId,
    investorId: investor.id,
    branchId: branch.id,
    startsOn: monthStart(MONTHS_BACK),
    investedPaisa: INVESTED_PAISA,
    profitShareBp: SHARE_BP,
    agreementRef: `E2E-PORTAL-${stamp}`,
  });
  await api.post("/investor-charges", {
    id: uuidv7(),
    investorStoreId: storeId,
    kind: "electricity",
    chargedOn: monthStart(MONTHS_BACK),
    amountPaisa: ELECTRICITY_PAISA,
    description: `Electricity bill ${stamp}`,
  });
  // The first month is approved by a second person; the next one stays a draft.
  const approvedId = uuidv7();
  await api.post("/investor-settlements", {
    id: approvedId,
    investorStoreId: storeId,
    periodTo: monthEnd(MONTHS_BACK),
    note: null,
  });
  const checker = await staffUser(browser, page, branch.id, {
    roleKey: "e2e-investor-checker-portal",
    permissions: CHECKER_PERMISSIONS,
    label: "Portal checker",
  });
  await apiOf(checker, () => null).post(`/investor-settlements/${approvedId}/approve`, {
    note: null,
  });
  await checker.context().close();
  const approved = await api.get<InvestorSettlementDto>(`/investor-settlements/${approvedId}`);
  const draft = await api.post<InvestorSettlementDto>("/investor-settlements", {
    id: uuidv7(),
    investorStoreId: storeId,
    periodTo: monthEnd(1),
    note: null,
  });

  // The owner gives the investor a sign-in from the investor's page.
  await page.goto(`/franchise/investors/${investor.id}?tab=portal`);
  await page.getByRole("button", { name: "Add user" }).click({ timeout: FIRST_LOAD_MS });
  const add = page.getByRole("dialog");
  await add.getByLabel("Name").fill(investor.name);
  await add.getByLabel("Mobile number").fill(phone);
  await add.getByRole("button", { name: "Add user" }).click();
  const secret = page.getByRole("dialog", { name: "Temporary password" });
  await secret.getByRole("button", { name: "Show password" }).click({ timeout: ROUND_TRIP_MS });
  const temporary = (await secret.getByLabel("Temporary password").textContent()) ?? "";
  expect(temporary.length).toBeGreaterThan(0);
  await page.keyboard.press("Escape");
  await expect(page.getByText("Has not signed in yet")).toBeVisible();

  // The investor signs in, chooses a password and lands on the overview.
  const context = await browser.newContext();
  const portal = await context.newPage();
  await portal.goto("/investor");
  await expect(portal).toHaveURL((url) => url.pathname === "/investor/login", {
    timeout: FIRST_LOAD_MS,
  });
  await portalSignIn(portal, phone, temporary);
  await portal.waitForURL((url) => url.pathname === "/investor/change-password", {
    timeout: FIRST_LOAD_MS,
  });
  // Nothing of the name or phone: the password rule refuses a password containing them.
  const chosen = "Teal-Harbour-Lamp-7!";
  await portal.getByLabel("Temporary password").fill(temporary);
  await portal.getByLabel("New password", { exact: true }).fill(chosen);
  await portal.getByLabel("Repeat the new password").fill(chosen);
  await portal.getByRole("button", { name: "Change password" }).click();
  await portal.waitForURL((url) => url.pathname === "/investor", { timeout: FIRST_LOAD_MS });
  await expect(portal.getByText(`${investor.name}`, { exact: true }).first()).toBeVisible();
  await expect(portal.getByText("You owe the business")).toBeVisible({ timeout: FIRST_LOAD_MS });
  await expect(portal.getByRole("link", { name: approved.number })).toBeVisible();
  await expect(portal.getByText(draft.number)).toHaveCount(0);

  // Their store's profit and loss.
  await portal
    .getByRole("region", { name: "Your stores" })
    .getByRole("link", { name: branch.name })
    .click();
  await expect(
    portal.getByRole("heading", { name: `Profit and loss: ${branch.name}` }),
  ).toBeVisible({ timeout: FIRST_LOAD_MS });
  await expect(portal.getByText("Your share", { exact: true }).first()).toBeVisible();

  // The approved settlement, its statement, and never the draft.
  await portal.getByRole("link", { name: "Settlements" }).click();
  await expect(portal.getByRole("heading", { name: "Settlements" })).toBeVisible();
  await expect(portal.getByText(approved.number).first()).toBeVisible({ timeout: FIRST_LOAD_MS });
  await expect(portal.getByText(draft.number)).toHaveCount(0);
  await portal.getByRole("link", { name: approved.number }).first().click();
  await expect(portal.getByRole("heading", { name: `Settlement ${approved.number}` })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(portal.getByText("You pay the business").first()).toBeVisible();
  await expect(portal.getByText(`Electricity bill ${stamp}`)).toBeVisible();
  await expect(portal.getByText("Not paid yet")).toBeVisible();
  const download = portal.waitForEvent("download");
  await portal.getByRole("button", { name: "Statement PDF" }).click();
  expect((await download).suggestedFilename()).toContain(approved.number);

  // The charge and the account.
  await portal.getByRole("link", { name: "Charges" }).click();
  await expect(portal.getByText(`Electricity bill ${stamp}`).first()).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await portal.getByRole("link", { name: "Account", exact: true }).click();
  await expect(portal.getByRole("heading", { name: "Account statement" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(portal.getByText(`Electricity bill ${stamp}`).first()).toBeVisible();

  // The back office is not theirs.
  await portal.goto("/dashboard");
  await portal.waitForURL((url) => url.pathname === "/investor", { timeout: FIRST_LOAD_MS });

  // The owner sees that they signed in.
  await page.reload();
  await expect(page.getByText("Has not signed in yet")).toHaveCount(0, {
    timeout: FIRST_LOAD_MS,
  });
  await context.close();
});
