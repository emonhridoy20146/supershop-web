import { expect, test, type Page } from "@playwright/test";
import { apiOf, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Phase 8 exit check, web side (docs/PROGRESS.md): the hardening reaches the screens. Every page
 * carries the browser protections; a customer's mobile number is sealed at rest yet found by its
 * last digits; the master data export masks it unless asked in full; the data map says what is
 * encrypted at rest; a legal hold on the customer stops erasure and shows on System health; once
 * released, the customer is erased and the record says so.
 *
 * Everything is made fresh (one customer, one hold), so the check runs against a shared database;
 * the two-person release rule is put back as it was. Each run makes two data exports (the API
 * allows ten an hour per user).
 * Run: E2E_EXIT_CHECK=1 pnpm exec playwright test e2e/exit-phase8.spec.ts.
 */
test.skip(!process.env.E2E_EXIT_CHECK, "Set E2E_EXIT_CHECK=1 to run the phase-8 exit check");
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");
test.beforeAll(requirePassword);

const TEST_MS = 240_000;
const FIRST_LOAD_MS = 60_000;
const ROUND_TRIP_MS = 20_000;
/** The stamp's last digits make a mobile number of its own: 017 + 8 digits. */
const PHONE_DIGITS = 8;
/** The masked export keeps only the last four characters of a number. */
const MASKED_TAIL = -4;
const HTTP_OK = 200;
const TWO_PERSON_KEY = "security.legalHoldTwoPersonRelease";

/**
 * The retention card's hold line: matches "1 legal hold is active" and "3 legal holds are
 * active", not "No legal hold is active".
 * Try it: https://regex101.com/?flavor=javascript&regex=%5Cd%2B%20legal%20holds%3F%20%28is%7Care%29%20active&testString=1%20legal%20hold%20is%20active%0A3%20legal%20holds%20are%20active%0ANo%20legal%20hold%20is%20active
 */
const HOLDS_ACTIVE = /\d+ legal holds? (is|are) active/;
/**
 * A script nonce in the policy: matches "'nonce-AbC9+/='", not "'self'".
 * Try it: https://regex101.com/?flavor=javascript&regex=%27nonce-%28%5B%5E%27%5D%2B%29%27&testString=script-src%20%27nonce-AbC9%2B%2F%3D%27%20%27strict-dynamic%27%0Ascript-src%20%27self%27
 */
const NONCE = /'nonce-([^']+)'/;

type Setting = { key: string; value: unknown };
type Me = { branches: { id: string }[] };

/** One customer's line of a CSV export, found by the customer's id. */
async function exportLine(page: Page, customerId: string, personal: "masked" | "full") {
  const origin = new URL(page.url()).origin;
  const response = await page.request.get(
    `${origin}/api/v1/data-exports/master?tables=customers&format=csv&personal=${personal}`,
    { headers: { Origin: origin, "X-Client": "web" } },
  );
  expect(response.status(), `${personal} export`).toBe(HTTP_OK);
  const text = await response.text();
  const [header = ""] = text.split("\n");
  const line = text.split("\n").find((row) => row.includes(customerId)) ?? "";
  return { header, line };
}

test("phase 8: protections, sealed numbers found and exported, legal hold, erasure", async ({
  page,
}) => {
  test.setTimeout(TEST_MS);

  // 8.4: the browser protections on a signed-in page.
  await signIn(page);
  const response = await page.goto("/dashboard");
  const headers = response?.headers() ?? {};
  expect(NONCE.exec(headers["content-security-policy"] ?? "")?.[1] ?? "").not.toBe("");
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["cross-origin-opener-policy"]).toBe("same-origin");

  const owner = apiOf(page, () => null);
  const me = await owner.get<Me>("/auth/me");
  const branchId = me.branches[0]?.id ?? null;
  const api = apiOf(page, () => branchId);
  const stamp = String(Date.now());
  const phone = `017${stamp.slice(-PHONE_DIGITS)}`;
  const customer = await api.post<{ id: string; name: string }>("/customers", {
    id: uuidv7(),
    name: `E2E exit 8 ${stamp}`,
    phone,
  });

  // CUS-12: the number is sealed at rest, and the list still finds it by its last digits.
  await page.goto("/customers");
  await page
    .getByPlaceholder("Search name, phone or code")
    .fill(phone.slice(-PHONE_DIGITS), { timeout: FIRST_LOAD_MS });
  await expect(page.getByRole("row").filter({ hasText: customer.name })).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });

  // 8.2 / CUS-12: the master export opens the number only when asked in full.
  const masked = await exportLine(page, customer.id, "masked");
  expect(masked.line).not.toBe("");
  expect(masked.line).not.toContain(phone);
  expect(masked.line).toContain(phone.slice(MASKED_TAIL));
  expect(masked.header).not.toContain("phone_hash");
  const full = await exportLine(page, customer.id, "full");
  expect(full.line).toContain(phone);

  // 8.E1: the data map says the customer's number is encrypted at rest.
  await page.goto("/compliance/privacy/data-map");
  await expect(page.getByRole("heading", { name: "Personal data map" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByRole("combobox", { name: "At rest" }).click();
  await page.getByRole("option", { name: "Encrypted at rest", exact: true }).click();
  await expect(page.getByRole("row").filter({ hasText: "customers.phone_enc" })).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: "Stored as written" })).toHaveCount(0);

  // 8.E2: a legal hold on the customer stops erasure and shows on System health.
  const settings = await owner.get<Setting[]>("/settings");
  const original = settings.find((setting) => setting.key === TWO_PERSON_KEY)?.value;
  const hold = await owner.post<{ id: string }>("/legal-holds", {
    id: uuidv7(),
    subjectType: "customer",
    subjectId: customer.id,
    documentType: null,
    periodFrom: "2026-01-01",
    periodTo: null,
    reference: `E2E-EXIT8-${stamp}`,
    reason: "Kept for the phase-8 exit check.",
  });
  try {
    await page.goto(`/customers/${customer.id}`);
    await page.getByRole("tab", { name: "Privacy" }).click({ timeout: FIRST_LOAD_MS });
    await expect(page.getByText("Erasure is not possible yet")).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
    await expect(page.getByText("A legal hold is on this customer.")).toBeVisible();
    await page.goto("/system/health");
    await expect(page.locator("#health-retention").getByText(HOLDS_ACTIVE)).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });
  } finally {
    await owner.put(`/settings/${TWO_PERSON_KEY}`, { value: false });
    await owner.post(`/legal-holds/${hold.id}/release`, { reason: "End of the exit check." });
    await owner.put(`/settings/${TWO_PERSON_KEY}`, { value: original ?? true });
  }

  // Released: nothing stops erasure, and the customer is erased from their own page.
  await page.goto(`/customers/${customer.id}`);
  await page.getByRole("tab", { name: "Privacy" }).click({ timeout: FIRST_LOAD_MS });
  await expect(page.getByText("Nothing stops erasure")).toBeVisible({ timeout: ROUND_TRIP_MS });
  await page.getByRole("button", { name: "Erase the customer" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Why the customer is erased").fill("Asked at the counter; on paper.");
  await dialog.getByRole("button", { name: "Erase customer" }).click();
  await expect(dialog).toBeHidden({ timeout: ROUND_TRIP_MS });
  await expect(page.getByText("This customer was erased already.")).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });

  // The erased customer's number is gone from the full export too.
  const after = await exportLine(page, customer.id, "full");
  expect(after.line).not.toContain(phone);
});
