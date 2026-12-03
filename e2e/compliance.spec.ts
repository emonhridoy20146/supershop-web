import { expect, test } from "@playwright/test";
import { apiOf, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Task 6.E9 on the D-155 API (CMP-01…05): a site's trade licence is added close to expiry, so its
 * renewal task opens; someone takes the task and records the renewal, which retires the old
 * licence and closes the task. A scale whose verification lapsed shows the site as operating with
 * something expired until a new verification is recorded. An inspection with a fine and a
 * follow-up is recorded, the fine paid and the follow-up closed. The filing calendar lists what is
 * due (nothing is marked filed here: filings stay on the shared database).
 */
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");

const PDF = Buffer.from(
  "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n",
);
const iso = (ms: number) => new Date(ms + 6 * 3_600_000).toISOString().slice(0, 10);
const day = 86_400_000;

test("licence renewal, lapsed scale re-verified, inspection fine paid, calendar", async ({
  page,
}) => {
  requirePassword();
  test.setTimeout(300_000);
  await signIn(page);
  const me = await apiOf(page, () => null).get<{
    branches: { id: string; code: string; name: string }[];
  }>("/auth/me");
  const branch = me.branches[0];
  if (!branch) throw new Error("No branch");
  const api = apiOf(page, () => branch.id);
  const stamp = Date.now().toString(36).toUpperCase().slice(-6);
  const site = `${branch.code} · ${branch.name}`;

  // CMP-01/02: a trade licence 20 days from expiry opens its renewal task.
  await page.goto("/compliance/licences/new");
  await page.locator("#licence-kind").click();
  await page.getByRole("option", { name: "Trade licence", exact: true }).click();
  await page.locator("#licence-title").fill(`Trade licence ${stamp}`);
  await page.locator("#licence-number").fill(`TL-${stamp}-1`);
  await page.locator("#licence-authority").fill("Dhaka South City Corporation");
  await page.locator("#licence-branch").click();
  await page.getByRole("option", { name: site }).click();
  await page.locator("#licence-issued").fill(iso(Date.now() - 345 * day));
  await page.locator("#licence-expires").fill(iso(Date.now() + 20 * day));
  await page.locator('input[type="file"]').setInputFiles({
    name: "trade-licence.pdf",
    mimeType: "application/pdf",
    buffer: PDF,
  });
  await expect(page.getByRole("list", { name: "Scans attached" })).toContainText(
    "trade-licence.pdf",
  );
  await page.getByRole("button", { name: "Add licence" }).click();
  await expect(page).toHaveURL(/\/compliance\/licences\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  const oldUrl = page.url();
  await expect(page.getByText("Renew soon").first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Scan 1" })).toBeVisible();

  // The daily renewal job opens the task; run it now rather than wait for 08:50.
  await api.post("/jobs/compliance-renewals/run", {});
  await page.goto("/compliance/tasks");
  const task = page.getByRole("row").filter({ hasText: `Trade licence ${stamp}` });
  await expect(async () => {
    await page.reload();
    await expect(task).toContainText("Nobody yet", { timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await task.getByRole("cell").nth(2).click();
  await page.getByRole("dialog").getByRole("button", { name: "Take it" }).click();
  await expect(task).not.toContainText("Nobody yet");

  await page.goto(oldUrl);
  await page.getByRole("button", { name: "Record the renewal" }).click();
  await expect(page.getByText(`Renewing Trade licence ${stamp}`)).toBeVisible();
  await expect(page.locator("#licence-title")).toHaveValue(`Trade licence ${stamp}`);
  await page.locator("#licence-number").fill(`TL-${stamp}-2`);
  await page.locator("#licence-issued").fill(iso(Date.now()));
  await page.locator("#licence-expires").fill(iso(Date.now() + 385 * day));
  await page.getByRole("button", { name: "Record the renewal" }).click();
  await expect(page.getByText("Renewal recorded")).toBeVisible();
  await expect(page.getByText("Valid", { exact: true }).first()).toBeVisible();
  await page.goto(oldUrl);
  await expect(page.getByText("Renewed", { exact: true }).first()).toBeVisible();
  await page.goto("/compliance/tasks?status=done");
  await expect(page.getByRole("row").filter({ hasText: `Trade licence ${stamp}` })).toContainText(
    "Done",
  );

  // CMP-03: a scale whose verification lapsed puts the site on the overview until re-verified.
  await page.goto("/compliance/scales/new");
  await page.locator("#scale-branch").click();
  await page.getByRole("option", { name: site }).click();
  await page.locator("#scale-serial").fill(`SC-${stamp}`);
  await page.locator("#scale-make").fill("CAS");
  await page.locator("#scale-capacity").fill("30");
  await page.locator("#scale-location").fill("Produce counter");
  await page.locator("#scale-verification").fill(`BSTI-${stamp}-1`);
  await page.locator("#scale-verified").fill(iso(Date.now() - 400 * day));
  await page.locator("#scale-expires").fill(iso(Date.now() - 35 * day));
  await page.getByRole("button", { name: "Add scale" }).click();
  await expect(page).toHaveURL(/\/compliance\/scales\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  await expect(page.getByText("Expired", { exact: true }).first()).toBeVisible();
  await page.goto("/compliance");
  const expired = page
    .getByRole("list", { name: "Sites with something expired" })
    .getByRole("listitem")
    .filter({ hasText: site });
  await expect(expired).toContainText(`Scale SC-${stamp}`);
  await expired.getByRole("link", { name: `Scale SC-${stamp}` }).click();
  await page.getByRole("button", { name: "Record a verification" }).click();
  const verify = page.getByRole("dialog");
  await verify.locator("#verify-no").fill(`BSTI-${stamp}-2`);
  await verify.locator("#verify-expires").fill(iso(Date.now() + 365 * day));
  await verify.getByRole("button", { name: "Record" }).click();
  await expect(page.getByText("Verification recorded")).toBeVisible();
  await expect(page.getByRole("list", { name: "Verifications" }).getByRole("listitem")).toHaveCount(
    2,
  );
  await page.goto("/compliance");
  await expect(page.getByText(`Scale SC-${stamp}`)).toHaveCount(0);

  // CMP-04: an inspection with a ৳5,000 fine and a follow-up; the fine is paid, the follow-up closed.
  const safe = await api.post<{ id: string; name: string }>("/cash-accounts", {
    id: uuidv7(),
    type: "bank",
    name: `E2E Fines Bank ${stamp}`,
    branchId: branch.id,
    bankName: "Test Bank",
    accountNo: `FINE-${stamp}`,
    openingBalancePaisa: 10_000_000,
  });
  await page.goto("/compliance/inspections/new");
  await page.locator("#inspection-branch").click();
  await page.getByRole("option", { name: site }).click();
  await page.locator("#inspection-authority").click();
  await page.getByRole("option", { name: "Consumer rights (DNCRP)" }).click();
  await page.locator("#inspection-case").fill(`DNCRP-${stamp}`);
  await page.locator("#inspection-findings").fill("Price tags missing on three shelves.");
  await page.locator("#inspection-outcome").click();
  await page.getByRole("option", { name: "Fined", exact: true }).click();
  await page.getByRole("button", { name: "Record inspection" }).click();
  await expect(page.getByText("Enter the fine")).toBeVisible();
  await page.locator("#inspection-fine").fill("5000");
  await page.locator("#inspection-follow").fill(iso(Date.now() + 7 * day));
  await page.getByRole("button", { name: "Record inspection" }).click();
  await expect(page).toHaveURL(/\/compliance\/inspections\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  await expect(page.getByText("Fine unpaid")).toBeVisible();
  await page.getByRole("button", { name: "Record the fine paid" }).click();
  const pay = page.getByRole("dialog");
  await pay.locator("#fine-account").click();
  await page
    .getByRole("option", { name: new RegExp(safe.name) })
    .first()
    .click();
  await pay.locator("#fine-reference").fill(`RCPT-${stamp}`);
  await pay.getByRole("button", { name: "Record payment" }).click();
  await expect(page.getByText("Fine recorded as paid")).toBeVisible();
  await expect(page.getByText("Fine unpaid")).toHaveCount(0);
  await page.getByRole("button", { name: "Close the follow-up" }).click();
  const close = page.getByRole("dialog");
  await close
    .locator("#follow-note")
    .fill("Price tags put on every shelf; checked by the manager.");
  await close.getByRole("button", { name: "Close follow-up" }).click();
  await expect(page.getByText("Follow-up closed")).toBeVisible();
  await expect(page.getByText(/^Closed \d/)).toBeVisible();

  // CMP-05: the calendar lists what is due; marking is opened and left (filings stay).
  await page.goto("/compliance/calendar");
  await expect(page.getByRole("table", { name: "Filings" })).toContainText(
    "VAT return (Mushak-9.1)",
  );
  const mark = page.getByRole("button", { name: /^Mark VAT return/ }).first();
  if (await mark.count()) {
    await mark.click();
    await expect(
      page.getByRole("dialog").getByRole("heading", { name: "Mark as filed" }),
    ).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
  }
});
