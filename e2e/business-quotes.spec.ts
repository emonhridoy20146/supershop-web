import { expect, test } from "@playwright/test";
import type { QuoteDto, SalesOrderDto } from "@supershop/shared";
import { productWithStock, requirePassword, signIn, uuidv7 } from "./helpers";
import { FIRST_LOAD_MS, LONG_TEST_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * Task 7.21 (B2B-04): quotes. The owner quotes a company a product below its price: a quote
 * without products is refused; the quote waits for approval, is approved, sent, accepted and
 * made into a sales order at the agreed price. A second quote is cancelled with a reason.
 */
test.beforeEach(requirePassword);

const STAMP_DIGITS = 6;
/** The test soap sells at ৳60 on the shelf; the quote agrees ৳50 for ten. */
const AGREED_TAKA = "50";
const AGREED_PAISA = 5_000;
const QTY = "10";
const QTY_MILLI = 10_000;
const BELOW_PAISA = 10_000;
const PO_NUMBER = "PO-7781";

test("a quote below the company's price is approved, accepted and made an order", async ({
  page,
}) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const { api, name, variantId, branchId } = await productWithStock(page);
  if (!branchId) throw new Error("The owner has no branch");
  const stamp = String(Date.now()).slice(-STAMP_DIGITS);
  const customerId = uuidv7();
  const legalName = `E2E Quote Store ${stamp} Ltd`;
  await api.post("/b2b/customers", {
    newCustomer: { id: customerId, name: `E2E Quote Store ${stamp}`, phone: `0182${stamp}0` },
    legalName,
    branchId,
    addresses: [
      {
        id: uuidv7(),
        label: "Shop",
        address: { line: "7 College Road", area: "Sadar" },
        isDefault: true,
      },
    ],
  });

  await page.goto("/business-sales/customers");
  await page.getByRole("link", { name: "Quotes" }).click();
  await expect(page.getByRole("heading", { name: "Quotes" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByRole("link", { name: "New quote" }).first().click();
  await page.getByRole("combobox", { name: "Company" }).click();
  await page.getByPlaceholder("Search…").fill(legalName);
  await page.getByRole("option", { name: legalName }).click();
  await expect(page.getByRole("combobox", { name: "Deliver to" })).toContainText("Shop");
  await page.getByRole("button", { name: "Make quote" }).click();
  await expect(page.getByText("Add at least one product")).toBeVisible();

  await page.getByRole("combobox", { name: "Add a product" }).click();
  await page.getByPlaceholder("Search…").fill(name);
  await page.getByRole("option", { name }).first().click();
  await page.getByLabel(`Quantity of ${name}`).fill(QTY);
  await page.getByLabel(`Agreed price of ${name}`).fill(AGREED_TAKA);
  await page.getByRole("button", { name: "Make quote" }).click();

  await expect(page.getByText("Below the company's prices")).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  await expect(
    page.getByRole("table", { name: "Lines" }).getByText("Below their price"),
  ).toBeVisible();
  const quoteId = page.url().split("/").pop() ?? "";
  const made = await api.get<QuoteDto>(`/b2b/quotes/${quoteId}`);
  expect(made.belowListPaisa).toBe(BELOW_PAISA);

  await page.getByRole("button", { name: "Submit for approval" }).click();
  await expect(page.getByText("Waiting for approval").first()).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText("Approved by")).toBeVisible({ timeout: ROUND_TRIP_MS });
  await page.getByRole("button", { name: "Mark as sent" }).click();
  await expect(page.getByRole("button", { name: "Customer accepted" })).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  await page.getByRole("button", { name: "Customer accepted" }).click();
  await expect
    .poll(async () => (await api.get<QuoteDto>(`/b2b/quotes/${quoteId}`)).status)
    .toBe("accepted");

  await page.getByRole("button", { name: "Make a sales order" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Their order number").fill(PO_NUMBER);
  await dialog.getByRole("button", { name: "Make the order" }).click();
  await expect(dialog).toBeHidden({ timeout: ROUND_TRIP_MS });
  const converted = await api.get<QuoteDto>(`/b2b/quotes/${quoteId}`);
  expect(converted.status).toBe("converted");
  if (!converted.salesOrder) throw new Error("The quote has no order");
  await expect(page.getByText(converted.salesOrder.number, { exact: true })).toBeVisible();
  const order = await api.get<SalesOrderDto>(`/b2b/sales-orders/${converted.salesOrder.id}`);
  expect(order.customerRef).toBe(PO_NUMBER);
  expect(order.lines.map((line) => [line.qtyMilli, line.unitPricePaisa])).toEqual([
    [QTY_MILLI, AGREED_PAISA],
  ]);

  // A second quote, at the company's own price, is cancelled with a reason.
  const second = await api.post<QuoteDto>("/b2b/quotes", {
    id: uuidv7(),
    customerId,
    validUntil: made.validUntil,
    lines: [{ variantId, qtyMilli: QTY_MILLI }],
  });
  expect(second.needsApproval).toBe(false);
  await page.goto(`/business-sales/quotes/${second.id}`);
  await expect(page.getByRole("button", { name: "Mark as sent" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Cancel quote" }).click();
  const confirm = page.getByRole("dialog");
  await confirm.getByLabel("Reason").fill("The shop bought elsewhere");
  await confirm.getByRole("button", { name: "Cancel quote" }).click();
  // The dialog first: the typed reason is also the textarea's text while it is open.
  await expect(confirm).toBeHidden({ timeout: ROUND_TRIP_MS });
  await expect(page.getByText("The shop bought elsewhere", { exact: true })).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
});
