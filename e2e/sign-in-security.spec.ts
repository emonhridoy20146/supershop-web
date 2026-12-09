import { expect, test, type Page } from "@playwright/test";
import {
  apiLogMark,
  apiOf,
  requirePassword,
  signIn,
  smsCodeAfter,
  smsSentAfter,
  uuidv7,
} from "./helpers";

/**
 * Task 8.1 web part (D-228). AUTH-03: an area manager (an SMS-only role since D-231) confirms
 * sign-in with a code sent by SMS to their
 * own mobile, may remember the device (the next sign-in skips the code), sees the device on their
 * account page and forgets it. The security and due-reminder rules on the rules page. CRD-08:
 * staff send a credit customer a due reminder now; a customer without a mobile cannot get one.
 */
test.beforeEach(requirePassword);
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");

const FIRST_LOAD_MS = 60_000;
const ROUND_TRIP_MS = 20_000;
const LONG_TEST_MS = 240_000;
const PHONE_DIGITS = 7;
const PASSWORD_TAIL = 10;
const LIMIT_PAISA = 1_000_000;
const DUES_PAISA = 200_000;
const DUE_IN_DAYS = 10;
const MS_PER_DAY = 86_400_000;
/** A wrong code for the first attempt; another one in the rare case the API sent this one. */
const WRONG_CODE = "000000";
const OTHER_WRONG_CODE = "111111";
/** CRD-08 defaults (D-228), put back after the rules test. */
const DEFAULT_DAYS_BEFORE = 2;
const DEFAULT_OVERDUE_EVERY_DAYS = 7;
const REMINDER_DEFAULTS = {
  enabled: true,
  daysBefore: DEFAULT_DAYS_BEFORE,
  overdueEveryDays: DEFAULT_OVERDUE_EVERY_DAYS,
};
const DAYS_BEFORE_SAVED = 3;
const DAYS_BEFORE_TOO_MANY = 31;
const DAYS_BEFORE_LABEL = "Days before the due date (0 = on the day)";

/**
 * The phone hint line of the code step: matches "We sent a 6-digit code by SMS to 017•••••111.",
 * not "Enter the code". https://regex101.com/?regex=We%20sent%20a%206-digit%20code%20by%20SMS%20to%20&testString=We%20sent%20a%206-digit%20code%20by%20SMS%20to%20017
 */
const PHONE_HINT = /We sent a 6-digit code by SMS to /;
/**
 * Any page but sign-in: "/login" and "/login?next=/x" match, "/dashboard" does not.
 * https://regex101.com/?regex=%5C%2Flogin&testString=%2Flogin%3Fnext%3D%2Fx
 */
const LOGIN_PAGE = /\/login/;
/**
 * The dashboard: "http://localhost:3100/dashboard" matches, "/dashboard/x" does not.
 * https://regex101.com/?regex=%5C%2Fdashboard%24&testString=http%3A%2F%2Flocalhost%3A3100%2Fdashboard
 */
const DASHBOARD = /\/dashboard$/;
/** Part of the change-password page's address, where a temporary password is replaced. */
const CHANGE_PASSWORD = "change-password";
/**
 * The password fields of the first-sign-in change: "Temporary password" and "Current password"
 * match, "New password" does not.
 * https://regex101.com/?regex=Temporary%20password%7CCurrent%20password&testString=Temporary%20password
 */
const OLD_PASSWORD = /Temporary password|Current password/;
/**
 * "Repeat the new password" matches, "New password" does not.
 * https://regex101.com/?regex=Repeat&testString=Repeat%20the%20new%20password
 */
const REPEAT = /Repeat/;
/**
 * The change button: "Change password" and "Change password and continue" match, "Cancel" does not.
 * https://regex101.com/?regex=Change%20password&testString=Change%20password%20and%20continue
 */
const CHANGE = /Change password/;
/**
 * A remembered device row: "Device 1 · remembered 9 Dec 2026, 3:45 PM" matches, "Device 2" does not.
 * https://regex101.com/?regex=%5EDevice%201%20%C2%B7%20remembered%20&testString=Device%201%20%C2%B7%20remembered%209%20Dec%202026
 */
const FIRST_DEVICE = /^Device 1 · remembered /;
/**
 * The toast after a reminder: "Reminder sent to 01777-123456: ৳2,000.00 due on 19 Dec 2026 …"
 * matches, "Reminder sent to 01777-123456: ৳1,000.00 …" does not.
 * https://regex101.com/?regex=%5EReminder%20sent%20to%20.*%3A%20%E0%A7%B32%2C000%5C.00%20due%20on%20&testString=Reminder%20sent%20to%2001777-123456%3A%20%E0%A7%B32%2C000.00%20due%20on%2019%20Dec%202026
 */
const REMINDER_SENT = /^Reminder sent to .*: ৳2,000\.00 due on /;
/**
 * The no-mobile warning: "E2E no mobile 1 has no mobile number. Add one…" matches.
 * https://regex101.com/?regex=has%20no%20mobile%20number&testString=E2E%20no%20mobile%201%20has%20no%20mobile%20number.
 */
const NO_MOBILE = /has no mobile number/;

