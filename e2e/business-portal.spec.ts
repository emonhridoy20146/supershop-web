import { expect, test, type Page } from "@playwright/test";
import type { QuoteDto, SalesOrderDto } from "@supershop/shared";
import {
  apiLogMark,
  productWithStock,
  requirePassword,
  signIn,
  smsCodeAfter,
  uuidv7,
  askForCode,
} from "./helpers";
import { FIRST_LOAD_MS, LONG_TEST_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * Task 7.21 (B2B-03, B2B-04, B2B-05): the business portal. A company's buyer signs in with an
 * SMS code, finds a product at the company's price, uploads an order sheet (an unknown code is
 * reported) and places an order that waits for approval; the finance pages are not theirs. The
 * company's approver signs in, approves the order, accepts a quote the shop sent, and sees the
 * invoices and statement.
 */
test.skip(({ isMobile }) => isMobile, "Runs once; one company is enough");
test.beforeEach(requirePassword);

const STAMP_DIGITS = 6;
const TERMS_DAYS = 30;
const CREDIT_LIMIT_PAISA = 1_000_000;
const SHEET_QTY = "3";
const SHEET_MILLI = 3_000;
const QUOTE_MILLI = 4_000;
const PO_NUMBER = "PO-B2B-17";
const MS_PER_DAY = 86_400_000;

