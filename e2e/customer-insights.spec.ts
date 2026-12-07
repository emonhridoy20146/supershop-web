import { expect, test } from "@playwright/test";
import type { CustomerDto, CustomerInsightsDto } from "@supershop/shared";
import { apiOf, requirePassword, signIn } from "./helpers";
import { FIRST_LOAD_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * Task 7.18 (MKT-11): the customer 360 view. The owner opens a customer who has bought and reads
 * the Insights tab — visits over 30/90/365 days, the average bill, the last 12 months and
 * lifetime, top categories and products and the channels match the API — and a customer who has
 * never bought sees the empty state.
 */
test.skip(({ isMobile }) => isMobile, "Runs once; reads shared figures");
test.beforeEach(requirePassword);

const PAISA_PER_TAKA = 100;
const FRACTION_DIGITS = 2;
const PAGE_SIZE = 100;

/** "৳1,234.50" as the screen shows money (whole paisa, not negative). */
function shownTaka(amountPaisa: number): string {
  const whole = Math.trunc(amountPaisa / PAISA_PER_TAKA).toLocaleString("en-US");
  const fraction = String(amountPaisa % PAISA_PER_TAKA).padStart(FRACTION_DIGITS, "0");
  return `৳${whole}.${fraction}`;
}

function bought(insights: CustomerInsightsDto): boolean {
  return insights.lastVisitOn !== null || insights.lifetimeValuePaisa > 0;
}

test("the owner reads a customer's buying pattern", async ({ page }) => {
  await signIn(page);
  const api = apiOf(page, () => null);
  const customers = await api.get<CustomerDto[]>(`/customers?pageSize=${PAGE_SIZE}`);
  const patterns = await Promise.all(
    customers.map(async (customer) => ({
      customer,
      insights: await api.get<CustomerInsightsDto>(`/customers/${customer.id}/insights`),
    })),
  );
  const buyer = patterns.find((entry) => bought(entry.insights));
  const newcomer = patterns.find((entry) => !bought(entry.insights))?.customer;
  if (!buyer || !newcomer) throw new Error("Needs one customer who has bought and one who has not");
  const { customer, insights } = buyer;

  await page.goto(`/customers/${customer.id}`);
  await expect(page.getByRole("heading", { name: customer.name })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByRole("tab", { name: "Insights" }).click();
  const panel = page.getByRole("tabpanel", { name: "Insights" });

  const { days30, days90, days365 } = insights.visits;
  await expect(
    panel.getByText(`${days30} in 30 days · ${days90} in 90 · ${days365} in a year`),
  ).toBeVisible({ timeout: ROUND_TRIP_MS });
  if (insights.averageBasketPaisa !== null)
    await expect(panel.getByText(shownTaka(insights.averageBasketPaisa)).first()).toBeVisible();
  await expect(panel.getByText(`Lifetime ${shownTaka(insights.lifetimeValuePaisa)}`)).toBeVisible();
  if (insights.preferredBranch)
    await expect(panel.getByText(insights.preferredBranch.name).first()).toBeVisible();

  const category = insights.topCategories[0];
  if (category)
    await expect(
      panel
        .getByRole("table", { name: "Top categories in the last year" })
        .getByRole("row")
        .filter({ hasText: category.name }),
    ).toContainText(shownTaka(category.salesPaisa));
  const product = insights.topProducts[0];
  if (product)
    await expect(
      panel.getByRole("table", { name: "Top products in the last year" }).getByText(product.sku),
    ).toBeVisible();
  const channelBills = insights.channels.reduce((sum, row) => sum + row.bills, 0);
  await expect(panel.getByRole("table", { name: "Bills by channel" }).getByRole("row")).toHaveCount(
    insights.channels.length + 1,
  );
  expect(channelBills).toBeGreaterThan(0);

  // Someone who has never bought.
  await page.goto(`/customers/${newcomer.id}?tab=insights`);
  await expect(page.getByText("No buying pattern yet")).toBeVisible({ timeout: ROUND_TRIP_MS });
});
