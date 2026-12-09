import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { apiOf, requirePassword, signIn } from "./helpers";

/**
 * Task 8.2 web part (D-230). ADM-05: the system health page (the owner's alerts link to
 * /system/health) shows the overall level, the problems and each area; its thresholds sit on the
 * rules page. ADM-03: the data export page picks master tables and downloads a workbook or one
 * table as CSV, with a confirm before identity and bank numbers go out in full. 8.2c (D-235): the
 * health page shows the reports replica (OPS-06) and what is kept for how long (OPS-09); the
 * retention periods sit on the rules page too.
 */
test.beforeEach(requirePassword);
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");

const FIRST_LOAD_MS = 60_000;
const ROUND_TRIP_MS = 30_000;
const LONG_TEST_MS = 180_000;
const OFFLINE_TOO_SHORT = 0;
const OFFLINE_SAVED = 15;
const THRESHOLD_DEFAULTS = {
  terminalOfflineMinutes: 10,
  syncStaleMinutes: 60,
  backupMaxAgeHours: 26,
  restoreTestMaxAgeDays: 35,
  workerSilentMinutes: 10,
};
const OFFLINE_LABEL = "A till is offline after (minutes unseen)";
const THRESHOLD_ERROR =
  "A till offline after 1–1,440 minutes, behind after 5–10,080 minutes; a backup 1–168 hours old, a restore test 1–365 days old, jobs silent 2–1,440 minutes";
const RETENTION_KEY = "security.dataRetention";
const RECORDS_LABEL = "Ended sign-ins, used codes and expired devices kept for (days)";
const RECORDS_DEFAULT_DAYS = 90;
const RECORDS_TOO_SHORT_DAYS = 10;
const RECORDS_SAVED_DAYS = 120;
const RETENTION_ERROR =
  "Sign-in records 30–3,650 days, logs 3–120 months, message text 6–144 months, carts 7–365 days, archive after 13–240 months";
const HEALTH_AREAS = ["API", "Database", "Background jobs", "Backups", "Terminals"] as const;

/**
 * The health page's address: "http://localhost:3100/settings/system-health" matches.
 * https://regex101.com/?regex=%5C%2Fsettings%5C%2Fsystem-health%24&testString=%2Fsettings%2Fsystem-health
 */
const HEALTH_PAGE = /\/settings\/system-health$/;
/**
 * The overall badge: "All working", "Needs attention" and "Critical" match, "Checked" does not.
 * https://regex101.com/?regex=%5E(All%20working%7CNeeds%20attention%7CCritical)%24&testString=Needs%20attention
 */
const LEVEL = /^(All working|Needs attention|Critical)$/;
/**
 * The table count line: "93 of 93 tables · 1,204 rows" matches.
 * https://regex101.com/?regex=%5E%5Cd%2B%20of%20%5Cd%2B%20tables%20%C2%B7%20&testString=93%20of%2093%20tables%20%C2%B7%201%2C204%20rows
 */
const ALL_PICKED = /^(\d+) of \1 tables · /;
/**
 * A workbook name: "master-data-2026-12-09.xlsx" matches, "products.csv" does not.
 * https://regex101.com/?regex=%5Emaster-data-%5Cd%7B4%7D-%5Cd%7B2%7D-%5Cd%7B2%7D%5C.xlsx%24&testString=master-data-2026-12-09.xlsx
 */
const WORKBOOK = /^master-data-\d{4}-\d{2}-\d{2}\.xlsx$/;
/**
 * The CSV of products: "products.csv" and "products-2026-12-09.csv" match, "brands.csv" does not.
 * https://regex101.com/?regex=%5Eproducts.*%5C.csv%24&testString=products-2026-12-09.csv
 */
const PRODUCTS_CSV = /^products.*\.csv$/;

test("system health: the level, the problems and each area", async ({ page }) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  // The owner's alerts link to /system/health.
  await page.goto("/system/health");
  await expect(page).toHaveURL(HEALTH_PAGE, { timeout: FIRST_LOAD_MS });
  await expect(page.getByRole("heading", { name: "System health", level: 1 })).toBeVisible();
  await expect(page.getByText(LEVEL).first()).toBeVisible({ timeout: FIRST_LOAD_MS });
  for (const area of HEALTH_AREAS) {
    await expect(page.getByRole("heading", { name: area, exact: true, level: 2 })).toBeVisible();
  }
  const health = await apiOf(page, () => null).get<{
    problems: { message: string }[];
    backup: { lastSucceededAt: string | null };
  }>("/system/health");
  const [problem] = health.problems;
  if (problem) await expect(page.getByText(problem.message).first()).toBeVisible();
  else await expect(page.getByText("Everything is working")).toBeVisible();
  if (!health.backup.lastSucceededAt) {
    await expect(page.getByText("No backup recorded yet")).toBeVisible();
  }
  // OPS-06: whether reports read a replica. None is set up here, so reports read the main one.
  const database = page.locator("#health-database");
  await expect(database.getByText("Reports replica")).toBeVisible();
  await expect(database.getByText("Not set up; reports read the main database")).toBeVisible();
  // OPS-09: what is kept for how long, grouped by kind, with the law-fixed periods marked.
  const kept = page.locator("#health-retention");
  await expect(kept.getByRole("heading", { name: "Data kept", level: 2 })).toBeVisible();
  const security = kept.getByRole("region", { name: "Security records" });
  const sessions = security.getByRole("listitem").filter({ hasText: "Ended sign-in sessions" });
  await expect(sessions.getByText("90 days", { exact: true })).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  await expect(sessions.getByText("Deleted", { exact: true })).toBeVisible();
  const financial = kept.getByRole("region", { name: "Financial and VAT records" });
  await expect(financial.getByText("12 years (by law)").first()).toBeVisible();
  await expect(kept.getByText("Archive storage.")).toBeVisible();
  await page.getByRole("button", { name: "Check again" }).click();
  await expect(page.getByRole("button", { name: "Check again" })).toBeEnabled({
    timeout: ROUND_TRIP_MS,
  });
  await page.getByRole("link", { name: "Operating rules → Sign-in security" }).click();
  await expect(page.locator("#rules-security")).toBeVisible({ timeout: FIRST_LOAD_MS });
});

