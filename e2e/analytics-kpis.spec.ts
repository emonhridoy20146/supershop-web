import { expect, test } from "@playwright/test";
import type { BranchDto, KpiProgressDto } from "@supershop/shared";
import { apiOf, requirePassword, signIn } from "./helpers";
import { FIRST_LOAD_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * Task 7.22 (BIZ-10, SRM-06, WMS-12, HRM-12): KPI targets and scorecards. The owner sets a
 * day's net-sales target for a branch in taka, opens it (the API holds the paisa typed), lowers
 * the alert line on its settings tab, turns it off, finds it among the branch targets, and opens
 * the supplier, warehouse and staff scorecards.
 */
test.skip(({ isMobile }) => isMobile, "Runs once; creates a target");
test.beforeEach(requirePassword);

const TARGET_TAKA = "50000";
const TARGET_PAISA = 5_000_000;
const ALERT_PERCENT = "80";
const ALERT_BP = 8_000;
const MS_PER_DAY = 86_400_000;
const SPREAD_DAYS = 3_000;

/** A future day no earlier run has used, so each run sets a target of its own. */
function freshDay(): string {
  const offset = 1 + (Math.floor(Date.now() / 1_000) % SPREAD_DAYS);
  return new Date(Date.now() + offset * MS_PER_DAY).toISOString().slice(0, "yyyy-mm-dd".length);
}

test("the owner sets a KPI target and reads the scorecards", async ({ page }) => {
  await signIn(page);
  const api = apiOf(page, () => null);
  const branches = await api.get<BranchDto[]>("/branches?status=active");
  const branch = branches.find((one) => one.type !== "warehouse");
  if (!branch) throw new Error("No active shop branch");

  await page.goto("/analytics/kpis/new");
  await expect(page.getByRole("heading", { name: "New KPI target" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  // Nothing chosen yet: the form says who is missing and what to type.
  await page.getByRole("button", { name: "Set the target" }).click();
  await expect(page.getByText("Choose who the target is for")).toBeVisible();
  await expect(page.getByText("Enter the target")).toBeVisible();

  await page.getByRole("combobox", { name: "Branch", exact: true }).click();
  await page.getByRole("option", { name: `${branch.code} · ${branch.name}` }).click();
  await page.getByRole("combobox", { name: "Period", exact: true }).click();
  await page.getByRole("option", { name: "A day" }).click();
  const day = freshDay();
  await page.getByLabel("Which one").fill(day);
  await page.getByLabel("Target: Net sales").fill(TARGET_TAKA);
  await page.getByRole("button", { name: "Set the target" }).click();

  // The detail page opens on the new target.
  // https://regex101.com/?regex=%2Fanalytics%2Fkpis%2F%5B0-9a-f-%5D%7B36%7D%24&testString=%2Fanalytics%2Fkpis%2F019a0000-0000-7000-8000-000000000001
  // "/analytics/kpis/019a…0001" matches; "/analytics/kpis/new" does not.
  await expect(page).toHaveURL(/\/analytics\/kpis\/[0-9a-f-]{36}$/, { timeout: ROUND_TRIP_MS });
  const id = new URL(page.url()).pathname.split("/").pop() ?? "";
  const saved = await api.get<KpiProgressDto>(`/analytics/kpis/${id}`);
  expect(saved.target).toBe(TARGET_PAISA);
  expect(saved.subjectRef?.id).toBe(branch.id);
  expect(saved.isActive).toBe(true);
  await expect(page.getByRole("heading", { name: `Net sales: ${branch.name}` })).toBeVisible();

  // Lower the alert line.
  await page.getByRole("tab", { name: "Settings" }).click();
  await page.getByLabel("Alert below (%)").fill(ALERT_PERCENT);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible({ timeout: ROUND_TRIP_MS });
  expect((await api.get<KpiProgressDto>(`/analytics/kpis/${id}`)).alertBelowBp).toBe(ALERT_BP);

  // Turn it off from the header.
  await page.getByRole("button", { name: "Turn off" }).click();
  await expect(page.getByRole("button", { name: "Turn on" })).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  expect((await api.get<KpiProgressDto>(`/analytics/kpis/${id}`)).isActive).toBe(false);

  // The list, narrowed to branch targets at this branch.
  await page.goto("/analytics/kpis");
  await expect(page.getByRole("heading", { name: "KPI targets" })).toBeVisible();
  await page.getByRole("combobox", { name: "For", exact: true }).click();
  await page.getByRole("option", { name: "A branch" }).click();
  // https://regex101.com/?regex=subject%3Dbranch&testString=%3Fsubject%3Dbranch
  // "?subject=branch" matches; "?subject=staff" does not.
  await expect(page).toHaveURL(/subject=branch/);
  // The list shows the targets that cover the "On" day (today unless chosen); this one is ahead.
  await page.getByLabel("On", { exact: true }).fill(day);
  // https://regex101.com/?regex=date%3D%5Cd%7B4%7D-%5Cd%7B2%7D-%5Cd%7B2%7D&testString=%3Fsubject%3Dbranch%26date%3D2026-12-20
  // "date=2026-12-20" matches; a URL without the day does not.
  await expect(page).toHaveURL(new RegExp(`date=${day}`));
  const rows = page.getByRole("row").filter({ hasText: "Net sales" });
  await expect(rows.filter({ hasText: branch.name }).first()).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });

  // The three scorecards.
  await page.goto("/analytics/scorecards");
  await expect(page.getByRole("heading", { name: "Supplier scorecards" })).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  await page.getByRole("link", { name: "Warehouses" }).click();
  await expect(page.getByRole("heading", { name: "Warehouse scorecards" })).toBeVisible();
  await page.getByRole("link", { name: "Staff" }).click();
  await expect(page.getByRole("heading", { name: "Staff performance" })).toBeVisible();
});
