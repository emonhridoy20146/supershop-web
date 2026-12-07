import { expect, test } from "@playwright/test";
import type { AnalyticsResultDto, AnalyticsScheduleDto } from "@supershop/shared";
import { productWithStock, requirePassword, signIn } from "./helpers";
import { FIRST_LOAD_MS, LONG_TEST_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * Task 7.22 (BIZ-01, BIZ-02): the analytics workspace. The owner refreshes the reporting store,
 * asks for stock by product, narrows to one new product with "only this", saves the question as
 * a view and opens it again, exports it to Excel, schedules it as an email (a wrong address is
 * caught), sends it now, reopens it from the email's link, and deletes the schedule.
 */
test.skip(({ isMobile }) => isMobile, "Runs once; the store is shared");
test.beforeEach(requirePassword);

const RECEIVED_QTY = "20";
const RECEIVED_MILLI = 20_000;
const RADIX_36 = 36;

function dhakaToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());
}

test("the owner explores, saves, exports and schedules a question", async ({ page }) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const { api, name, variantId } = await productWithStock(page);
  const stamp = Date.now().toString(RADIX_36);
  const today = dhakaToday();

  // Refresh the store for today from the workspace's own dialog.
  await page.goto("/analytics");
  await expect(page.getByRole("heading", { name: "Analytics", exact: true })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Refresh the reporting store" }).click();
  const refresh = page.getByRole("dialog", { name: "Refresh the reporting store" });
  await expect(refresh.getByText("Stock on hand and value")).toBeVisible();
  await refresh.getByLabel("From").fill(today);
  await refresh.getByRole("button", { name: "Refresh" }).click();
  // The toast starts "Refreshed 1 day: …" (not "Refreshed 2 days").
  // https://regex101.com/?regex=%5ERefreshed%201%20day%3A&testString=Refreshed%201%20day%3A%203%20sales
  await expect(page.getByText(/^Refreshed 1 day:/)).toBeVisible({ timeout: ROUND_TRIP_MS });

  // Stock by product, today.
  await page.getByLabel("Look at").click();
  await page.getByRole("option", { name: "Stock on hand and value" }).click();
  await page.getByLabel("Period").click();
  await page.getByRole("option", { name: "Today" }).click();
  await page.getByRole("button", { name: "Remove Category" }).click();
  await expect(page.getByText("The whole period on one line.")).toBeVisible();
  await page.getByLabel("Add a dimension").click();
  await page.getByRole("option", { name: "Product" }).click();
  await page.getByRole("button", { name: `Only ${name}` }).click({ timeout: ROUND_TRIP_MS });
  // The address carries "products=<the variant id>"; one without that id fails.
  // https://regex101.com/?regex=products%3D&testString=%3Fdataset%3Dstock%26products%3Dabc
  const narrowed = new RegExp(`products=${variantId}`);
  await expect(page).toHaveURL(narrowed);
  await expect(page.getByText("Only one product")).toBeVisible();
  const table = page.getByRole("table");
  // The table's last row, "Total 20" (not a product row such as "E2E soap 20").
  // https://regex101.com/?regex=%5ETotal&testString=Total%2020
  await expect(table.getByRole("row", { name: /^Total/ })).toContainText(RECEIVED_QTY);
  const asked = await api.post<AnalyticsResultDto>("/analytics/query", {
    dataset: "stock",
    measures: ["onHandMilli"],
    from: today,
    to: today,
    filters: { variantIds: [variantId] },
  });
  expect(asked.totals.onHandMilli).toBe(RECEIVED_MILLI);

  // Save it as a view, start again and open the view.
  const viewName = `E2E stock ${stamp}`;
  await page.getByRole("button", { name: "Views" }).click();
  await page.getByRole("menuitem", { name: "Save current view…" }).click();
  await page.getByLabel("Name").fill(viewName);
  await page.getByRole("button", { name: "Save view" }).click();
  await expect(page.getByText(`Saved view “${viewName}”`)).toBeVisible();
  await page.goto("/analytics");
  await expect(page.getByText("Only one product")).toHaveCount(0);
  await page.getByRole("button", { name: "Views" }).click();
  await page.getByRole("menuitem", { name: viewName }).click();
  await expect(page).toHaveURL(narrowed);
  await expect(page.getByLabel("Look at")).toContainText("Stock on hand and value");

  // Export to Excel.
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export to Excel" }).click();
  // A spreadsheet name such as "analytics-2026-12-07.xlsx" (not "analytics.csv").
  // https://regex101.com/?regex=%5C.xlsx%24&testString=analytics-2026-12-07.xlsx
  expect((await download).suggestedFilename()).toMatch(/\.xlsx$/);

  // Schedule it.
  await page.getByRole("button", { name: "Email this on a schedule" }).click();
  await expect(page.getByRole("heading", { name: "New scheduled email" })).toBeVisible();
  await expect(page.getByText("Stock on hand and value")).toBeVisible();
  const emailName = `E2E stock email ${stamp}`;
  await page.getByLabel("Name").fill(emailName);
  await page.getByLabel("Send to").fill("owner@example.com, not-an-address");
  await page.getByRole("button", { name: "Schedule the email" }).click();
  await expect(page.getByText("Not an e-mail address: not-an-address")).toBeVisible();
  await page.getByLabel("Send to").fill("owner@example.com");
  await page.getByLabel("How often").click();
  await page.getByRole("option", { name: "Every day" }).click();
  await page.getByRole("button", { name: "Schedule the email" }).click();
  await expect(page.getByRole("heading", { name: emailName })).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  const scheduleId = page.url().split("/").pop() ?? "";
  const saved = await api.get<AnalyticsScheduleDto>(`/analytics/schedules/${scheduleId}`);
  expect(saved).toMatchObject({
    frequency: "daily",
    recipients: ["owner@example.com"],
    query: { dataset: "stock", filters: { variantIds: [variantId] } },
  });

  // Send it now and see the send.
  // Without a mail server the delivery fails and says so; with one it is sent.
  await page.getByRole("button", { name: "Send now" }).click();
  await expect(
    page
      .getByText("Sent 1 row to 1 person")
      .or(page.getByText("Nothing was sent: check the e-mail settings and the addresses.")),
  ).toBeVisible({ timeout: ROUND_TRIP_MS });
  await page.getByRole("tab", { name: "Scheduled sends" }).click();
  await expect(page.getByText("No scheduled sends yet")).toBeVisible();

  // The email's link opens its question in the workspace; keep a changed question.
  await page.getByRole("button", { name: "Open in the workspace" }).click();
  await expect(page.getByText(`From the scheduled email “${emailName}”`)).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  // The address holds "dataset=stock" (not "dataset=sales").
  // https://regex101.com/?regex=dataset%3Dstock&testString=%3Fdataset%3Dstock
  await expect(page).toHaveURL(/dataset=stock/);
  await page
    .getByRole("group", { name: "Measures" })
    .getByRole("button", { name: "Stock value at cost" })
    .click();
  await page.getByRole("button", { name: "Save this question to the email" }).click();
  await expect(page.getByText(`“${emailName}” will send this question`)).toBeVisible();
  await expect
    .poll(
      async () =>
        (await api.get<AnalyticsScheduleDto>(`/analytics/schedules/${scheduleId}`)).query.measures,
    )
    .toEqual(["onHandMilli", "skus"]);

  // Delete it.
  await page.goto(`/analytics/schedules/${scheduleId}`);
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("heading", { name: "Scheduled emails" })).toBeVisible();
  await expect(page.getByText(emailName)).toHaveCount(0);
});