test("the health warning thresholds on the rules page", async ({ page }) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const api = apiOf(page, () => null);
  try {
    await page.goto("/settings/rules");
    const row = page
      .locator("#rules-security")
      .getByRole("listitem")
      .filter({ has: page.getByText("System health warnings", { exact: true }) });
    const offline = row.getByLabel(OFFLINE_LABEL);
    await expect(offline).toHaveValue(String(THRESHOLD_DEFAULTS.terminalOfflineMinutes), {
      timeout: FIRST_LOAD_MS,
    });
    await offline.fill(String(OFFLINE_TOO_SHORT));
    await row.getByRole("button", { name: "Save" }).click();
    await expect(row.getByText(THRESHOLD_ERROR)).toBeVisible({ timeout: ROUND_TRIP_MS });
    await offline.fill(String(OFFLINE_SAVED));
    await row.getByRole("button", { name: "Save" }).click();
    await expect(row.getByRole("button", { name: "Save" })).toBeDisabled({
      timeout: ROUND_TRIP_MS,
    });
    const settings =
      await api.get<{ key: string; value: { terminalOfflineMinutes: number } }[]>("/settings");
    const saved = settings.find((setting) => setting.key === "security.healthThresholds");
    expect(saved?.value.terminalOfflineMinutes).toBe(OFFLINE_SAVED);
  } finally {
    await api.put("/settings/security.healthThresholds", { value: THRESHOLD_DEFAULTS });
  }
});

test("the data retention periods on the rules page (OPS-09, D-235)", async ({ page }) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const api = apiOf(page, () => null);
  const before = await api.get<{ key: string; value: unknown }[]>("/settings");
  const original = before.find((setting) => setting.key === RETENTION_KEY)?.value;
  try {
    await page.goto("/settings/rules");
    const row = page
      .locator("#rules-security")
      .getByRole("listitem")
      .filter({ has: page.getByText("Data retention", { exact: true }) });
    const records = row.getByLabel(RECORDS_LABEL);
    await expect(records).toHaveValue(String(RECORDS_DEFAULT_DAYS), { timeout: FIRST_LOAD_MS });
    await records.fill(String(RECORDS_TOO_SHORT_DAYS));
    await row.getByRole("button", { name: "Save" }).click();
    await expect(row.getByText(RETENTION_ERROR)).toBeVisible({ timeout: ROUND_TRIP_MS });
    await records.fill(String(RECORDS_SAVED_DAYS));
    await row.getByRole("button", { name: "Save" }).click();
    await expect(row.getByRole("button", { name: "Save" })).toBeDisabled({
      timeout: ROUND_TRIP_MS,
    });
    const settings =
      await api.get<{ key: string; value: { securityRecordsDays: number } }[]>("/settings");
    const saved = settings.find((setting) => setting.key === RETENTION_KEY);
    expect(saved?.value.securityRecordsDays).toBe(RECORDS_SAVED_DAYS);
  } finally {
    await api.put(`/settings/${RETENTION_KEY}`, { value: original });
  }
});

test("data export: a table as CSV, the workbook with numbers in full", async ({ page }) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  await page.goto("/settings");
  await page.getByRole("link", { name: /^Data export/ }).click();
  await expect(page.getByRole("heading", { name: "Data export", level: 1 })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(page.getByText(ALL_PICKED)).toBeVisible({ timeout: FIRST_LOAD_MS });
  await expect(page.getByRole("checkbox", { name: "Catalog" })).toBeChecked();

  // Nothing picked: no download. CSV with every table: one table only.
  const download = page.getByRole("button", { name: "Download" });
  await page.getByLabel("CSV").check();
  await expect(page.getByText("A CSV file holds one table", { exact: false })).toBeVisible();
  await expect(download).toBeDisabled();
  await page.getByRole("button", { name: "Clear" }).click();
  await expect(page.getByText("Choose at least one table")).toBeVisible();
  await page.getByRole("checkbox", { name: /^Products/ }).check();
  await expect(page.getByRole("checkbox", { name: "Catalog" })).toHaveAttribute(
    "data-state",
    "indeterminate",
  );
  const csvFile = page.waitForEvent("download");
  await download.click();
  const csv = await csvFile;
  expect(csv.suggestedFilename()).toMatch(PRODUCTS_CSV);
  const header = readFileSync(await csv.path(), "utf8").split("\n")[0] ?? "";
  expect(header).toContain("name");

  // The whole workbook with numbers in full asks first.
  await page.getByRole("button", { name: "Select all" }).click();
  await page.getByLabel("Workbook (XLSX)").check();
  await page.getByLabel("In full").check();
  await download.click();
  const confirm = page.getByRole("dialog");
  await expect(confirm.getByRole("heading", { name: "Export numbers in full?" })).toBeVisible();
  const workbookFile = page.waitForEvent("download");
  await confirm.getByRole("button", { name: "Download with full numbers" }).click();
  expect((await workbookFile).suggestedFilename()).toMatch(WORKBOOK);
});
