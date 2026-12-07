import { expect, test } from "@playwright/test";
import type { OrderDto } from "@supershop/shared";
import {
  apiLogMark,
  doorCodeAfter,
  productWithStock,
  requirePassword,
  signIn,
  uuidv7,
} from "./helpers";
import { FIRST_LOAD_MS, LONG_TEST_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * Task 7.19 on 7.10, tracking (ONL-15, D-172): an order out with our rider shares the rider's
 * position; the back office shows where the rider was last seen and the customer's tracking
 * link; the public tracking page (no sign-in) shows the rider and the map link, a forged link
 * does not open, and after the door code is given the page and the order show the delivery.
 */
test.skip(({ isMobile }) => isMobile, "Runs once; one order out is enough");
test.beforeEach(requirePassword);

const FEE_PAISA = 3_000;
const QTY_MILLI = 1_000;
const STAMP_DIGITS = 6;
const RIDER_LAT = 24.8481;
const RIDER_LNG = 89.3712;
const ACCURACY_M = 15;

test("the customer follows the rider and sees the order delivered", async ({ page, browser }) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const { api, variantId, branchId } = await productWithStock(page, { online: true });
  if (!branchId) throw new Error("The owner has no branch");
  const me = await api.get<{ user: { id: string } }>("/auth/me");
  const stamp = String(Date.now()).slice(-STAMP_DIGITS);
  const area = `E2E track ${stamp}`;
  const phone = `01733${stamp}`;
  await api.put("/settings/online.enabled", { value: true, branchId });
  await api.put("/settings/online.riderCashLimitPaisa", { value: 0, branchId });
  await api.put("/settings/online.riderLocationSharing", { value: true, branchId });
  await api.post("/delivery-zones", {
    id: uuidv7(),
    branchId,
    name: area,
    areas: [area],
    postcodes: [],
    feePaisa: FEE_PAISA,
    minOrderPaisa: 0,
  });
  const placed = await api.post<OrderDto>("/orders", {
    id: uuidv7(),
    branchId,
    source: "phone",
    customer: { phone, name: "E2E Tracker" },
    fulfilment: "delivery",
    speed: "next_day",
    address: { line: "House 3", area },
    paymentMethod: "cod",
    lines: [{ variantId, qtyMilli: QTY_MILLI }],
  });
  await api.post(`/orders/${placed.id}/confirm`, {});
  await api.post(`/orders/${placed.id}/start-picking`, {});
  await api.post(`/orders/${placed.id}/pick`, {
    lines: placed.items.map((item) => ({ itemId: item.id, pickedMilli: item.qtyMilli })),
  });
  await api.post(`/orders/${placed.id}/pack`, {});
  await api.post(`/orders/${placed.id}/assign`, { userId: me.user.id });
  const sent = apiLogMark();
  await api.post(`/orders/${placed.id}/dispatch`, {});
  const code = await doorCodeAfter(sent, phone);
  // The rider's phone sends where it is while the order is out.
  await api.post("/orders/rider-locations", {
    lat: RIDER_LAT,
    lng: RIDER_LNG,
    accuracyM: ACCURACY_M,
  });
  const out = await api.get<OrderDto>(`/orders/${placed.id}`);
  const trackingUrl = out.trackingUrl;
  if (!trackingUrl) throw new Error("The order has no tracking link");

  // The back office sees the rider's last position and the customer's link.
  await page.goto(`/online-orders/${placed.id}`);
  await page.getByRole("tab", { name: "Customer and delivery" }).click();
  await expect(page.getByText("Rider last seen just now")).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(page.getByRole("link", { name: "The customer's tracking page" })).toHaveAttribute(
    "href",
    trackingUrl,
  );

  // The customer opens the SMS link without signing in.
  const customer = await browser.newContext();
  const shopper = await customer.newPage();
  try {
    await shopper.goto(trackingUrl);
    await expect(shopper.getByRole("heading", { name: "Out for delivery" })).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });
    await expect(shopper.getByText(`Order ${out.number}`)).toBeVisible();
    await expect(shopper.getByText("is bringing your order")).toBeVisible();
    await expect(shopper.getByRole("link", { name: "See where on the map" })).toHaveAttribute(
      "href",
      `https://www.google.com/maps/search/?api=1&query=${RIDER_LAT},${RIDER_LNG}`,
    );
    await expect(shopper.getByRole("list", { name: "Order history" })).toContainText(
      "Out for delivery",
    );

    // A forged link opens nothing.
    await shopper.goto(`${new URL(trackingUrl).origin}/track/not-a-real-link`);
    await expect(
      shopper.getByRole("heading", { name: "This tracking link does not open" }),
    ).toBeVisible({ timeout: ROUND_TRIP_MS });

    // Delivered with the customer's code: the page says so and the rider is gone.
    await api.post(`/orders/${placed.id}/deliver`, {
      codCollectedPaisa: out.codDuePaisa,
      otp: code,
    });
    await shopper.goto(trackingUrl);
    await expect(shopper.getByRole("heading", { name: "Delivered" })).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });
    await expect(shopper.getByText("is bringing your order")).toHaveCount(0);
  } finally {
    await customer.close();
  }

  // The order shows how the handover was proven.
  await page.reload();
  await page.getByRole("tab", { name: "Customer and delivery" }).click();
  await expect(page.getByText("Proof of delivery")).toBeVisible({ timeout: FIRST_LOAD_MS });
  await expect(page.getByText("Customer's code", { exact: true })).toBeVisible();
});
