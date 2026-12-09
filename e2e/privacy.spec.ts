import { expect, test, type Page } from "@playwright/test";
import { apiOf, requirePassword, shopperSignIn, signIn, staffUser, uuidv7 } from "./helpers";

/**
 * Task 8.E1 web, parts A–D (CUS-09, CUS-10, CUS-11, CUS-14; D-243): a request for a copy taken
 * from the customer's page, the identity checked, the copy downloaded and the request done; an
 * erasure refused while a legal hold is on the customer and done for another; a breach reported
 * by someone who may only report, then assessed, notified, contained and closed by the owner;
 * the processing register with a new version and retirement; the data map; the three rules; and
 * a customer's own request from their online account. Holds are released in `finally`.
 */
test.beforeEach(requirePassword);
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");

const FIRST_LOAD_MS = 60_000;
const ROUND_TRIP_MS = 20_000;
const LONG_TEST_MS = 240_000;
const PHONE_DIGITS = 8;
const TWO_PERSON_KEY = "security.legalHoldTwoPersonRelease";

/**
 * A request's page: matches "/compliance/privacy/requests/0191f6b4-1c2d-7e3f-8a9b-0c1d2e3f4a5b", not ".../requests/new".
 * Try it: https://regex101.com/?flavor=javascript&regex=%5C%2Fcompliance%5C%2Fprivacy%5C%2Frequests%5C%2F%5B0-9a-f-%5D%7B36%7D%24&testString=%2Fcompliance%2Fprivacy%2Frequests%2F0191f6b4-1c2d-7e3f-8a9b-0c1d2e3f4a5b%0A...%2Frequests%2Fnew
 */
const REQUEST_PAGE = /\/compliance\/privacy\/requests\/[0-9a-f-]{36}$/;
/**
 * A breach's page: matches "/compliance/privacy/breaches/0191f6b4-1c2d-7e3f-8a9b-0c1d2e3f4a5b", not ".../breaches/new".
 * Try it: https://regex101.com/?flavor=javascript&regex=%5C%2Fcompliance%5C%2Fprivacy%5C%2Fbreaches%5C%2F%5B0-9a-f-%5D%7B36%7D%24&testString=%2Fcompliance%2Fprivacy%2Fbreaches%2F0191f6b4-1c2d-7e3f-8a9b-0c1d2e3f4a5b%0A...%2Fbreaches%2Fnew
 */
const BREACH_PAGE = /\/compliance\/privacy\/breaches\/[0-9a-f-]{36}$/;
/**
 * An activity's page: matches "/compliance/privacy/register/0191f6b4-1c2d-7e3f-8a9b-0c1d2e3f4a5b", not ".../register/new".
 * Try it: https://regex101.com/?flavor=javascript&regex=%5C%2Fcompliance%5C%2Fprivacy%5C%2Fregister%5C%2F%5B0-9a-f-%5D%7B36%7D%24&testString=%2Fcompliance%2Fprivacy%2Fregister%2F0191f6b4-1c2d-7e3f-8a9b-0c1d2e3f4a5b%0A...%2Fregister%2Fnew
 */
const ACTIVITY_PAGE = /\/compliance\/privacy\/register\/[0-9a-f-]{36}$/;
/**
 * A breach number: matches "Reported as BRC-MN-2026-000004", not "Reported as DSR-MN-2026-000004".
 * Try it: https://regex101.com/?flavor=javascript&regex=%5EReported%20as%20BRC-&testString=Reported%20as%20BRC-MN-2026-000004%0AReported%20as%20DSR-MN-2026-000004
 */
const BREACH_NUMBER = /^Reported as BRC-/;
/**
 * A request number: matches "DSR-MN-2026-000012", not "BRC-MN-2026-000012".
 * Try it: https://regex101.com/?flavor=javascript&regex=DSR-&testString=DSR-MN-2026-000012%0ABRC-MN-2026-000012
 */
const REQUEST_NUMBER = /DSR-/;
/**
 * The copy's file: matches "DSR-MN-2026-000012.xlsx", not "DSR-MN-2026-000012.csv".
 * Try it: https://regex101.com/?flavor=javascript&regex=%5C.xlsx%24&testString=DSR-MN-2026-000012.xlsx%0ADSR-MN-2026-000012.csv
 */
const WORKBOOK = /\.xlsx$/;

type Setting = { key: string; value: unknown };
type Me = { branches: { id: string }[] };

