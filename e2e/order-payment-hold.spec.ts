import { expect, test } from "@playwright/test";
import type { OrderOnlinePaymentDto, PaymentIntentDto } from "@supershop/shared";
import { requirePassword } from "./helpers";
import {
  FIRST_LOAD_MS,
  LONG_TEST_MS,
  payLinkOf,
  payWithBkash,
  placePhoneOrderPayingOnline,
  ROUND_TRIP_MS,
  setUp,
} from "./online-payment-flow";

/**
 * Task 7.E12, ONL-23 (D-206): with holds on, the development bKash holds the order's amount
 * when the payer pays. The pay page and the order say the amount is held; the payment's page
 * shows the hold. Packing takes what was picked from the hold, and the order is paid online.
 */
test.skip(({ isMobile }) => isMobile, "Runs once; one held order is enough");
test.beforeEach(requirePassword);

interface OrderView {
  readonly status: string;
  readonly items: readonly { id: string; qtyMilli: number }[];
  readonly onlinePayment: OrderOnlinePaymentDto | null;
}

test("an online order's payment is held, then what was picked is taken at packing", async ({
  page,
  browser,
}) => {
  test.setTimeout(LONG_TEST_MS);
  const setup = await setUp(page, { hold: true });
  const { api, branchId } = setup;
  try {
    const orderId = await placePhoneOrderPayingOnline(page, setup);
    await payWithBkash(browser, await payLinkOf(setup, orderId), { hold: true });

    // Held, not taken: the order and the payment say so.
    const held = await api.get<OrderView>(`/orders/${orderId}`);
    expect(held.onlinePayment?.status).toBe("held");
    expect(held.onlinePayment?.heldPaisa).toBeGreaterThan(0);
    expect(held.onlinePayment?.paidPaisa).toBe(0);
    await page.goto(`/online-orders/${orderId}`);
    await expect(page.getByText("Amount held").first()).toBeVisible({ timeout: FIRST_LOAD_MS });
    await expect(page.getByText("Held, taken at packing")).toBeVisible();
    const [intent] = await api.get<PaymentIntentDto[]>(
      `/online-payments/intents?orderId=${orderId}`,
    );
    if (!intent) throw new Error("The order has no payment");
    expect(intent.status).toBe("authorized");
    await page.goto(`/payments/online/intents/${intent.id}`);
    await expect(page.getByText("Held at")).toBeVisible({ timeout: FIRST_LOAD_MS });
    await expect(page.getByRole("button", { name: "Refund" })).toHaveCount(0);

    // Picked in full and packed from the screen: the hold is taken.
    await api.post(`/orders/${orderId}/confirm`, {});
    await api.post(`/orders/${orderId}/start-picking`, {});
    await api.post(`/orders/${orderId}/pick`, {
      lines: held.items.map((item) => ({ itemId: item.id, pickedMilli: item.qtyMilli })),
    });
    await page.goto(`/online-orders/${orderId}`);
    await page
      .getByRole("button", { name: "Pack (makes the sale)" })
      .last()
      .click({ timeout: FIRST_LOAD_MS });
    await expect(page.getByText(/^Packed; sale \S+ made$/)).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
    const packed = await api.get<OrderView>(`/orders/${orderId}`);
    expect(packed.onlinePayment?.status).toBe("paid");
    expect(packed.onlinePayment?.paidPaisa).toBeGreaterThan(0);
    await page.reload();
    await expect(page.getByText("Paid online").first()).toBeVisible({ timeout: FIRST_LOAD_MS });
  } finally {
    await api.put("/settings/payments.onlineGateways", { value: [], branchId });
    await api.put("/settings/payments.preAuthorise", { value: false, branchId });
  }
});
