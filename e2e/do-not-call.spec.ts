import { expect, test } from "@playwright/test";
import { apiOf, requirePassword, signIn, staffMember, uuidv7 } from "./helpers";

/**
 * 7.E14 on API 38c40d1 (NTF-06, NTF-07, D-212): the promotional send window and WhatsApp-first
 * on the rules page; the do-not-call list — a number added, an import that reports numbers
 * already listed and lines that are not mobiles, a number taken off with a reason — and a viewer
 * without `sms.dnc.manage` who sees the numbers masked and cannot change the list. A campaign
 * launched while the window is shut lists its recipient as waiting for the window (heldBy, api
 * 4e7dc4e).
 */
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");

const FIRST_LOAD_MS = 60_000;
const ROUND_TRIP_MS = 15_000;
const STAMP_DIGITS = 7;
const LONG_TEST_MS = 240_000;
const WINDOW_KEY = "sms.promoSendWindow";
const DEFAULT_WINDOW = { from: "09:00", to: "20:00" };
const NOON = 12;
const HELD_MOBILE_OFFSET = 2;
/** An hour-long window that does not hold the current Dhaka hour. */
function shutWindow(): { from: string; to: string } {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Dhaka",
      hour: "2-digit",
      hour12: false,
    }).format(new Date()),
  );
  return hour < NOON ? { from: "13:00", to: "14:00" } : { from: "01:00", to: "02:00" };
}

interface SettingRow {
  key: string;
  value: unknown;
  source: string;
}

/** A mobile of the test's own: 019 and seven digits of the clock, shifted by `offset`. */
function testMobile(offset: number): string {
  const digits = String(Date.now() + offset).slice(-STAMP_DIGITS);
  return `0191${digits}`;
}

/** "01912345678" as the list shows it: "01912-345678". */
const PREFIX_DIGITS = 5;
const shown = (phone: string) => `${phone.slice(0, PREFIX_DIGITS)}-${phone.slice(PREFIX_DIGITS)}`;

test.beforeEach(requirePassword);

