import { expect, test } from "@playwright/test";
import type { ChallanDto, SalesOrderDto } from "@supershop/shared";
import { productWithStock, requirePassword, signIn, uuidv7 } from "./helpers";
import { FIRST_LOAD_MS, LONG_TEST_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * Task 7.21 (B2B-04, B2B-05): sales orders and challans. From the company page the owner makes
 * a confirmed order of five soaps; a challan for more than is owed is refused; two leave on a
 * challan with its tax invoice; the challan is printed and marked delivered (a missing receiver
 * is refused); the order is partly delivered and is closed.
 */
test.beforeEach(requirePassword);

const STAMP_DIGITS = 6;
const TERMS_DAYS = 30;
const CREDIT_LIMIT_PAISA = 1_000_000;
const ORDER_QTY = "5";
const TOO_MANY = "7";
const ON_TRUCK = "2";
const ON_TRUCK_MILLI = 2_000;
const OPEN_MILLI = 3_000;
/** Two soaps at the shelf price of ৳60. */
const CHALLAN_PAISA = 12_000;
const PO_NUMBER = "PO-5521";
const VEHICLE = "DHAKA-MA-11-2233";

test("an order leaves on a challan with its invoice, is delivered and closed", async ({ page }) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const { api, name, branchId } = await productWithStock(page);
  if (!branchId) throw new Error("The owner has no branch");
  const stamp = String(Date.now()).slice(-STAMP_DIGITS);
  const customerId = uuidv7();
  const legalName = `E2E Order Store ${stamp} Ltd`;
  await api.post("/b2b/customers", {
    newCustomer: { id: customerId, name: `E2E Order Store ${stamp}`, phone: `0183${stamp}0` },
    legalName,
    branchId,
    paymentTermsDays: TERMS_DAYS,
    addresses: [
      {
        id: uuidv7(),
        label: "Shop",
        address: { line: "3 Station Road", area: "Sadar" },
        isDefault: true,
      },
    ],
  });
  await api.post("/credit-accounts", {
    customerId,
    limitPaisa: CREDIT_LIMIT_PAISA,
    reason: "Wholesale terms",
    termsDays: TERMS_DAYS,
  });

  await page.goto(`/business-sales/customers/${customerId}`);
  await page.getByRole("button", { name: "New order" }).click({ timeout: FIRST_LOAD_MS });
  await expect(page.getByRole("heading", { name: "New sales order" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Company" })).toContainText(legalName);
  await page.getByRole("combobox", { name: "Add a product" }).click();
  await page.getByPlaceholder("Search…").fill(name);
  await page.getByRole("option", { name }).first().click();
  await page.getByLabel(`Quantity of ${name}`).fill(ORDER_QTY);
  await page.getByLabel("Their order number").fill(PO_NUMBER);
  await page.getByRole("button", { name: "Make order" }).click();

  await page.waitForURL((url) => !url.pathname.endsWith("/new"), { timeout: ROUND_TRIP_MS });
  await expect(page.getByText("Confirmed").first()).toBeVisible();
  const orderId = page.url().split("/").pop() ?? "";
  await page.getByRole("link", { name: "Make a challan" }).click();
  const quantity = page.getByLabel(`Quantity of ${name} on this challan`);
  await expect(quantity).toHaveValue(ORDER_QTY);
  await quantity.fill(TOO_MANY);
  await page.getByRole("button", { name: "Issue challan" }).click();
  await expect(page.getByText("More than is still owed")).toBeVisible();
  await quantity.fill(ON_TRUCK);
  await page.getByLabel("Vehicle number").fill(VEHICLE);
  await page.getByRole("button", { name: "Issue challan" }).click();

  await expect(page.getByRole("button", { name: "Mark delivered" })).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  const challanId = page.url().split("/").pop() ?? "";
  const challan = await api.get<ChallanDto>(`/b2b/challans/${challanId}`);
  if (!challan.sale) throw new Error("The challan has no tax invoice");
  expect(challan.sale.totalPaisa).toBe(CHALLAN_PAISA);
  expect(challan.lines.map((line) => line.qtyMilli)).toEqual([ON_TRUCK_MILLI]);
  await expect(page.getByRole("link", { name: challan.sale.invoiceNo })).toBeVisible();

  // The paper challan for the driver (the print dialog itself is left to the browser).
  await page.evaluate(() => {
    window.print = () => undefined;
  });
  await page.getByRole("button", { name: "Print challan" }).click();
  const sheet = page.locator("[data-print-root]");
  await expect(sheet).toContainText("Delivery challan");
  await expect(sheet).toContainText(VEHICLE);
  await expect(sheet).toContainText(PO_NUMBER);

  await page.getByRole("button", { name: "Mark delivered" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Mark delivered" }).click();
  await expect(dialog.getByText("Enter who received the goods")).toBeVisible();
  await dialog.getByLabel("Received by").fill("Rahim, store manager");
  await dialog.getByRole("button", { name: "Mark delivered" }).click();
  await expect(dialog).toBeHidden({ timeout: ROUND_TRIP_MS });
  await expect(page.getByText("Received by Rahim, store manager")).toBeVisible();

  await page.getByRole("link", { name: challan.salesOrder.number }).click();
  await expect(page.getByText("Partly delivered").first()).toBeVisible({ timeout: FIRST_LOAD_MS });
  const order = await api.get<SalesOrderDto>(`/b2b/sales-orders/${orderId}`);
  expect(order.lines.map((line) => line.openMilli)).toEqual([OPEN_MILLI]);
  await page.getByRole("tab", { name: "Challans", exact: false }).click();
  await expect(page.getByRole("list", { name: "Challans" })).toContainText(challan.number);
  await page.getByRole("button", { name: "Close order" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Close order" }).click();
  await expect
    .poll(async () => (await api.get<SalesOrderDto>(`/b2b/sales-orders/${orderId}`)).status)
    .toBe("closed");
  await expect(page.getByRole("link", { name: "Make a challan" })).toHaveCount(0);
});
