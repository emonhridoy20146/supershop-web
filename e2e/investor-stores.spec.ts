import { expect, test, type Page } from "@playwright/test";
import type { InvestorDto, InvestorStoreDto } from "@supershop/shared";
import { apiOf, requirePassword, signIn, uuidv7 } from "./helpers";
import { FIRST_LOAD_MS, LONG_TEST_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * 7.E19 part 1 web (FRN-01, 02, 04, D-220): an investor is added; an agreement for a store of
 * its own is signed (a second one for the same days is refused); the store's profit and loss
 * shows by month and in the full report; the investor is charged for electricity, the charge is
 * cancelled with a reason, then charged for maintenance from the charges list; the account
 * statement shows each entry and what the investor owes; the agreement cannot end before the
 * last charge, and ends on it.
 */
test.skip(({ isMobile }) => isMobile, "Runs once; creates a branch and an investor");
test.beforeEach(requirePassword);

/** Dhaka is UTC+6: six hours in milliseconds. */
const DHAKA_OFFSET_MS = 21_600_000;
const DATE_LENGTH = 10;
const MONTH_LENGTH = 7;
const PHONE_DIGITS = 8;
const CODE_DIGITS = 6;
const BASE_36 = 36;
const BRANCH_CODE_CHARS = 3;
const MS_PER_DAY = 86_400_000;
/** The header row and last month and this month. */
const MONTH_TABLE_ROWS = 3;
const INVESTED_PAISA = 150_000_000;
const SHARE_BP = 3750;
const RENT_PAISA = 3_000_000;
const ELECTRICITY_PAISA = 450_000;
const MAINTENANCE_PAISA = 120_000;

const dhakaNow = () => new Date(Date.now() + DHAKA_OFFSET_MS);
const dhakaToday = () => dhakaNow().toISOString().slice(0, DATE_LENGTH);
/** The first day of last month, in Dhaka. */
const lastMonthStart = () => {
  const now = dhakaNow();
  const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  return `${first.toISOString().slice(0, MONTH_LENGTH)}-01`;
};
const dayBefore = (day: string) =>
  new Date(Date.parse(`${day}T00:00:00Z`) - MS_PER_DAY).toISOString().slice(0, DATE_LENGTH);

async function headerAction(page: Page, name: string) {
  const button = page.getByRole("button", { name, exact: true });
  const more = page.getByRole("button", { name: "More actions" });
  await expect(button.or(more).first()).toBeVisible();
  if (await button.isVisible()) return button.click();
  await more.click();
  await page.getByRole("menuitem", { name }).click();
}

async function choose(page: Page, label: string, option: string) {
  await page.getByRole("combobox", { name: label, exact: true }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

async function signAgreement(page: Page, branchName: string, reference: string) {
  await choose(page, "Store", branchName);
  await page.locator("#agreement-starts").fill(lastMonthStart());
  await page.locator("#agreement-invested").fill("1500000");
  await page.locator("#agreement-rent").fill("30000");
  await page.locator("#agreement-reference").fill(reference);
}

test("an investor signs for a store, is charged, and reads the account", async ({ page }) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const api = apiOf(page, () => null);
  const stamp = Date.now().toString(BASE_36).toUpperCase();
  // A code after "MN" (Main branch): branch lists sort by code, and other specs take the first.
  const branch = {
    id: uuidv7(),
    code: `Q${stamp.slice(-BRANCH_CODE_CHARS)}`,
    name: `E2E investor shop ${stamp}`,
  };
  await api.post("/branches", branch);
  const code = `E2E-${String(Date.now()).slice(-CODE_DIGITS)}`;
  const name = `E2E Investor ${stamp}`;
  const phone = `017${String(Date.now()).slice(-PHONE_DIGITS)}`;
  const today = dhakaToday();

  // FRN-01: the investor, with code, name and phone asked for.
  await page.goto("/franchise/investors");
  await expect(page.getByRole("heading", { name: "Investors", exact: true })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByRole("link", { name: "Add an investor" }).first().click();
  await page.locator("#investor-bank").fill("Sonali Bank");
  await page.getByRole("button", { name: "Add the investor" }).click();
  await expect(page.getByText("Give the investor a code, e.g. INV-001")).toBeVisible();
  await expect(page.getByText("Enter the investor's name")).toBeVisible();
  await page.locator("#investor-code").fill(code);
  await page.locator("#investor-name").fill(name);
  await page.locator("#investor-phone").fill(phone);
  await page.getByRole("button", { name: "Add the investor" }).click();
  // https://regex101.com/?regex=%2Ffranchise%2Finvestors%2F%5B0-9a-f-%5D%7B36%7D%24&testString=%2Ffranchise%2Finvestors%2F019a0000-0000-7000-8000-000000000001
  // "/franchise/investors/019a…0001" matches; "/franchise/investors/new" does not.
  await expect(page).toHaveURL(/\/franchise\/investors\/[0-9a-f-]{36}$/, {
    timeout: ROUND_TRIP_MS,
  });
  const investorId = new URL(page.url()).pathname.split("/").pop() ?? "";
  await expect(page.getByRole("heading", { name })).toBeVisible();
  await expect(page.getByText("Settled up").first()).toBeVisible();

  // The agreement, from the investor's page: the investor is filled in; the share is checked.
  await headerAction(page, "Sign a store agreement");
  await expect(page.getByRole("heading", { name: "Sign a store agreement" })).toBeVisible();
  await expect(page.locator("#agreement-investor")).toContainText(code);
  await signAgreement(page, branch.name, `AGR-${stamp}`);
  await page.locator("#agreement-share").fill("0");
  await page.getByRole("button", { name: "Sign the agreement" }).click();
  await expect(
    page.getByText("Enter a percentage above 0 and up to 100, e.g. 40 or 37.5"),
  ).toBeVisible();
  await page.locator("#agreement-share").fill("37.5");
  await page.getByRole("button", { name: "Sign the agreement" }).click();
  // https://regex101.com/?regex=%2Ffranchise%2Fstores%2F%5B0-9a-f-%5D%7B36%7D%24&testString=%2Ffranchise%2Fstores%2F019a0000-0000-7000-8000-000000000001
  // "/franchise/stores/019a…0001" matches; "/franchise/stores/new" does not.
  await expect(page).toHaveURL(/\/franchise\/stores\/[0-9a-f-]{36}$/, {
    timeout: ROUND_TRIP_MS,
  });
  const storeId = new URL(page.url()).pathname.split("/").pop() ?? "";
  const storePage = `/franchise/stores/${storeId}`;
  await expect(page.getByText("37.5% of gross profit")).toBeVisible();
  await expect(page.getByText("In force").first()).toBeVisible();
  const signed = await api.get<InvestorStoreDto>(`/investor-stores/${storeId}`);
  expect(signed).toMatchObject({
    startsOn: lastMonthStart(),
    endsOn: null,
    investedPaisa: INVESTED_PAISA,
    profitShareBp: SHARE_BP,
    monthlyRentPaisa: RENT_PAISA,
  });

  // A second agreement for the same store and days is refused, with the reason.
  await page.goto(`/franchise/stores/new?investorId=${investorId}`);
  await expect(page.locator("#agreement-investor")).toContainText(code, {
    timeout: FIRST_LOAD_MS,
  });
  await signAgreement(page, branch.name, `AGR-${stamp}-2`);
  await page.locator("#agreement-share").fill("40");
  await page.getByRole("button", { name: "Sign the agreement" }).click();
  await expect(
    page.getByText("This branch already has an investor agreement for those dates"),
  ).toBeVisible({ timeout: ROUND_TRIP_MS });

  // FRN-02: the profit and loss by month on the store's page, and the full report.
  await page.goto(storePage);
  const months = page.getByRole("table", { name: "By month" });
  await expect(months).toBeVisible({ timeout: FIRST_LOAD_MS });
  await expect(months.getByRole("row")).toHaveCount(MONTH_TABLE_ROWS);
  await page.getByRole("link", { name: "Other dates, CSV and print" }).click();
  await expect(page.getByRole("heading", { name: `Profit and loss: ${branch.name}` })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(page.getByText("Investor's share").first()).toBeVisible();
  await expect(page.getByText("37.5% of gross profit")).toBeVisible();

  // FRN-04: electricity charged from the store's page, then cancelled with a reason.
  await page.goto(storePage);
  await headerAction(page, "Charge the investor");
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Charge", exact: true }).click();
  await expect(dialog.getByText("Enter the amount")).toBeVisible();
  await dialog.locator("#charge-amount").fill("4500");
  await dialog.locator("#charge-description").fill("DESCO bill, November");
  await dialog.getByRole("button", { name: "Charge", exact: true }).click();
  // https://regex101.com/?regex=%2Ffranchise%2Fcharges%2F%5B0-9a-f-%5D%7B36%7D%24&testString=%2Ffranchise%2Fcharges%2F019a0000-0000-7000-8000-000000000001
  // "/franchise/charges/019a…0001" matches; "/franchise/charges" does not.
  await expect(page).toHaveURL(/\/franchise\/charges\/[0-9a-f-]{36}$/, {
    timeout: ROUND_TRIP_MS,
  });
  await expect(
    page.getByRole("heading", { name: "Electricity: DESCO bill, November" }),
  ).toBeVisible();
  await expect(page.getByText("Not settled").first()).toBeVisible();
  const charged = await api.get<InvestorDto>(`/investors/${investorId}`);
  expect(charged.balancePaisa).toBe(-ELECTRICITY_PAISA);

  await headerAction(page, "Cancel the charge");
  await dialog.getByRole("button", { name: "Cancel the charge" }).click();
  await expect(dialog.getByText("Say why it is cancelled")).toBeVisible();
  await dialog.locator("#void-reason").fill("Entered against the wrong month");
  await dialog.getByRole("button", { name: "Cancel the charge" }).click();
  await expect(dialog).toBeHidden({ timeout: ROUND_TRIP_MS });
  await expect(page.getByText("Cancelled").first()).toBeVisible();
  await expect(
    page.getByText("Entered against the wrong month The investor was credited back."),
  ).toBeVisible();

  // Maintenance, charged from the charges list where the store is chosen.
  await page.goto("/franchise/charges");
  await expect(page.getByRole("heading", { name: "Charges to investors" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByRole("button", { name: "Charge an investor" }).first().click();
  await dialog.getByRole("combobox", { name: "Investor store" }).click();
  await page.getByRole("option", { name: `${branch.name} · ${name} (In force)` }).click();
  await choose(page, "Kind", "Maintenance");
  await dialog.locator("#charge-amount").fill("1200");
  await dialog.locator("#charge-description").fill("Generator service");
  await dialog.getByRole("button", { name: "Charge", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Maintenance: Generator service" })).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });

  // The account statement: three entries, and what the investor owes now.
  await page.goto(`/franchise/investors/${investorId}/statement`);
  await expect(page.getByRole("heading", { name: `Account statement: ${name}` })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  const entries = page.getByRole("table").first();
  await expect(entries.getByText("Charge cancelled")).toBeVisible();
  await expect(entries.getByText("Generator service")).toBeVisible();
  await expect(page.getByText("Owes us").first()).toBeVisible();
  const owing = await api.get<InvestorDto>(`/investors/${investorId}`);
  expect(owing.balancePaisa).toBe(-MAINTENANCE_PAISA);

  // The agreement cannot end before its last charge; it ends on that day.
  await page.goto(storePage);
  await headerAction(page, "End the agreement");
  await dialog.locator("#end-date").fill(dayBefore(today));
  await dialog.locator("#end-note").fill("The investor sold the shop back");
  await dialog.getByRole("button", { name: "End the agreement" }).click();
  await expect(dialog.getByText(`The investor was charged up to ${today}`)).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  await dialog.locator("#end-date").fill(today);
  await dialog.getByRole("button", { name: "End the agreement" }).click();
  await expect(dialog).toBeHidden({ timeout: ROUND_TRIP_MS });
  const ended = await api.get<InvestorStoreDto>(`/investor-stores/${storeId}`);
  expect(ended.endsOn).toBe(today);
});
