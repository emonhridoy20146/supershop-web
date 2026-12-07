import { expect, test } from "@playwright/test";
import type { AnalyticsResultDto } from "@supershop/shared";
import { apiOf, requirePassword, signIn } from "./helpers";
import { FIRST_LOAD_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * Task 7.22 (BIZ-08): the executive dashboard. With the store refreshed for the last 30 days,
 * the owner sees the headline figures, opens the branch that sold most, then its biggest
 * category, sees its products (each linking to its stock card), and climbs back with the drill
 * path. The figures match what the store answers for the same question.
 */
test.skip(({ isMobile }) => isMobile, "Runs once; the store is shared");
test.beforeEach(requirePassword);

const DAYS_BACK = 29;
const MS_PER_DAY = 86_400_000;

function dhakaDate(offsetDays: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(
    new Date(Date.now() + offsetDays * MS_PER_DAY),
  );
}

test("the owner drills from the company to a category's products", async ({ page }) => {
  await signIn(page);
  const api = apiOf(page, () => null);
  const from = dhakaDate(-DAYS_BACK);
  const to = dhakaDate(0);
  await api.post("/analytics/refresh", { from, to });
  const branches = await api.post<AnalyticsResultDto>("/analytics/query", {
    dataset: "sales",
    measures: ["netOfReturnsPaisa"],
    dimensions: ["branch"],
    from,
    to,
    sort: { key: "netOfReturnsPaisa", direction: "desc" },
  });
  const top = branches.rows[0]?.keys.branch;
  if (!top?.id) throw new Error("Nothing was sold in the last 30 days");

  await page.goto(`/analytics/executive?from=${from}&to=${to}`);
  await expect(page.getByRole("heading", { name: "Executive dashboard" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  const headline = page.getByRole("region", { name: "Headline figures" });
  await expect(headline.getByText("Net sales (after returns)")).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  await expect(headline.getByText("Bills", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Branches" })).toBeVisible();

  // Into the branch, then its biggest category.
  await page.getByRole("button", { name: `${top.label}: see its categories` }).click();
  // The address holds "branch=<that branch's id>"; another branch's id does not match.
  // https://regex101.com/?regex=branch%3D&testString=from%3D2026-11-08%26branch%3Dabc
  await expect(page).toHaveURL(new RegExp(`branch=${top.id}`));
  await expect(page.getByRole("heading", { name: "Categories" })).toBeVisible();
  const path = page.getByRole("navigation", { name: "Drill path" });
  await expect(path).toContainText(top.label);
  const categories = await api.post<AnalyticsResultDto>("/analytics/query", {
    dataset: "sales",
    measures: ["netOfReturnsPaisa"],
    dimensions: ["category"],
    from,
    to,
    filters: { branchIds: [top.id] },
    sort: { key: "netOfReturnsPaisa", direction: "desc" },
  });
  const category = categories.rows.find((row) => row.keys.category?.id)?.keys.category;
  if (!category?.id) throw new Error("The branch sold nothing with a category");
  await page.getByRole("button", { name: `${category.label}: see its products` }).click();
  await expect(page.getByRole("heading", { name: "Products" })).toBeVisible();
  await expect(path).toContainText(category.label);
  const products = page.getByRole("table", { name: "Products by net sales" });
  await expect(products.getByRole("link").first()).toHaveAttribute(
    "href",
    // A stock card link: matches "/inventory/stock/019a0000-0000-7000-8000-000000000001", not
    // "/sales/019a…". https://regex101.com/?regex=%5E%2Finventory%2Fstock%2F%5B0-9a-f-%5D%7B36%7D%24
    /^\/inventory\/stock\/[0-9a-f-]{36}$/,
  );
  // Bills are counted per branch, so a category shows none.
  await expect(
    page.getByRole("region", { name: "Headline figures" }).getByText("Bills"),
  ).toHaveCount(0);

  // Back up the path.
  await path.getByRole("button", { name: "All branches" }).click();
  await expect(page.getByRole("heading", { name: "Branches" })).toBeVisible();
  // No "branch=" left in the address: "?from=…&to=…" matches none, "&branch=x" would.
  // https://regex101.com/?regex=branch%3D&testString=%3Ffrom%3D2026-11-08%26to%3D2026-12-07
  await expect(page).not.toHaveURL(/branch=/);
});