async function buyerSignIn(buyer: Page, phone: string) {
  await buyer.goto("/b2b");
  await expect(buyer.getByRole("heading", { name: "Sign in to the business portal" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await buyer.getByLabel("Mobile number").fill(phone);
  const from = apiLogMark();
  await askForCode(buyer);
  await buyer.getByLabel("Code").fill(await smsCodeAfter(from, phone));
  await buyer.getByRole("button", { name: "Sign in" }).click();
}

test("a buyer orders, the approver approves and accepts a quote", async ({ page, browser }) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const { api, name, barcode, variantId, branchId } = await productWithStock(page);
  if (!branchId) throw new Error("The owner has no branch");
  const stamp = String(Date.now()).slice(-STAMP_DIGITS);
  const customerId = uuidv7();
  const legalName = `E2E Portal Store ${stamp} Ltd`;
  const buyerPhone = `0185${stamp}1`;
  const approverPhone = `0185${stamp}2`;
  await api.post("/b2b/customers", {
    newCustomer: { id: customerId, name: `E2E Portal Store ${stamp}`, phone: `0185${stamp}0` },
    legalName,
    branchId,
    paymentTermsDays: TERMS_DAYS,
    addresses: [
      {
        id: uuidv7(),
        label: "Head office",
        address: { line: "9 Court Road", area: "Sadar" },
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
  await api.post(`/b2b/customers/${customerId}/buyers`, {
    id: uuidv7(),
    name: "Karim Buyer",
    phone: buyerPhone,
    role: "buyer",
  });
  await api.post(`/b2b/customers/${customerId}/buyers`, {
    id: uuidv7(),
    name: "Salma Approver",
    phone: approverPhone,
    role: "approver",
  });

  // The buyer: search, a sheet, and an order that waits for approval.
  const buyerContext = await browser.newContext();
  const buyer = await buyerContext.newPage();
  await buyerSignIn(buyer, buyerPhone);
  await expect(buyer.getByRole("heading", { name: "Quick order" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(buyer.getByText(legalName)).toBeVisible();
  await expect(buyer.getByRole("link", { name: "Invoices" })).toHaveCount(0);
  await buyer.getByRole("button", { name: "Place order" }).click();
  await expect(buyer.getByText("Add at least one product")).toBeVisible();
  await buyer.getByLabel("Search products").fill(name);
  await buyer.getByRole("button", { name: `Add ${name}` }).click();
  const lines = buyer.getByRole("list", { name: "Order lines" });
  await expect(lines).toContainText(name);
  // A sheet over 1 MB is refused before it is read or sent (8.4, 06 §7).
  await buyer.getByLabel("Order sheet (CSV)").setInputFiles({
    name: "huge.csv",
    mimeType: "text/csv",
    buffer: Buffer.alloc(1024 * 1024 + 1, "a"),
  });
  await expect(
    buyer.getByText("The file is larger than 1 MB. Split it and upload each part."),
  ).toBeVisible();
  // Under 1 MB but over the API's 200,000 characters: measured once read, still not sent.
  await buyer.getByLabel("Order sheet (CSV)").setInputFiles({
    name: "long.csv",
    mimeType: "text/csv",
    buffer: Buffer.alloc(200_001, "a"),
  });
  await expect(
    buyer.getByText("The file is longer than 200,000 characters. Split it and upload each part."),
  ).toBeVisible();
  await buyer.getByLabel("Order sheet (CSV)").setInputFiles({
    name: "order.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(`code,qty\n${barcode},${SHEET_QTY}\nNO-SUCH-${stamp},1\n`),
  });
  await expect(buyer.getByRole("list", { name: "Sheet problems" })).toContainText(
    `NO-SUCH-${stamp}`,
    { timeout: ROUND_TRIP_MS },
  );
  await expect(buyer.getByLabel(`Quantity of ${name}`)).toHaveValue(SHEET_QTY);
  await buyer.getByLabel("Your order number").fill(PO_NUMBER);
  await buyer.getByRole("button", { name: "Place order" }).click();
  await expect(buyer.getByText("Waiting for your approver")).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  const orderId = buyer.url().split("/").pop() ?? "";
  const placed = await api.get<SalesOrderDto>(`/b2b/sales-orders/${orderId}`);
  expect(placed).toMatchObject({ status: "draft", source: "portal", customerRef: PO_NUMBER });
  expect(placed.lines.map((line) => line.qtyMilli)).toEqual([SHEET_MILLI]);
  await expect(buyer.getByRole("button", { name: "Approve and send" })).toHaveCount(0);
  await buyerContext.close();

  // The shop sends a quote at the company's price.
  const quote = await api.post<QuoteDto>("/b2b/quotes", {
    id: uuidv7(),
    customerId,
    validUntil: new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(
      new Date(Date.now() + TERMS_DAYS * MS_PER_DAY),
    ),
    lines: [{ variantId, qtyMilli: QUOTE_MILLI }],
  });
  await api.post(`/b2b/quotes/${quote.id}/send`, {});

  // The approver: approves the order, accepts the quote, sees the accounts.
  const approverContext = await browser.newContext();
  const approver = await approverContext.newPage();
  await buyerSignIn(approver, approverPhone);
  await approver.getByRole("link", { name: "Orders" }).click({ timeout: FIRST_LOAD_MS });
  await approver.getByRole("link", { name: placed.number }).click();
  await approver.getByRole("button", { name: "Approve and send" }).click();
  await approver.getByRole("dialog").getByRole("button", { name: "Approve and send" }).click();
  await expect
    .poll(async () => (await api.get<SalesOrderDto>(`/b2b/sales-orders/${orderId}`)).status)
    .toBe("confirmed");

  await approver.getByRole("link", { name: "Quotes" }).click();
  await approver.getByRole("link", { name: quote.number }).click();
  await approver.getByRole("button", { name: "Accept" }).click();
  await approver.getByRole("dialog").getByRole("button", { name: "Accept" }).click();
  await expect
    .poll(async () => (await api.get<QuoteDto>(`/b2b/quotes/${quote.id}`)).status)
    .toBe("accepted");

  await approver.getByRole("link", { name: "Invoices" }).click();
  await expect(approver.getByText("Nothing to pay")).toBeVisible({ timeout: FIRST_LOAD_MS });
  await approver.getByRole("link", { name: "Statement" }).click();
  await expect(approver.getByRole("heading", { name: "Statement", exact: true })).toBeVisible();
  await expect(approver.getByRole("heading", { name: "Your credit statement" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await approverContext.close();
});