const dhakaDate = (msAhead: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(
    new Date(Date.now() + msAhead),
  );

/** The owner's first branch and an API client acting there. */
async function ownerApi(page: Page) {
  await signIn(page);
  let branchId: string | null = null;
  const api = apiOf(page, () => branchId);
  const me = await api.get<{ branches: { id: string }[] }>("/auth/me");
  branchId = me.branches[0]?.id ?? null;
  if (!branchId) throw new Error("The owner has no branch");
  return { api, branchId };
}

type Account = { username: string; password: string; phone: string };

/** Password, then the code step; returns the code the SMS carried. */
async function passwordThenCodeStep(page: Page, account: Account): Promise<string> {
  await page.goto("/login");
  const from = apiLogMark();
  await page.getByLabel("Phone number or username").fill(account.username);
  await page.getByLabel("Password", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Enter the code", exact: true })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(page.getByText(PHONE_HINT)).toBeVisible();
  await expect(page.getByText("Skip the code here for 30 days.", { exact: false })).toBeVisible();
  return smsCodeAfter(from, account.phone);
}

async function enterCode(page: Page, code: string, remember: boolean) {
  await page.getByLabel("Code from the SMS").fill(code);
  if (remember) await page.getByLabel("Remember this device").check();
  await page.getByRole("button", { name: "Sign in" }).click();
}

/** The credit account's "Send due reminder", under its "More actions" menu. */
async function sendDueReminder(page: Page) {
  await page.getByRole("button", { name: "More actions" }).click({ timeout: FIRST_LOAD_MS });
  await page.getByRole("menuitem", { name: "Send due reminder" }).click();
}

async function signOut(page: Page) {
  await apiOf(page, () => null).post("/auth/logout", {});
}

test("an area manager confirms sign-in by SMS code and may remember the device", async ({
  page,
  browser,
}) => {
  test.setTimeout(LONG_TEST_MS);
  const { api, branchId } = await ownerApi(page);
  const roles = await api.get<{ id: string; key: string }[]>("/roles?pageSize=100");
  const manager = roles.find((role) => role.key === "area_manager");
  if (!manager) throw new Error("The seeded area manager role is missing");
  const stamp = String(Date.now());
  const account: Account = {
    username: `e2emgr${stamp}`,
    // Nothing of the name, username or phone in it (the password policy refuses that).
    password: `Mgr-${uuidv7().slice(-PASSWORD_TAIL)}!Qz`,
    phone: `0176${stamp.slice(-PHONE_DIGITS)}`,
  };
  await api.post("/users", {
    id: uuidv7(),
    name: `E2E Area manager ${stamp}`,
    username: account.username,
    roleIds: [manager.id],
    branchIds: [branchId],
    password: account.password,
    phone: account.phone,
  });

  const context = await browser.newContext();
  const staff = await context.newPage();

  // First sign-in: the code, then the temporary password is replaced (which forgets devices).
  await enterCode(staff, await passwordThenCodeStep(staff, account), false);
  await expect(staff).not.toHaveURL(LOGIN_PAGE, { timeout: FIRST_LOAD_MS });
  if (staff.url().includes(CHANGE_PASSWORD)) {
    const next = `${account.password}2`;
    await staff.getByLabel(OLD_PASSWORD).fill(account.password);
    await staff.getByLabel("New password", { exact: true }).fill(next);
    await staff.getByLabel(REPEAT).fill(next);
    await staff.getByRole("button", { name: CHANGE }).click();
    await expect(staff).toHaveURL(DASHBOARD, { timeout: FIRST_LOAD_MS });
    account.password = next;
  }
  await signOut(staff);

  // A wrong code is refused; the right one with "Remember this device" signs in.
  const code = await passwordThenCodeStep(staff, account);
  await enterCode(staff, code === WRONG_CODE ? OTHER_WRONG_CODE : WRONG_CODE, false);
  await expect(staff.getByText("That code is wrong or has expired.", { exact: false })).toBeVisible(
    { timeout: ROUND_TRIP_MS },
  );
  await enterCode(staff, code, true);
  await expect(staff).toHaveURL(DASHBOARD, { timeout: FIRST_LOAD_MS });

  // The account page lists the device.
  await staff.goto("/account");
  const devices = staff.getByRole("list", { name: "Remembered devices" });
  await expect(devices.getByRole("listitem")).toHaveCount(1, { timeout: FIRST_LOAD_MS });
  await expect(devices.getByText(FIRST_DEVICE)).toBeVisible();

  // Signed out and back in on this device: no code.
  await signOut(staff);
  await staff.goto("/login");
  await staff.getByLabel("Phone number or username").fill(account.username);
  await staff.getByLabel("Password", { exact: true }).fill(account.password);
  await staff.getByRole("button", { name: "Sign in" }).click();
  await expect(staff).toHaveURL(DASHBOARD, { timeout: FIRST_LOAD_MS });

  // Forget every device: the list empties and the next sign-in asks for a code again.
  await staff.goto("/account");
  await staff.getByRole("button", { name: "Forget all devices" }).click({ timeout: FIRST_LOAD_MS });
  await staff.getByRole("dialog").getByRole("button", { name: "Forget all devices" }).click();
  await expect(staff.getByText("1 device forgotten")).toBeVisible({ timeout: ROUND_TRIP_MS });
  await expect(staff.getByText("No remembered devices")).toBeVisible();
  await expect(staff.getByRole("button", { name: "Forget all devices" })).toBeDisabled();
  await signOut(staff);
  await enterCode(staff, await passwordThenCodeStep(staff, account), false);
  await expect(staff).toHaveURL(DASHBOARD, { timeout: FIRST_LOAD_MS });
  await context.close();
});

test("the sign-in security and due reminder rules", async ({ page }) => {
  test.setTimeout(LONG_TEST_MS);
  const { api } = await ownerApi(page);
  try {
    await page.goto("/settings/rules");
    const security = page.locator("#rules-security");
    await expect(security.getByText("Sign-in security", { exact: true })).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });
    const roles = security.getByRole("listitem").filter({
      has: page.getByText("Roles that confirm sign-in with an SMS code", { exact: true }),
    });
    await expect(roles.getByRole("checkbox", { name: "Owner", exact: true })).toBeChecked();
    await expect(roles.getByRole("checkbox", { name: "Manager", exact: true })).toBeChecked();
    await expect(roles.getByRole("checkbox", { name: "Cashier", exact: true })).not.toBeChecked();
    // Only staff roles are offered: a supplier-portal user never signs in here.
    await expect(roles.getByRole("checkbox", { name: "Supplier", exact: true })).toHaveCount(0);

    const reminders = page
      .getByRole("listitem")
      .filter({ has: page.getByText("Due reminders by SMS", { exact: true }) });
    const daysBefore = reminders.getByLabel(DAYS_BEFORE_LABEL);
    await expect(daysBefore).toHaveValue(String(REMINDER_DEFAULTS.daysBefore));
    await daysBefore.fill(String(DAYS_BEFORE_TOO_MANY));
    await reminders.getByRole("button", { name: "Save" }).click();
    await expect(
      reminders.getByText("0–30 days before the due date, and a repeat every 0–30 days"),
    ).toBeVisible({ timeout: ROUND_TRIP_MS });
    await daysBefore.fill(String(DAYS_BEFORE_SAVED));
    await reminders.getByRole("button", { name: "Save" }).click();
    // The button is also disabled while the save is in flight; the toast says it landed.
    await expect(page.getByText("Due reminders by SMS saved")).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
    const settings = await api.get<{ key: string; value: { daysBefore: number } }[]>("/settings");
    const saved = settings.find((setting) => setting.key === "credit.dueReminders");
    expect(saved?.value.daysBefore).toBe(DAYS_BEFORE_SAVED);
  } finally {
    await api.put("/settings/credit.dueReminders", { value: REMINDER_DEFAULTS });
  }
});