async function choose(page: Page, field: string, option: string) {
  await page.getByRole("combobox", { name: field }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

/** Runs a page-header action, from its button or from the "More actions" menu. */
async function headerAction(page: Page, name: string) {
  const button = page.getByRole("button", { name, exact: true });
  if (await button.isVisible()) return button.click();
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name }).click();
}

const phoneOf = (prefix: string) => `${prefix}${String(Date.now()).slice(-PHONE_DIGITS)}`;

test("data requests: a copy from the customer's page, erasure blocked by a hold and done", async ({
  page,
}) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const owner = apiOf(page, () => null);
  const me = await owner.get<Me>("/auth/me");
  const branchId = me.branches[0]?.id ?? null;
  const api = apiOf(page, () => branchId);
  const stamp = Date.now();
  const customer = await api.post<{ id: string; name: string }>("/customers", {
    id: uuidv7(),
    name: `E2E privacy ${stamp}`,
    phone: phoneOf("017"),
  });

  // The customer's Privacy tab: nothing stops erasure; a request is taken from there.
  await page.goto(`/customers/${customer.id}`);
  await page.getByRole("tab", { name: "Privacy" }).click({ timeout: FIRST_LOAD_MS });
  await expect(page.getByText("Nothing stops erasure")).toBeVisible();
  await expect(page.getByText("No data requests")).toBeVisible();
  await page.getByRole("button", { name: "Take a data request" }).click();
  await expect(page.getByRole("heading", { name: "Take a data request" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Customer" })).toContainText(customer.name);
  // Submit stays off until something is entered; then what is missing is said.
  await expect(page.getByRole("button", { name: "Record request" })).toBeDisabled();
  await choose(page, "Asks for", "Copy of my data");
  await expect(page.getByText("Download the copy below and give it")).toBeVisible();
  await page.getByRole("button", { name: "Record request" }).click();
  await expect(page.getByText("Write what the customer asked, in their words")).toBeVisible();
  await page.getByLabel("What the customer asked").fill("Wants everything the shop holds.");
  await page.getByRole("button", { name: "Record request" }).click();
  await expect(page).toHaveURL(REQUEST_PAGE, { timeout: ROUND_TRIP_MS });
  await expect(
    page.getByRole("heading", { name: `Copy of my data · ${customer.name}` }),
  ).toBeVisible();
  await expect(page.getByText("Check who is asking first")).toBeVisible();
  await expect(page.getByRole("button", { name: "Download the copy (Excel)" })).toBeHidden();

  // The identity check, then the copy and the answer.
  await page.getByRole("button", { name: "Check identity" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Identity checked" }).click();
  await expect(dialog.getByText("Choose how the identity was checked")).toBeVisible();
  await choose(page, "How it was checked", "Photo ID seen in person");
  await dialog.getByLabel("What was seen").fill("NID ending 4821");
  await dialog.getByRole("button", { name: "Identity checked" }).click();
  await expect(dialog).toBeHidden({ timeout: ROUND_TRIP_MS });
  await expect(page.getByText("Photo ID seen in person ·")).toBeVisible();
  const file = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download the copy (Excel)" }).click();
  expect((await file).suggestedFilename()).toMatch(WORKBOOK);
  await page.getByRole("button", { name: "Mark done" }).click();
  await dialog.getByLabel("What was done").fill("Printed and handed over at the counter.");
  await dialog.getByRole("button", { name: "Mark done" }).click();
  await expect(dialog).toBeHidden({ timeout: ROUND_TRIP_MS });
  await expect(
    page.getByText("Printed and handed over at the counter.", { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Mark done" })).toBeHidden();

  // The list, done requests included.
  await page.goto("/compliance/privacy/requests");
  await choose(page, "Status", "Done");
  await expect(page.getByRole("row").filter({ hasText: customer.name })).toContainText(
    "Copy of my data",
    { timeout: ROUND_TRIP_MS },
  );

  // Erasure: refused while a legal hold is on the customer.
  const held = await api.post<{ id: string; name: string }>("/customers", {
    id: uuidv7(),
    name: `E2E held ${stamp}`,
    phone: phoneOf("018"),
  });
  const settings = await owner.get<Setting[]>("/settings");
  const original = settings.find((setting) => setting.key === TWO_PERSON_KEY)?.value;
  const hold = await owner.post<{ id: string }>("/legal-holds", {
    id: uuidv7(),
    subjectType: "customer",
    subjectId: held.id,
    documentType: null,
    periodFrom: "2026-01-01",
    periodTo: null,
    reference: `E2E-PRIV-${stamp}`,
    reason: "Kept for the privacy e2e test.",
  });
  try {
    const blocked = await api.post<{ id: string }>("/privacy/requests", {
      id: uuidv7(),
      customerId: held.id,
      type: "erasure",
      channel: "letter",
      details: "Please erase me.",
    });
    await api.post(`/privacy/requests/${blocked.id}/verify`, {
      method: "signed_letter_with_id",
      note: "Letter with NID copy",
    });
    await page.goto(`/compliance/privacy/requests/${blocked.id}`);
    await expect(page.getByText("Erasure is not possible yet")).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });
    await expect(page.getByText("A legal hold is on this customer.")).toBeVisible();
    await page.getByRole("button", { name: "Mark done" }).click();
    await expect(dialog.getByRole("heading", { name: "Erase the customer's data" })).toBeVisible();
    await dialog.getByLabel("Note for the record").fill("Erased on the customer's letter.");
    await dialog.getByRole("button", { name: "Erase and mark done" }).click();
    await expect(dialog.getByText("The customer cannot be erased")).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await headerAction(page, "Refuse");
    await dialog.getByLabel("Why it is refused").fill("A court case needs these records kept.");
    await dialog.getByRole("button", { name: "Refuse request" }).click();
    await expect(dialog).toBeHidden({ timeout: ROUND_TRIP_MS });
    await expect(
      page.getByText("A court case needs these records kept.", { exact: true }),
    ).toBeVisible();
  } finally {
    await owner.put(`/settings/${TWO_PERSON_KEY}`, { value: false });
    await owner.post(`/legal-holds/${hold.id}/release`, { reason: "End of the e2e test." });
    await owner.put(`/settings/${TWO_PERSON_KEY}`, { value: original ?? true });
  }

  // Erasure done from the customer's own page.
  const leaving = await api.post<{ id: string; name: string }>("/customers", {
    id: uuidv7(),
    name: `E2E leaving ${stamp}`,
    phone: phoneOf("019"),
  });
  await page.goto(`/customers/${leaving.id}`);
  await page.getByRole("tab", { name: "Privacy" }).click({ timeout: FIRST_LOAD_MS });
  await page.getByRole("button", { name: "Erase the customer" }).click();
  await expect(dialog.getByText("Nothing stops erasure")).toBeVisible();
  await dialog.getByRole("button", { name: "Erase customer" }).click();
  await expect(dialog.getByText("Write why the customer is erased")).toBeVisible();
  await dialog.getByLabel("Why the customer is erased").fill("Asked by phone; recorded on paper.");
  await dialog.getByRole("button", { name: "Erase customer" }).click();
  await expect(dialog).toBeHidden({ timeout: ROUND_TRIP_MS });
  await expect(page.getByText("This customer was erased already.")).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
});

test("a breach reported by staff is assessed, notified, contained and closed", async ({
  browser,
  page,
}) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const me = await apiOf(page, () => null).get<Me>("/auth/me");
  const branchId = me.branches[0]?.id;
  if (!branchId) throw new Error("The owner has no branch");
  const title = `E2E lost register ${Date.now()}`;

  // Someone who may only report: the form, its checks, and a confirmation without the list.
  const staff = await staffUser(browser, page, branchId, {
    roleKey: "e2e-breach-reporter",
    permissions: ["breach.report"],
    label: "breach reporter",
  });
  await staff.getByRole("link", { name: "Report a data breach" }).click({ timeout: FIRST_LOAD_MS });
  await expect(staff.getByRole("heading", { name: "Report a data breach" })).toBeVisible();
  await expect(staff.getByRole("button", { name: "Report breach" })).toBeDisabled();
  await staff.getByLabel("In a few words").fill(title);
  await staff.getByRole("button", { name: "Report breach" }).click();
  await expect(
    staff.getByText("Describe what happened, what data and how you found out"),
  ).toBeVisible();
  await staff
    .getByRole("textbox", { name: "What happened", exact: true })
    .fill("The credit register with 40 customers' phones was left at the bus stand.");
  await staff.getByRole("checkbox", { name: "Contact (phone, email)" }).check();
  await staff.getByRole("button", { name: "Report breach" }).click();
  await expect(staff.getByText(BREACH_NUMBER)).toBeVisible({ timeout: ROUND_TRIP_MS });
  await staff.context().close();

  // The owner works it through.
  await page.goto("/compliance/privacy/breaches");
  await page.getByRole("row").filter({ hasText: title }).click({ timeout: FIRST_LOAD_MS });
  await expect(page).toHaveURL(BREACH_PAGE);
  await expect(page.getByText("If the risk needs it, tell the authority by").first()).toBeVisible();
  const dialog = page.getByRole("dialog");
  await page.getByRole("button", { name: "Assess the risk" }).click();
  await dialog.getByRole("button", { name: "Save assessment" }).click();
  await expect(dialog.getByText("Choose the risk to the people affected")).toBeVisible();
  await choose(
    page,
    "Risk to the people affected",
    "High: the authority and the people affected must be told",
  );
  await dialog.getByRole("textbox", { name: "People affected", exact: true }).fill("40");
  await dialog
    .getByLabel("How the risk was judged")
    .fill("Phone numbers with dues; easy to misuse.");
  await dialog.getByRole("button", { name: "Save assessment" }).click();
  await expect(dialog).toBeHidden({ timeout: ROUND_TRIP_MS });
  await expect(page.getByText("High risk", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Before it can close: Record the breach as contained first."),
  ).toBeVisible();

  await page.getByRole("button", { name: "Record the authority notice" }).click();
  await dialog.getByLabel("Reference").fill(`AUTH-${Date.now()}`);
  await dialog.getByLabel("How it was sent").fill("Emailed the authority's breach form.");
  await dialog.getByRole("button", { name: "Record notice" }).click();
  await expect(dialog).toBeHidden({ timeout: ROUND_TRIP_MS });
  await expect(page.getByText("Authority told").first()).toBeVisible();

  await page.getByRole("button", { name: "Record the notice to people" }).click();
  await choose(page, "How", "SMS");
  await dialog.getByLabel("What they were told").fill("Your phone number may have been seen.");
  await dialog.getByRole("button", { name: "Record notice" }).click();
  await expect(dialog).toBeHidden({ timeout: ROUND_TRIP_MS });

  await page.getByRole("button", { name: "Record it contained" }).click();
  await dialog.getByLabel("What was done").fill("The register was found and is locked away.");
  await dialog.getByRole("button", { name: "Record contained" }).click();
  await expect(dialog).toBeHidden({ timeout: ROUND_TRIP_MS });

  await page.getByRole("button", { name: "Close the breach" }).click();
  await dialog.getByLabel("Lessons learnt").fill("Registers stay in the branch safe.");
  await dialog.getByRole("button", { name: "Close breach" }).click();
  await expect(dialog).toBeHidden({ timeout: ROUND_TRIP_MS });
  await expect(page.getByText("Closed", { exact: true }).first()).toBeVisible();
  await page.getByRole("tab", { name: "Steps taken" }).click();
  await expect(page.getByText("People affected told")).toBeVisible();
  await expect(page.getByText("Registers stay in the branch safe.", { exact: true })).toBeVisible();
});

test("the processing register, the data map and the privacy rules", async ({ page }) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const name = `E2E CCTV ${Date.now()}`;

  await page.goto("/compliance/privacy/register/new");
  await expect(page.getByRole("heading", { name: "Add a processing activity" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(page.getByRole("button", { name: "Add activity" })).toBeDisabled();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill(name);
  await page.getByRole("button", { name: "Add activity" }).click();
  await expect(page.getByText("Write why the data is used")).toBeVisible();
  await choose(page, "Lawful basis", "Legitimate interests");
  await page.getByRole("checkbox", { name: "Customers", exact: true }).check();
  await page.getByRole("checkbox", { name: "Staff", exact: true }).check();
  await page.getByRole("checkbox", { name: "Identity (name, date of birth, ID numbers)" }).check();
  await page.getByLabel("Purpose").fill("Cameras over the tills and the store room.");
  await page.getByLabel("How long it is kept").fill("30 days, longer when an incident is held.");
  await page.getByLabel("How it is protected").fill("Recorder in a locked room; manager access.");
  await page
    .getByLabel("Who receives it")
    .fill("Police, on written request\nCamera maintenance firm");
  await page.getByRole("button", { name: "Add activity" }).click();
  await expect(page).toHaveURL(ACTIVITY_PAGE, { timeout: ROUND_TRIP_MS });
  await expect(page.getByRole("heading", { name })).toBeVisible();
  await expect(page.getByText("Camera maintenance firm", { exact: true })).toBeVisible();

  // A change is a new version with its reason.
  await page.getByRole("button", { name: "Change", exact: true }).click();
  await page
    .getByRole("textbox", { name: "How long it is kept", exact: true })
    .fill("45 days, longer when an incident is held.");
  await page.getByRole("button", { name: "Save new version" }).click();
  await expect(page.getByText("Write what changed and why")).toBeVisible();
  await page
    .getByRole("textbox", { name: "What changed and why", exact: true })
    .fill("Insurer asks for 45 days.");
  await page.getByRole("button", { name: "Save new version" }).click();
  await expect(page).toHaveURL(ACTIVITY_PAGE, { timeout: ROUND_TRIP_MS });
  await expect(
    page.getByText("45 days, longer when an incident is held.", { exact: true }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Versions (2)" }).click();
  await expect(page.getByText("Insurer asks for 45 days.", { exact: true })).toBeVisible();

  // Retired, it stays in the register.
  await headerAction(page, "Retire");
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Why it is retired").fill("Cameras replaced by a monitored service.");
  await dialog.getByRole("button", { name: "Retire activity" }).click();
  await expect(dialog).toBeHidden({ timeout: ROUND_TRIP_MS });
  await page.getByRole("tab", { name: "Activity" }).click();
  await expect(page.getByText("Kept in the register until")).toBeVisible();
  await page.goto("/compliance/privacy/register");
  await choose(page, "Status", "Retired");
  await expect(page.getByRole("row").filter({ hasText: name })).toContainText("Retired", {
    timeout: ROUND_TRIP_MS,
  });

  // The data map: what erasure keeps, and why.
  await page.goto("/compliance/privacy/data-map");
  await expect(page.getByRole("heading", { name: "Personal data map" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await choose(page, "On erasure", "Kept");
  await expect(page.getByRole("row").nth(1)).toContainText("Kept");
  await expect(
    page.getByRole("row").filter({ hasText: "Replaced with a placeholder" }),
  ).toHaveCount(0);
  // CUS-12: how each field is kept at rest; customer phones are encrypted.
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await choose(page, "At rest", "Encrypted at rest");
  await expect(page.getByRole("row").nth(1)).toContainText("Encrypted at rest");
  await expect(page.getByRole("row").filter({ hasText: "Stored as written" })).toHaveCount(0);
  await expect(page.getByRole("row").filter({ hasText: "customers.phone_enc" })).toBeVisible();

  await page.goto("/settings/rules");
  await expect(
    page.getByText("Hours to tell the authority about a breach", { exact: true }),
  ).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(page.getByText("Days to answer a data request", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Erase customers inactive for (years)", { exact: true }),
  ).toBeVisible();
});

test("a customer asks for a copy of their data from their account", async ({ browser, page }) => {
  test.setTimeout(LONG_TEST_MS);
  const phone = phoneOf("013");
  const context = await browser.newContext();
  const shopper = await context.newPage();
  await shopperSignIn(shopper, phone);
  await shopper.goto("/my-account/privacy");
  await expect(shopper.getByRole("heading", { name: "Your data", exact: true })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(shopper.getByText("No requests yet")).toBeVisible();
  await shopper.getByRole("button", { name: "Send request" }).click();
  await expect(shopper.getByText("Choose what you want")).toBeVisible();
  await choose(shopper, "I want", "Copy of my data");
  await shopper.getByLabel("Details").fill("Everything you hold about me, please.");
  await shopper.getByRole("button", { name: "Send request" }).click();
  const mine = shopper.getByRole("list", { name: "Your requests" });
  await expect(mine.getByText(REQUEST_NUMBER)).toBeVisible({ timeout: ROUND_TRIP_MS });
  const file = shopper.waitForEvent("download");
  await mine.getByRole("button", { name: "Download your data (Excel)" }).click();
  expect((await file).suggestedFilename()).toMatch(WORKBOOK);
  await context.close();

  // Staff see it as taken from the online account, already checked by the sign-in.
  await signIn(page);
  await page.goto("/compliance/privacy/requests");
  await choose(page, "Status", "Identity checked");
  await expect(page.getByRole("row").filter({ hasText: "Copy of my data" }).first()).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
});
