import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  apiLogMark,
  apiOf,
  PIXEL_PNG,
  requirePassword,
  shopperSignIn,
  signIn,
  smsLinkAfter,
  uuidv7,
} from "./helpers";
import { FIRST_LOAD_MS, LONG_TEST_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * Task 7.E8 web part (CRD-19, D-201): a credit customer pays dues from their online account — part
 * by bKash (the development fake pays at once and sends them to /repay/result), the rest by a bank
 * transfer claim with its receipt that staff verify; a claim staff reject; the public pages'
 * unknown states and the settings on the rules page. CRD-20 (D-202): bKash auto-debit set up
 * through the development fake agreement page, stopped by the customer and cancelled by staff.
 * D-203: staff send the statement link now; the customer pays from it without signing in.
 */
test.beforeEach(requirePassword);

const PHONE_DIGITS = 8;
const LIMIT_PAISA = 1_000_000;
const DUES_PAISA = 200_000;
const SMALL_DUES_PAISA = 100_000;
const DUE_IN_DAYS = 10;
const MS_PER_DAY = 86_400_000;
const BANK_ACCOUNT = {
  bankName: "E2E City Bank",
  branchName: "Gulshan",
  accountName: "SuperShop Ltd",
  accountNumber: "1103000123456",
  routingNumber: null,
};

const dhakaDate = (msAhead: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(
    new Date(Date.now() + msAhead),
  );

/** A credit customer owing `duesPaisa` at the owner's first branch, which takes bKash online. */
async function customerOwing(page: Page, name: string, phone: string, duesPaisa: number) {
  await signIn(page);
  let branchId: string | null = null;
  const api = apiOf(page, () => branchId);
  const me = await api.get<{ branches: { id: string }[] }>("/auth/me");
  branchId = me.branches[0]?.id ?? null;
  if (!branchId) throw new Error("The owner has no branch");
  await api.put("/settings/payments.onlineGateways", { value: ["bkash"], branchId });
  await api.put("/settings/credit.remoteRepayment", { value: true });
  await api.put("/settings/credit.repaymentBankAccount", { value: BANK_ACCOUNT });
  const customer = await api.post<{ id: string }>("/customers", { id: uuidv7(), name, phone });
  await api.post("/credit-accounts", {
    customerId: customer.id,
    limitPaisa: LIMIT_PAISA,
    accountType: "household",
    reason: "E2E credit account",
  });
  await api.post(`/credit-accounts/${customer.id}/opening-balances`, {
    id: uuidv7(),
    amountPaisa: duesPaisa,
    dueDate: dhakaDate(DUE_IN_DAYS * MS_PER_DAY),
    reference: `KH-${Date.now()}`,
    reason: "Paper khata",
  });
  return customer.id;
}

async function openDues(browser: Browser, phone: string) {
  const shopper = await browser.newPage();
  await shopperSignIn(shopper, phone);
  await shopper.getByRole("link", { name: "Pay dues" }).click();
  await shopper.waitForURL((url) => url.pathname === "/my-account/dues");
  await expect(shopper.getByRole("heading", { name: "Pay your dues" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  return shopper;
}

/** The staff opens the customer's claim from the list and decides it. */
async function openClaim(page: Page, name: string) {
  await page.goto("/credit/transfer-claims");
  await expect(page.getByRole("heading", { name: "Bank transfer claims" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByRole("link", { name }).first().click();
  await expect(page.getByRole("heading", { name: `Transfer from ${name}` })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
}

test("dues paid by bKash and by a verified bank transfer", async ({ page, browser }) => {
  test.setTimeout(LONG_TEST_MS);
  const stamp = Date.now();
  const name = `E2E dues ${stamp}`;
  const phone = `0179${String(stamp).slice(-(PHONE_DIGITS - 1))}`;
  await customerOwing(page, name, phone, DUES_PAISA);

  const shopper = await openDues(browser, phone);
  await expect(shopper.getByText("৳2,000.00").first()).toBeVisible();
  // Part of it by bKash: the fake gateway pays and sends the customer to the result page.
  await shopper.getByLabel("Amount").fill("500");
  await shopper.getByRole("radio", { name: "bKash" }).check();
  await shopper.getByRole("button", { name: "Pay ৳500.00" }).click();
  await shopper.waitForURL((url) => url.pathname === "/repay/result", { timeout: ROUND_TRIP_MS });
  await expect(shopper.getByText("Thank you, your payment is received")).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  await expect(shopper.getByText("৳500.00 is taken off your dues.")).toBeVisible();

  // The rest by bank transfer, with the receipt.
  await shopper.goto("/my-account/dues");
  await expect(shopper.getByText("৳1,500.00").first()).toBeVisible({ timeout: FIRST_LOAD_MS });
  await expect(shopper.getByText(BANK_ACCOUNT.accountNumber)).toBeVisible();
  await shopper.getByRole("button", { name: "I have sent a transfer" }).click();
  const dialog = shopper.getByRole("dialog");
  await dialog.getByRole("button", { name: "Send" }).click();
  await expect(dialog.getByText("Enter the bank you sent it from")).toBeVisible();
  await dialog.getByLabel("Sent from (bank)").fill("Dutch-Bangla Bank");
  await dialog.getByLabel("Transaction reference").fill(`TXN${stamp}`);
  await dialog.locator('input[type="file"]').setInputFiles({
    name: "receipt.png",
    mimeType: "image/png",
    buffer: PIXEL_PNG,
  });
  await expect(dialog.getByText("receipt.png")).toBeVisible({ timeout: ROUND_TRIP_MS });
  await dialog.getByRole("button", { name: "Send" }).click();
  await expect(
    shopper.getByText("Sent. The shop checks it against its bank statement."),
  ).toBeVisible({ timeout: ROUND_TRIP_MS });
  const history = shopper.getByRole("region", { name: "Your recent payments" });
  await expect(history.getByText("Waiting for the shop to check")).toBeVisible();
  await expect(history.getByText("Paid", { exact: true })).toBeVisible();

  // The staff checks the bank statement and verifies it: the payment is booked.
  await openClaim(page, name);
  await expect(page.getByRole("link", { name: "Open the receipt" })).toBeVisible();
  await page.getByRole("button", { name: "Verify" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Verify and book" }).click();
  await expect(page.getByText("Booked as payment")).toBeVisible({ timeout: ROUND_TRIP_MS });
  // The account page lists the customer's claims.
  await page.getByRole("link", { name: "Open the credit account" }).click();
  await page.getByRole("tab", { name: "Transfer claims" }).click({ timeout: FIRST_LOAD_MS });
  await expect(
    page.getByRole("list", { name: "Bank transfer claims" }).getByText("Verified"),
  ).toBeVisible();

  await shopper.reload();
  await expect(shopper.getByText("Nothing to pay")).toBeVisible({ timeout: FIRST_LOAD_MS });
  await expect(history.getByText("Received")).toBeVisible();
  await shopper.close();
});

test("a rejected claim, the public pages and the settings", async ({ page, browser }) => {
  test.setTimeout(LONG_TEST_MS);
  const stamp = Date.now();
  const name = `E2E claim ${stamp}`;
  const phone = `0189${String(stamp).slice(-(PHONE_DIGITS - 1))}`;
  await customerOwing(page, name, phone, SMALL_DUES_PAISA);

  const shopper = await openDues(browser, phone);
  await shopper.getByRole("button", { name: "I have sent a transfer" }).click();
  const dialog = shopper.getByRole("dialog");
  await dialog.getByLabel("Sent from (bank)").fill("BRAC Bank");
  await dialog.getByLabel("Transaction reference").fill(`NOPE${stamp}`);
  await dialog.getByRole("button", { name: "Send" }).click();
  await expect(dialog).toBeHidden({ timeout: ROUND_TRIP_MS });

  await openClaim(page, name);
  await expect(page.getByText("No receipt was attached.")).toBeVisible();
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Reject" }).click();
  const decide = page.getByRole("dialog");
  await decide.getByRole("button", { name: "Reject" }).click();
  await expect(decide.getByText("Say why it is rejected")).toBeVisible();
  await decide.getByLabel("Reason").fill("Not on the bank statement");
  await decide.getByRole("button", { name: "Reject" }).click();
  await expect(page.getByText("Rejected by")).toBeVisible({ timeout: ROUND_TRIP_MS });

  await shopper.reload();
  const history = shopper.getByRole("region", { name: "Your recent payments" });
  await expect(history.getByText("Not found", { exact: true })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(history.getByText("Not on the bank statement")).toBeVisible();

  // The public pages without a valid link or reference.
  await shopper.goto("/repay/result?ref=P0000000000000");
  await expect(shopper.getByText("This payment is not known")).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await shopper.goto("/st/not-a-real-statement-link-token-at-all-000000");
  await expect(shopper.getByText("This statement link does not open")).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await shopper.close();

  await page.goto("/settings/rules");
  await expect(page.getByText("Bank account for dues transfers", { exact: true })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(page.getByText("Customers can pay dues online", { exact: true })).toBeVisible();
  await expect(page.getByText("Least online repayment", { exact: true })).toBeVisible();
});

/** Sets up auto-debit on the 10th; the fake bKash agrees at once and sends the customer back. */
async function setUpAutoDebit(shopper: Page) {
  await shopper.getByRole("combobox", { name: "Day of the month" }).click();
  await shopper.getByRole("option", { name: "10th", exact: true }).click();
  await shopper.getByRole("button", { name: "Set up with bKash" }).click();
  await shopper.waitForURL((url) => url.pathname === "/repay/auto-debit", {
    timeout: ROUND_TRIP_MS,
  });
  await expect(shopper.getByText("Auto-debit is on")).toBeVisible({ timeout: ROUND_TRIP_MS });
  await shopper.goto("/my-account/dues");
}

test("bKash auto-debit: set up, stopped by the customer, cancelled by staff", async ({
  page,
  browser,
}) => {
  test.setTimeout(LONG_TEST_MS);
  const stamp = Date.now();
  const name = `E2E auto ${stamp}`;
  const phone = `0199${String(stamp).slice(-(PHONE_DIGITS - 1))}`;
  const customerId = await customerOwing(page, name, phone, SMALL_DUES_PAISA);
  await page.goto("/settings/rules");
  await expect(
    page.getByText("Customers can set up bKash auto-debit", { exact: true }),
  ).toBeVisible({ timeout: FIRST_LOAD_MS });

  const shopper = await openDues(browser, phone);
  const terms = "Up to ৳1,000.00 on the 10th of each month";
  await setUpAutoDebit(shopper);
  await expect(shopper.getByText(terms)).toBeVisible({ timeout: FIRST_LOAD_MS });
  await expect(shopper.getByText("Not charged yet")).toBeVisible();

  // The customer stops it.
  await shopper.getByRole("button", { name: "Stop auto-debit" }).click();
  await shopper.getByRole("dialog").getByRole("button", { name: "Stop auto-debit" }).click();
  await expect(shopper.getByText("Auto-debit is off. Nothing more will be taken.")).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  await expect(shopper.getByRole("button", { name: "Set up with bKash" })).toBeVisible();

  // Set up again; the staff cancels it with a reason.
  await setUpAutoDebit(shopper);
  await expect(shopper.getByText(terms)).toBeVisible({ timeout: FIRST_LOAD_MS });
  await page.goto("/credit/auto-debit");
  await expect(page.getByRole("heading", { name: "bKash auto-debit" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.goto(`/credit/${customerId}?tab=auto-debit`);
  const agreements = page.getByRole("list", { name: "Auto-debit agreements" });
  await expect(agreements.getByText("Active")).toBeVisible({ timeout: FIRST_LOAD_MS });
  // The first one, stopped by the customer themselves.
  await expect(agreements.getByText(`by ${name}`)).toBeVisible();
  await agreements.getByRole("button", { name: "Cancel" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Cancel auto-debit" }).click();
  await expect(dialog.getByText("Say why it is cancelled")).toBeVisible();
  await dialog.getByLabel("Reason").fill("The customer asked at the counter");
  await dialog.getByRole("button", { name: "Cancel auto-debit" }).click();
  await expect(agreements.getByText("Reason: The customer asked at the counter")).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });

  await shopper.reload();
  await expect(shopper.getByRole("button", { name: "Set up with bKash" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await shopper.goto("/repay/auto-debit?ref=P0000000000000");
  await expect(shopper.getByText("This auto-debit is not known")).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await shopper.close();
});

test("the statement link sent by staff: pay, transfer claim and auto-debit", async ({
  page,
  browser,
}) => {
  test.setTimeout(LONG_TEST_MS);
  const stamp = Date.now();
  const name = `E2E link ${stamp}`;
  const phone = `0161${String(stamp).slice(-(PHONE_DIGITS - 1))}`;
  const customerId = await customerOwing(page, name, phone, DUES_PAISA);

  // Staff send the link from the account page.
  await page.goto(`/credit/${customerId}`);
  await page.getByRole("button", { name: "Send statement link" }).click({ timeout: FIRST_LOAD_MS });
  const send = page.getByRole("dialog");
  await expect(send.getByLabel("To")).toHaveValue(dhakaDate(0));
  const from = apiLogMark();
  await send.getByRole("button", { name: "Send SMS" }).click();
  await expect(page.getByText("Statement link sent to")).toBeVisible({ timeout: ROUND_TRIP_MS });
  const link = await smsLinkAfter(from, phone, "/st/");

  // The customer opens it without signing in.
  const visitor = await browser.newContext();
  const customer = await visitor.newPage();
  await customer.goto(link);
  await expect(customer.getByRole("heading", { name: "Your credit statement" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(customer.getByRole("heading", { name: "Pay your dues" })).toBeVisible();
  await expect(customer.getByText("Attach the receipt")).toBeHidden();
  await customer.getByLabel("Amount").fill("250");
  await customer.getByRole("button", { name: "Pay ৳250.00" }).click();
  await customer.waitForURL((url) => url.pathname === "/repay/result", {
    timeout: ROUND_TRIP_MS,
  });
  await expect(customer.getByText("৳250.00 is taken off your dues.")).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });

  // Back on the link: the balance, a transfer claim (no receipt from a link) and auto-debit.
  await customer.goto(link);
  await expect(customer.getByText("৳1,750.00").first()).toBeVisible({ timeout: FIRST_LOAD_MS });
  await customer.getByRole("button", { name: "I have sent a transfer" }).click();
  const claim = customer.getByRole("dialog");
  await expect(claim.getByText("Attach the receipt")).toBeHidden();
  await claim.getByLabel("Sent from (bank)").fill("Islami Bank");
  await claim.getByLabel("Transaction reference").fill(`LINK${stamp}`);
  await claim.getByRole("button", { name: "Send" }).click();
  await expect(
    customer
      .getByRole("region", { name: "Your recent payments" })
      .getByText("Waiting for the shop to check"),
  ).toBeVisible({ timeout: ROUND_TRIP_MS });
  await customer.getByRole("button", { name: "Set up with bKash" }).click();
  await customer.waitForURL((url) => url.pathname === "/repay/auto-debit", {
    timeout: ROUND_TRIP_MS,
  });
  await expect(customer.getByText("Auto-debit is on")).toBeVisible({ timeout: ROUND_TRIP_MS });
  await visitor.close();

  // The staff sees the online payment on the account.
  await page.goto(`/credit/${customerId}?tab=online-payments`);
  await expect(
    page.getByRole("list", { name: "Online payments" }).getByText("Paid", { exact: true }),
  ).toBeVisible({ timeout: FIRST_LOAD_MS });
});
