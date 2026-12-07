import { expect, test } from "@playwright/test";
import type { AnalyticsResultDto, SaleDto } from "@supershop/shared";
import { apiOf, requirePassword, signIn } from "./helpers";
import { FIRST_LOAD_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * Task 7.22 (BIZ-08): the executive dashboard. With the store refreshed for the last 30 days,
 * the owner sees the headline figures, opens the branch that sold most, then its biggest
 * category, then its biggest product and the bills that sold it (with the quantity of the product
 * on each, from the live sales), and climbs back with the drill path. The figures match what the
 * store and the sales list answer for the same question.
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
  // Bills are counted per branch, so a category shows none.
  await expect(
    page.getByRole("region", { name: "Headline figures" }).getByText("Bills"),
  ).toHaveCount(0);

  // Into its biggest product: the bills that sold it.
  const products = await api.post<AnalyticsResultDto>("/analytics/query", {
    dataset: "sales",
    measures: ["netOfReturnsPaisa"],
    dimensions: ["product"],
    from,
    to,
    filters: { branchIds: [top.id], categoryIds: [category.id] },
    sort: { key: "netOfReturnsPaisa", direction: "desc" },
  });
  const product = products.rows.find((row) => row.keys.product?.id)?.keys.product;
  if (!product?.id) throw new Error("The category sold no product");
  await page.getByRole("button", { name: `${product.label}: see its bills` }).click();
  await expect(page.getByRole("heading", { name: "Bills", exact: true })).toBeVisible();
  await expect(path).toContainText(product.label);
  await expect(page.getByRole("link", { name: "Stock card" })).toHaveAttribute(
    "href",
    `/inventory/stock/${product.id}`,
  );
  const branchApi = apiOf(page, () => top.id);
  const sold = await branchApi.get<SaleDto[]>(
    `/sales?variantId=${product.id}&from=${from}&to=${to}&status=all&sort=-soldAt`,
  );
  const first = sold[0];
  if (!first) throw new Error("No bill sold the product");
  expect(first.matched?.qtyMilli).toBeGreaterThan(0);
  const bills = page.getByRole("table", { name: "Bills that sold the product" });
  await expect(bills.getByRole("link", { name: first.invoiceNo })).toHaveAttribute(
    "href",
    `/sales/${first.id}`,
  );

  // Up to the category again: the products are back and the product leaves the address.
  await path.getByRole("button", { name: category.label }).click();
  await expect(page.getByRole("heading", { name: "Products" })).toBeVisible();
  // No "product=" left: "?from=…&category=x" matches none, "&product=x" would.
  // https://regex101.com/?regex=product%3D&testString=%3Ffrom%3D2026-11-08%26category%3Dx
  await expect(page).not.toHaveURL(/product=/);

  // Back up the path.
  await path.getByRole("button", { name: "All branches" }).click();
  await expect(page.getByRole("heading", { name: "Branches" })).toBeVisible();
  // No "branch=" left in the address: "?from=…&to=…" matches none, "&branch=x" would.
  // https://regex101.com/?regex=branch%3D&testString=%3Ffrom%3D2026-11-08%26to%3D2026-12-07
  await expect(page).not.toHaveURL(/branch=/);
});