test("send window on the rules page; do-not-call add, import, take off; masked for a viewer", async ({
  page,
  browser,
}) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const api = apiOf(page, () => null);
  const settings = await api.get<SettingRow[]>("/settings");
  const before = settings.find((setting) => setting.key === WINDOW_KEY);
  try {
    // NTF-06, NTF-07 on the rules page.
    await page.goto("/settings/rules");
    const row = page.getByRole("listitem").filter({ hasText: "Promotional send window" });
    await expect(row).toBeVisible({ timeout: FIRST_LOAD_MS });
    await expect(
      page.getByText("WhatsApp first for receipts and order updates", { exact: true }),
    ).toBeVisible();
    await row.getByLabel("From", { exact: true }).fill("20:00");
    await row.getByLabel("Until", { exact: true }).fill("09:00");
    await row.getByRole("button", { name: "Save" }).click();
    await expect(
      row.getByText("Choose both times; the window ends after it starts, on the same day"),
    ).toBeVisible();
    await row.getByLabel("From", { exact: true }).fill("08:30");
    await row.getByLabel("Until midnight").check();
    await row.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Promotional send window saved")).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
    const saved = await api.get<SettingRow[]>("/settings");
    expect(saved.find((setting) => setting.key === WINDOW_KEY)?.value).toEqual({
      from: "08:30",
      to: "24:00",
    });
  } finally {
    // Back to what it was (its default when never set).
    await api.put(`/settings/${WINDOW_KEY}`, { value: before?.value ?? DEFAULT_WINDOW });
  }

  // The list, from the SMS page.
  const first = testMobile(0);
  const second = testMobile(1);
  await page.goto("/settings/sms");
  await page
    .getByRole("main")
    .getByRole("link", { name: "Do-not-call list" })
    .last()
    .click({ timeout: FIRST_LOAD_MS });
  await expect(page.getByRole("heading", { name: "Do-not-call list" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByRole("button", { name: "Add a number" }).click();
  const add = page.getByRole("dialog", { name: "Add a number" });
  await add.getByLabel("Mobile number").fill("02-9123456");
  await add.getByRole("button", { name: "Add to the list" }).click();
  await expect(add.getByText("Enter a Bangladeshi mobile number")).toBeVisible();
  await add.getByLabel("Mobile number").fill(first);
  await add.getByLabel("Note").fill("Asked at the counter");
  await add.getByRole("button", { name: "Add to the list" }).click();
  await expect(page.getByText(`${shown(first)} is on the do-not-call list`)).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });

  // An import: one new, one already listed, one not a mobile.
  await page.getByRole("button", { name: "Import numbers" }).click();
  const importing = page.getByRole("dialog", { name: "Import numbers" });
  await importing.getByRole("button", { name: "Import" }).click();
  await expect(importing.getByText("Paste at least one number")).toBeVisible();
  await importing.getByLabel("Numbers").fill(`${second}\n12345\n${first}`);
  await expect(importing.getByText("3 read")).toBeVisible();
  await importing.getByRole("button", { name: "Import" }).click();
  await expect(
    importing.getByText("1 added · 1 already on the list · 1 not a mobile number"),
  ).toBeVisible({ timeout: ROUND_TRIP_MS });
  await expect(importing.getByRole("list", { name: "Numbers not imported" })).toContainText(
    "Line 2: 12345",
  );
  await importing.getByRole("button", { name: "Done" }).click();

  // Take the first off, with a reason.
  await page.getByPlaceholder("Search a number").fill(first);
  const table = page.getByRole("table", { name: "Do-not-call list" });
  await expect(table).toContainText(shown(first), { timeout: ROUND_TRIP_MS });
  await table.getByRole("button", { name: `Take off ${shown(first)}` }).click();
  const remove = page.getByRole("dialog");
  await remove.getByRole("button", { name: "Take off the list" }).click();
  await expect(remove.getByText("Say why it comes off the list")).toBeVisible();
  await remove.getByLabel("Why").fill("The customer asked for offers again");
  await remove.getByRole("button", { name: "Take off the list" }).click();
  await expect(page.getByText(`${shown(first)} taken off the do-not-call list`)).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  await expect(table).not.toContainText(shown(first), { timeout: ROUND_TRIP_MS });

  // A viewer without the keeper's permission sees masked numbers and no changes.
  const me = await api.get<{ branches: { id: string }[] }>("/auth/me");
  const branchId = me.branches[0]?.id;
  if (!branchId) throw new Error("The owner has no branch");
  const viewer = await staffMember(browser, page, branchId, {
    roleKey: "e2e-sms-viewer",
    permissions: ["sms.view"],
    label: "SMS viewer",
  });
  await viewer.page.goto("/settings/sms/do-not-call");
  await expect(viewer.page.getByText("Numbers are partly hidden")).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(viewer.page.getByRole("button", { name: "Add a number" })).toHaveCount(0);
  const viewerTable = viewer.page.getByRole("table", { name: "Do-not-call list" });
  await expect(viewerTable).toContainText("*", { timeout: ROUND_TRIP_MS });
  await expect(viewerTable).not.toContainText(shown(second));
});

test("a campaign launched while the send window is shut waits for it", async ({ page }) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const api = apiOf(page, () => null);
  const settings = await api.get<SettingRow[]>("/settings");
  const before = settings.find((setting) => setting.key === WINDOW_KEY);
  const stamp = Date.now();
  try {
    await api.put(`/settings/${WINDOW_KEY}`, { value: shutWindow() });
    const customer = await api.post<{ id: string; name: string }>("/customers", {
      id: uuidv7(),
      name: `E2E held member ${stamp}`,
      phone: testMobile(HELD_MOBILE_OFFSET),
    });
    const segment = await api.post<{ id: string }>("/segments", {
      id: uuidv7(),
      name: `E2E held list ${stamp}`,
      isDynamic: false,
    });
    await api.post(`/segments/${segment.id}/members`, {
      action: "add",
      customerIds: [customer.id],
    });
    const campaign = await api.post<{ id: string }>("/campaigns", {
      id: uuidv7(),
      name: `E2E held ${stamp}`,
      segmentId: segment.id,
      channel: "sms",
      text: "Hello {name}",
    });
    await page.goto(`/marketing/campaigns/${campaign.id}`);
    await page
      .getByRole("button", { name: "Launch", exact: true })
      .click({ timeout: FIRST_LOAD_MS });
    await page.getByRole("dialog").getByRole("button", { name: "Launch" }).click();
    await expect(page.getByRole("button", { name: "Launch", exact: true })).toBeHidden({
      timeout: ROUND_TRIP_MS,
    });
    await page.getByRole("tab", { name: "Results" }).click();
    const row = page
      .getByRole("list", { name: "Recipients" })
      .getByRole("listitem")
      .filter({ hasText: customer.name });
    await expect(row.getByText("Waiting for the send window")).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
  } finally {
    await api.put(`/settings/${WINDOW_KEY}`, { value: before?.value ?? DEFAULT_WINDOW });
  }
});
