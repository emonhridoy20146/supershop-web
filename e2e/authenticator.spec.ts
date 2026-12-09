import { expect, test, type Page } from "@playwright/test";
import {
  apiLogMark,
  apiOf,
  requirePassword,
  signIn,
  smsCodeAfter,
  totpCode,
  uuidv7,
} from "./helpers";

/**
 * Task 8.2a web part (D-231). OPS-10: an accountant (a role that must use an authenticator app)
 * proves their mobile by SMS, replaces the temporary password, sets the app up (QR code, first
 * code, ten recovery codes), then signs in with the app's code or a recovery code. The account
 * page shows the app and the codes left; the owner clears a lost authenticator from the user page
 * and the next sign-in sets it up again.
 */
test.beforeEach(requirePassword);
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");

const FIRST_LOAD_MS = 60_000;
const ROUND_TRIP_MS = 20_000;
const LONG_TEST_MS = 300_000;
const PHONE_DIGITS = 7;
const PASSWORD_TAIL = 10;
const RECOVERY_CODES = 10;
const TOTP_STEP_MS = 30_000;
/** A code the app would not show now: the current code with its last digit turned. */
const DIGITS = 10;

/**
 * The dashboard: "http://localhost:3100/dashboard" matches, "/dashboard/x" does not.
 * https://regex101.com/?regex=%5C%2Fdashboard%24&testString=http%3A%2F%2Flocalhost%3A3100%2Fdashboard
 */
const DASHBOARD = /\/dashboard$/;
/**
 * The sales list: "http://localhost:3100/sales" matches, "/sales/1" does not.
 * https://regex101.com/?regex=%5C%2Fsales%24&testString=http%3A%2F%2Flocalhost%3A3100%2Fsales
 */
const SALES = /\/sales$/;
/**
 * The setup screen: "/set-up-authenticator?next=%2Fdashboard" matches, "/account" does not.
 * https://regex101.com/?regex=%5C%2Fset-up-authenticator&testString=%2Fset-up-authenticator%3Fnext%3D%2Fdashboard
 */
const SETUP = /\/set-up-authenticator/;
/**
 * The first-sign-in password change: "/change-password?next=%2Fdashboard" matches.
 * https://regex101.com/?regex=%5C%2Fchange-password&testString=%2Fchange-password%3Fnext%3D%2Fdashboard
 */
const CHANGE_PASSWORD = /\/change-password/;
/**
 * A recovery code: "K7QPM-2XWRD" matches, "K7QPM2XWRD" and "k7qpm-2xwrd" do not.
 * https://regex101.com/?regex=%5E%5BA-Z0-9%5D%7B5%7D-%5BA-Z0-9%5D%7B5%7D%24&testString=K7QPM-2XWRD
 */
const RECOVERY_CODE = /^[A-Z0-9]{5}-[A-Z0-9]{5}$/;
/**
 * The clear toast: "Authenticator app cleared; 1 session ended" matches.
 * https://regex101.com/?regex=%5EAuthenticator%20app%20cleared&testString=Authenticator%20app%20cleared%3B%201%20session%20ended
 */
const CLEARED = /^Authenticator app cleared/;
/** Whitespace in the key as shown (groups of four). https://regex101.com/?regex=%5Cs&flags=g */
const SPACE = /\s/g;

type Account = { username: string; password: string; phone: string };

async function signOut(page: Page) {
  await apiOf(page, () => null).post("/auth/logout", {});
}