test("staff send a credit customer a due reminder", async ({ page }) => {
  test.setTimeout(LONG_TEST_MS);
  const { api } = await ownerApi(page);
  const stamp = String(Date.now());
  const phone = `0177${stamp.slice(-PHONE_DIGITS)}`;
  const owing = async (name: string, mobile: string | null) => {
    const customer = await api.post<{ id: string }>("/customers", {
      id: uuidv7(),
      name,
      ...(mobile ? { phone: mobile } : {}),
    });
    await api.post("/credit-accounts", {
      customerId: customer.id,
      limitPaisa: LIMIT_PAISA,
      accountType: "household",
      reason: "E2E credit account",
    });
    await api.post(`/credit-accounts/${customer.id}/opening-balances`, {
      id: uuidv7(),
      amountPaisa: DUES_PAISA,
      dueDate: dhakaDate(DUE_IN_DAYS * MS_PER_DAY),
      reference: `KH-${stamp}`,
      reason: "Paper khata",
    });
    return customer.id;
  };

  const customerId = await owing(`E2E reminder ${stamp}`, phone);
  await page.goto(`/credit/${customerId}`);
  await sendDueReminder(page);
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Send a due reminder" })).toBeVisible();
  await expect(dialog.getByText("৳2,000.00")).toBeVisible();
  const from = apiLogMark();
  await dialog.getByRole("button", { name: "Send reminder" }).click();
  await expect(page.getByText(REMINDER_SENT)).toBeVisible({ timeout: ROUND_TRIP_MS });
  await expect(dialog).toBeHidden();
  await expect.poll(() => smsSentAfter(from, phone), { timeout: ROUND_TRIP_MS }).toBe(true);

  // A customer without a mobile: the dialog says so and offers no send.
  const silentId = await owing(`E2E no mobile ${stamp}`, null);
  await page.goto(`/credit/${silentId}`);
  await sendDueReminder(page);
  const silent = page.getByRole("dialog");
  await expect(silent.getByText(NO_MOBILE)).toBeVisible();
  await expect(silent.getByRole("button", { name: "Send reminder" })).toHaveCount(0);
  await expect(silent.getByRole("link", { name: "Open the customer" })).toHaveAttribute(
    "href",
    `/customers/${silentId}`,
  );
});
