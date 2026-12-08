import { expect, test } from "@playwright/test";
import type { OrderDto } from "@supershop/shared";
import { phoneOrder } from "./delivered-order";
import { apiLogMark, doorCodeAfter, requirePassword, signIn, staffMember } from "./helpers";
import { FIRST_LOAD_MS, LONG_TEST_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * 7.E12 on API bc704bd (ONL-29, ONL-30, D-210): a rider sees the customer's number masked and
 * calls through the shop's virtual number (the development voice provider only logs the
 * bridge); the call shows on the order; the tracking page offers the same number; at the door
 * the rider takes part of the cash by Bangla QR, confirmed with the transaction id, and the
 * rest in cash.
 */

const QTY_MILLI = 2_000;
const STAMP_DIGITS = 6;
const VIRTUAL_NUMBER = "01700000099";
const MERCHANT = {
  tag: "26",
  guid: "bd.gov.bb.bangla-qr",
  merchantId: "MIDE2E0001",
  mcc: "5411",
  merchantName: "SuperShop",
  city: "Bogura",
  callback: false,
};
/** Taka typed into the QR amount: part of what is due. */
const QR_TAKA = "50";
const QR_PAISA = 5_000;

test.beforeEach(requirePassword);

test("masked call to the customer, then part of the cash by door QR", async ({ page, browser }) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const { api, placed, phone, branchId } = await phoneOrder(page, QTY_MILLI, "packed");
  const stamp = String(Date.now()).slice(-STAMP_DIGITS);
  const rider = await staffMember(browser, page, branchId, {
    roleKey: "e2e-rider-calls",
    permissions: ["order.view", "order.deliver"],
    label: "Rider calls",
    phone: `01811${stamp}`,
  });
  if (!rider.id) throw new Error("The rider was not made");
  await api.put("/settings/online.maskCustomerPhone", { value: true, branchId });
  await api.put("/settings/online.maskedCallNumber", { value: VIRTUAL_NUMBER, branchId });
  await api.put("/settings/online.doorBanglaQr", { value: true, branchId });
  await api.put("/settings/payments.banglaQrMerchant", { value: MERCHANT, branchId });
  try {
    await api.post(`/orders/${placed.id}/assign`, { userId: rider.id });
    const sent = apiLogMark();
    await api.post(`/orders/${placed.id}/dispatch`, {});
    const code = await doorCodeAfter(sent, phone);
    const out = await api.get<OrderDto>(`/orders/${placed.id}`);

    // ONL-29: the rider sees the number masked and calls through the shop.
    const phonePage = rider.page;
    await phonePage.goto("/m/delivery");
    const card = phonePage.getByRole("listitem").filter({ hasText: placed.number });
    await expect(card.getByLabel("Customer's number, hidden")).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });
    await expect(card.getByText(phone)).toHaveCount(0);
    await card.getByRole("button", { name: "Call the customer" }).click();
    await expect(phonePage.getByText("Your phone rings first")).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });

    // The back office sees the call on the order, and the customer's tracking page the number.
    await page.goto(`/online-orders/${placed.id}`);
    await page
      .getByRole("tab", { name: "Customer and delivery" })
      .click({ timeout: FIRST_LOAD_MS });
    const calls = page.getByRole("list", { name: "Calls" });
    await expect(calls).toContainText("Called the customer");
    await expect(calls).toContainText(rider.name);
    if (!out.trackingUrl) throw new Error("The order has no tracking link");
    await page.goto(out.trackingUrl);
    await expect(page.getByRole("link", { name: "Call your rider" })).toHaveAttribute(
      "href",
      `tel:${VIRTUAL_NUMBER}`,
      { timeout: FIRST_LOAD_MS },
    );

    // ONL-30: at the door, part by Bangla QR (confirmed by its transaction id), the rest cash.
    await phonePage.goto("/m/delivery");
    await card.getByRole("button", { name: "Delivered" }).click({ timeout: FIRST_LOAD_MS });
    const dialog = phonePage.getByRole("dialog");
    await dialog.getByLabel("The customer pays by Bangla QR").check();
    await dialog.getByLabel("Amount by QR").fill(QR_TAKA);
    await dialog.getByRole("button", { name: "Show the QR" }).click();
    await expect(dialog.getByRole("img", { name: "Bangla QR code" })).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
    await expect(dialog.getByText("Waiting for the payment…")).toBeVisible();
    await dialog.getByRole("button", { name: "The customer has paid" }).click();
    await dialog.getByLabel("Transaction id").fill(`DQ${stamp}`);
    await dialog.getByRole("button", { name: "Confirm payment" }).click();
    await expect(dialog.getByText("Paid by Bangla QR")).toBeVisible({ timeout: ROUND_TRIP_MS });
    await dialog.getByRole("button", { name: "Use this payment" }).click();
    await dialog.getByLabel("Customer's code").fill(code);
    await dialog.getByRole("button", { name: "Delivered" }).click();
    await expect(phonePage.getByText(`Order ${placed.number} delivered`)).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
    const done = await api.get<OrderDto>(`/orders/${placed.id}`);
    expect(done.status).toBe("delivered");
    expect(done.codQrPaisa).toBe(QR_PAISA);
    expect(done.codCollectedPaisa).toBe(out.codDuePaisa - QR_PAISA);
  } finally {
    await api.put("/settings/payments.banglaQrMerchant", { value: null, branchId });
    await api.put("/settings/online.maskedCallNumber", { value: null, branchId });
  }
});