/** The password step on the sign-in page; returns the API log mark taken before it. */
async function passwordStep(page: Page, account: Account): Promise<number> {
  await page.goto("/login");
  const from = apiLogMark();
  await page.getByLabel("Phone number or username").fill(account.username);
  await page.getByLabel("Password", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  return from;
}

/** The SMS code step (the app is not set up yet), then on to the next screen. */
async function smsStep(page: Page, account: Account, from: number) {
  await expect(page.getByRole("heading", { name: "Enter the code", exact: true })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByLabel("Code from the SMS").fill(await smsCodeAfter(from, account.phone));
  await page.getByRole("button", { name: "Sign in" }).click();
}

/** A code for a 30-second step later than any answered, waiting for it when needed. */
async function freshCode(secret: string, after: number): Promise<{ code: string; step: number }> {
  let step = Math.floor(Date.now() / TOTP_STEP_MS);
  if (step <= after) {
    await new Promise((resolve) => setTimeout(resolve, (after + 1) * TOTP_STEP_MS - Date.now()));
    step = after + 1;
  }
  return { code: totpCode(secret, step), step };
}

test("an accountant sets the authenticator app up and signs in with it or a recovery code", async ({
  page,
  browser,
}) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const owner = apiOf(page, () => null);
  const me = await owner.get<{ branches: { id: string }[] }>("/auth/me");
  const roles = await owner.get<{ id: string; key: string }[]>("/roles?pageSize=100");
  const accountant = roles.find((role) => role.key === "accountant");
  if (!accountant) throw new Error("The seeded accountant role is missing");
  const stamp = String(Date.now());
  const id = uuidv7();
  const account: Account = {
    username: `e2eacct${stamp}`,
    password: `Acc-${uuidv7().slice(-PASSWORD_TAIL)}!Qz`,
    phone: `0178${stamp.slice(-PHONE_DIGITS)}`,
  };
  await owner.post("/users", {
    id,
    name: `E2E Accountant ${stamp}`,
    username: account.username,
    roleIds: [accountant.id],
    branchIds: [me.branches[0]?.id],
    password: account.password,
    phone: account.phone,
  });

  const context = await browser.newContext();
  const staff = await context.newPage();

  // First sign-in: the SMS code proves the mobile, the temporary password goes, then the setup.
  await smsStep(staff, account, await passwordStep(staff, account));
  await expect(staff).toHaveURL(CHANGE_PASSWORD, { timeout: FIRST_LOAD_MS });
  const next = `${account.password}2`;
  await staff.getByLabel("Temporary password").fill(account.password);
  await staff.getByLabel("New password", { exact: true }).fill(next);
  await staff.getByLabel("Repeat the new password").fill(next);
  await staff.getByRole("button", { name: "Change password" }).click();
  account.password = next;
  await expect(staff).toHaveURL(SETUP, { timeout: FIRST_LOAD_MS });
  await expect(staff.getByRole("heading", { name: "Set up the authenticator app" })).toBeVisible();

  // Nothing else opens until it is set up.
  await staff.goto("/sales");
  await expect(staff).toHaveURL(SETUP, { timeout: FIRST_LOAD_MS });

  await staff.getByLabel("Your password").fill(account.password);
  await staff.getByRole("button", { name: "Continue" }).click();
  await expect(staff.getByRole("img", { name: /^QR code to add / })).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  const secret = (await staff.getByTestId("totp-secret").innerText()).replace(SPACE, "");
  const first = await freshCode(secret, 0);
  await staff.getByLabel("Code from the app").fill(first.code);
  await staff.getByRole("button", { name: "Turn on the authenticator" }).click();
  const codeList = staff.getByRole("list", { name: "Recovery codes" }).getByRole("listitem");
  await expect(codeList).toHaveCount(RECOVERY_CODES, { timeout: ROUND_TRIP_MS });
  const codes = await codeList.allInnerTexts();
  codes.forEach((code) => expect(code).toMatch(RECOVERY_CODE));
  const done = staff.getByRole("button", { name: "Continue" });
  await expect(done).toBeDisabled();
  await staff.getByLabel("I have saved these recovery codes").check();
  await done.click();
  // Back to the page asked for before the setup.
  await expect(staff).toHaveURL(SALES, { timeout: FIRST_LOAD_MS });
  await signOut(staff);

  // Next sign-in asks for the app's code; a wrong one is refused; a recovery code works.
  await passwordStep(staff, account);
  await expect(staff.getByRole("heading", { name: "Enter the code from your app" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  const others = staff.getByRole("list", { name: "Other ways to sign in" });
  await expect(others.getByRole("button", { name: "Send a code by SMS instead" })).toBeVisible();
  const right = await freshCode(secret, first.step);
  const wrong = `${right.code.slice(0, -1)}${(Number(right.code.at(-1)) + 1) % DIGITS}`;
  await staff.getByLabel("Code from the authenticator app").fill(wrong);
  await staff.getByRole("button", { name: "Sign in" }).click();
  await expect(
    staff.getByText("That code is wrong or was already used.", { exact: false }),
  ).toBeVisible({ timeout: ROUND_TRIP_MS });
  await others.getByRole("button", { name: "Use a recovery code" }).click();
  await expect(staff.getByRole("heading", { name: "Use a recovery code" })).toBeVisible();
  await staff.getByLabel("Recovery code").fill(codes[0] ?? "");
  await staff.getByRole("button", { name: "Sign in" }).click();
  await expect(staff).toHaveURL(DASHBOARD, { timeout: FIRST_LOAD_MS });

  // The account page: on, nine codes left, cannot be turned off (the role requires it).
  await staff.goto("/account");
  await expect(staff.getByText(`9 of ${RECOVERY_CODES} recovery codes left`)).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(staff.getByRole("button", { name: "Turn off" })).toBeDisabled();
  await expect(
    staff.getByText("Your role must use the app, so it cannot be turned off."),
  ).toBeVisible();

  // A lost phone: the owner clears it; the accountant is signed out and sets it up again.
  await page.goto(`/settings/users/${id}`);
  await page.getByRole("button", { name: "More actions" }).click({ timeout: FIRST_LOAD_MS });
  await page.getByRole("menuitem", { name: "Clear authenticator app" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Reason").fill("Phone lost");
  await dialog.getByRole("button", { name: "Clear authenticator app" }).click();
  await expect(page.getByText(CLEARED)).toBeVisible({ timeout: ROUND_TRIP_MS });

  await smsStep(staff, account, await passwordStep(staff, account));
  await expect(staff).toHaveURL(SETUP, { timeout: FIRST_LOAD_MS });
  await context.close();
});

test("the authenticator rules sit with sign-in security", async ({ page }) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  await page.goto("/settings/rules");
  const security = page.locator("#rules-security");
  const roles = security.getByRole("listitem").filter({
    has: page.getByText("Roles that must use an authenticator app", { exact: true }),
  });
  await expect(roles.getByRole("checkbox", { name: "Accountant", exact: true })).toBeChecked({
    timeout: FIRST_LOAD_MS,
  });
  await expect(roles.getByRole("checkbox", { name: "Cashier", exact: true })).not.toBeChecked();
  await expect(
    security.getByText("Allow the SMS code instead of the authenticator", { exact: true }),
  ).toBeVisible();
});
