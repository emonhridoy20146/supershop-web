import { expect, test, type Page } from "@playwright/test";
import {
  apiLogMark,
  apiOf,
  openCounter,
  requirePassword,
  signIn,
  smsCodeAfter,
  uuidv7,
} from "./helpers";
import { FIRST_LOAD_MS, LONG_TEST_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * Task 7.E7 web part (CUS-07, CUS-08, CUS-13, D-197): the loyalty tick on the customer form and
 * at the counter, a guardian giving consent for a customer under the guardian age, the
 * customer's own privacy choices in their online account, and the two settings on the rules
 * page.
 */
test.beforeEach(requirePassword);

const PHONE_DIGITS = 8;
const SHOPPER_DIGITS = 7;
const CHILD_AGE_YEARS = 12;
const MONTHS_TEXT = "-03-15";

const phoneOf = (stamp: number, prefix: string) => `${prefix}${String(stamp).slice(-PHONE_DIGITS)}`;
const childBirthDate = () => `${new Date().getFullYear() - CHILD_AGE_YEARS}${MONTHS_TEXT}`;

test("a guardian gives a minor's consent; the rules page shows the settings", async ({ page }) => {
  await signIn(page);
  const stamp = Date.now();
  const api = apiOf(page, () => null);
  const child = await api.post<{ id: string }>("/customers", {
    id: uuidv7(),
    name: `E2E minor ${stamp}`,
    phone: phoneOf(stamp, "017"),
    birthDate: childBirthDate(),
  });

  await page.goto(`/customers/${child.id}`);
  await expect(page.getByText("Not in the loyalty programme")).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByRole("tab", { name: "Consent" }).click();
  await expect(page.getByText("is younger than the guardian age")).toBeVisible();

  // A minor's "yes" to loyalty asks for the guardian.
  await page.getByRole("button", { name: "Record consent" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox", { name: "To", exact: true }).click();
  await page.getByRole("option", { name: "Loyalty programme" }).click();
  await dialog.getByRole("combobox", { name: "How they told you" }).click();
  await page.getByRole("option", { name: "At the counter" }).click();
  await expect(dialog.getByText("Parent or guardian giving consent")).toBeVisible();
  await dialog.getByRole("button", { name: "Record" }).click();
  await expect(dialog.getByText("Enter the guardian's name")).toBeVisible();
  await dialog.getByLabel("Guardian's name").fill(`Guardian ${stamp}`);
  await dialog.getByLabel("Guardian's mobile").fill(phoneOf(stamp, "019"));
  await dialog.getByRole("combobox", { name: "Relationship" }).click();
  await page.getByRole("option", { name: "Mother" }).click();
  await dialog.getByRole("button", { name: "Record" }).click();
  await expect(
    page.getByText("Gave consent to loyalty programme on every channel recorded"),
  ).toBeVisible();
  const history = page.getByRole("region", { name: "History" });
  await expect(history.getByText(`Given by Guardian ${stamp} (Mother,`)).toBeVisible();

  // A withdrawal needs no guardian.
  await page.getByRole("button", { name: "Record consent" }).click();
  await dialog.getByRole("combobox", { name: "The customer" }).click();
  await page.getByRole("option", { name: "Withdraws consent" }).click();
  await expect(dialog.getByText("Parent or guardian giving consent")).toBeHidden();
  await page.keyboard.press("Escape");

  await page.goto("/settings/rules");
  await expect(page.getByText("Points only with loyalty consent", { exact: true })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(page.getByText("Guardian consent below age", { exact: true })).toBeVisible();
});

test("the customer form's loyalty tick", async ({ page }) => {
  await signIn(page);
  const stamp = Date.now();
  await page.goto("/customers/new");
  await page.getByLabel("Name").fill(`E2E loyal ${stamp}`);
  await page.getByLabel("Mobile number").fill(phoneOf(stamp, "016"));
  await page.getByRole("switch", { name: "Joins the loyalty programme" }).click();
  await page.getByRole("button", { name: "Add customer" }).click();
  await page.waitForURL((url) => url.pathname.startsWith("/customers/0"), {
    timeout: ROUND_TRIP_MS,
  });
  await expect(page.getByText("In the loyalty programme", { exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Consent" }).click();
  await expect(
    page
      .getByRole("region", { name: "History" })
      .getByText("Gave consent to loyalty programme on every channel"),
  ).toBeVisible();

  // A child's tick asks for the guardian before saving.
  await page.goto("/customers/new");
  await page.getByLabel("Name").fill(`E2E child ${stamp}`);
  await page.getByLabel("Date of birth").fill(childBirthDate());
  await page.getByRole("switch", { name: "Joins the loyalty programme" }).click();
  await expect(page.getByText("Parent or guardian giving consent")).toBeVisible();
  await page.getByRole("button", { name: "Add customer" }).click();
  await expect(page.getByText("Enter the guardian's name")).toBeVisible();
  await page.getByLabel("Guardian's name").fill(`Parent ${stamp}`);
  await page.getByLabel("Guardian's mobile").fill(phoneOf(stamp, "019"));
  await page.getByRole("combobox", { name: "Relationship" }).click();
  await page.getByRole("option", { name: "Father" }).click();
  await page.getByRole("button", { name: "Add customer" }).click();
  await page.waitForURL((url) => url.pathname.startsWith("/customers/0"), {
    timeout: ROUND_TRIP_MS,
  });
  await expect(page.getByText("In the loyalty programme", { exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Consent" }).click();
  await expect(
    page.getByRole("region", { name: "History" }).getByText(`Given by Parent ${stamp} (Father,`),
  ).toBeVisible();
});

test("the counter enrols a customer, with a guardian for a minor", async ({ page }) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const stamp = Date.now();
  const api = apiOf(page, () => null);
  const adultPhone = phoneOf(stamp, "014");
  const childPhone = phoneOf(stamp + 1, "014");
  await api.post("/customers", { id: uuidv7(), name: `E2E counter ${stamp}`, phone: adultPhone });
  await api.post("/customers", {
    id: uuidv7(),
    name: `E2E counter child ${stamp}`,
    phone: childPhone,
    birthDate: childBirthDate(),
  });
  await openCounter(page);

  await page.keyboard.press("F3");
  await page.getByLabel("Mobile number or customer code").fill(adultPhone);
  await page.getByRole("button", { name: "Find" }).click();
  await expect(page.getByText("is not in the loyalty programme")).toBeVisible();
  await page.getByRole("button", { name: "Join the loyalty programme" }).click();
  await expect(page.getByText(`E2E counter ${stamp} joined the loyalty programme`)).toBeVisible();

  await page.keyboard.press("F3");
  await page.getByLabel("Mobile number or customer code").fill(childPhone);
  await page.getByRole("button", { name: "Find" }).click();
  await page.getByRole("button", { name: "Join the loyalty programme" }).click();
  await expect(page.getByText("Under the guardian age")).toBeVisible();
  await page.getByLabel("Guardian's name").fill(`Guardian ${stamp}`);
  await page.getByLabel("Guardian's mobile").fill(phoneOf(stamp, "019"));
  await page.getByLabel("Relationship").selectOption("legal_guardian");
  await page.getByRole("button", { name: "Join with guardian consent" }).click();
  await expect(
    page.getByText(`E2E counter child ${stamp} joined the loyalty programme`),
  ).toBeVisible();
});

/** Signs a new shopper in with the code from the development SMS log. */
async function shopperSignIn(shopper: Page, phone: string) {
  await shopper.goto("/sign-in?next=%2Fmy-account");
  await shopper.getByLabel("Mobile number").fill(phone);
  const from = apiLogMark();
  await shopper.getByRole("button", { name: "Send me a code" }).click();
  await expect(shopper.getByRole("heading", { name: "Enter the code" })).toBeVisible();
  await shopper.getByLabel("Code").fill(await smsCodeAfter(from, phone));
  await shopper.getByRole("button", { name: "Sign in" }).click();
  await shopper.waitForURL((url) => url.pathname === "/my-account", { timeout: ROUND_TRIP_MS });
}

test("a shopper gives and withdraws their own consents online", async ({ browser }) => {
  test.setTimeout(LONG_TEST_MS);
  const shopper = await browser.newPage();
  const phone = `0178${String(Date.now()).slice(-SHOPPER_DIGITS)}`;
  await shopperSignIn(shopper, phone);
  await shopper.getByRole("link", { name: "Your choices" }).click();
  await shopper.waitForURL((url) => url.pathname === "/my-account/privacy");
  await expect(shopper.getByRole("heading", { name: "Privacy and messages" })).toBeVisible();

  const sms = shopper.getByRole("switch", { name: "Offers and campaigns on SMS" });
  await expect(sms).not.toBeChecked();
  await sms.click();
  await expect(shopper.getByText("Offers and campaigns on SMS: on")).toBeVisible();
  await expect(sms).toBeChecked();
  const record = shopper.getByRole("region", { name: "Your record" });
  await expect(record.getByText("Gave consent to offers and campaigns on SMS")).toBeVisible();

  await shopper.getByRole("button", { name: "Stop everything optional" }).click();
  await expect(shopper.getByText("Offers, recommendations and points are off")).toBeVisible();
  await expect(sms).not.toBeChecked();
  await expect(
    record.getByText("Withdrew consent to offers and campaigns on every channel"),
  ).toBeVisible();
  await expect(shopper.getByRole("button", { name: "Stop everything optional" })).toBeDisabled();
  await shopper.close();
});
