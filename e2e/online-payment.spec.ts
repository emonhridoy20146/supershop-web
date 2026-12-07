import { expect, test } from "@playwright/test";
import { apiLogMark, requirePassword, smsCodeAfter } from "./helpers";
import {
  LONG_TEST_MS,
  ORDER_LINK,
  PAY_ONLINE_NOW,
  PAY_PAGE,
  PHONE_DIGITS,
  ROUND_TRIP_MS,
  SHOPPER_ORDER,
  payLinkOf,
  payWithBkash,
  placePhoneOrderPayingOnline,
  setUp,
} from "./online-payment-flow";

/**
 * Task 7.19, online payment (ONL-14, INT-01, D-170): an order paid online through its signed pay
 * link — a phone order whose link the customer opens, and a shopper's own checkout with "Pay
 * online now" — paid on the development (fake) bKash gateway and shown paid on the order.
 */
test.skip(({ isMobile }) => isMobile, "Runs once; the shopper part opens its own browser");
test.beforeEach(requirePassword);

test("a phone order is paid through its pay link", async ({ page, browser }) => {
  test.setTimeout(LONG_TEST_MS);
  const setup = await setUp(page);
  try {
    const orderId = await placePhoneOrderPayingOnline(page, setup);
    await expect(page.getByText("Waiting for payment")).toBeVisible();
    await expect(page.getByText("Cancelled if unpaid at")).toBeVisible();
    await page.getByRole("tab", { name: "Customer and delivery" }).click();
    await expect(page.getByText("Paid online (bKash, Nagad or card)")).toBeVisible();

    await payWithBkash(browser, await payLinkOf(setup, orderId));

    await page.reload();
    await expect(page.getByText("Online payment", { exact: true })).toBeVisible();
    await expect(page.getByText("Waiting for payment")).toHaveCount(0);
    await expect(page.getByText("Cancelled if unpaid at")).toHaveCount(0);
  } finally {
    await setup.api.put("/settings/payments.onlineGateways", {
      value: [],
      branchId: setup.branchId,
    });
  }
});

test("a shopper chooses Pay online now at checkout and pays", async ({ page, browser }) => {
  test.setTimeout(LONG_TEST_MS);
  const setup = await setUp(page);
  const { api, name, area, branchId } = setup;
  try {
    const [product] = await api.get<{ slug: string }[]>(
      `/products?q=${encodeURIComponent(name)}&pageSize=1`,
    );
    const shopperContext = await browser.newContext();
    try {
      const shopper = await shopperContext.newPage();
      const phone = `0179${String(Date.now()).slice(-PHONE_DIGITS)}`;
      await shopper.goto("/sign-in?next=%2F");
      await shopper.getByLabel("Mobile number").fill(phone);
      const from = apiLogMark();
      await shopper.getByRole("button", { name: "Send me a code" }).click();
      await expect(shopper.getByRole("heading", { name: "Enter the code" })).toBeVisible();
      await shopper.getByLabel("Code").fill(await smsCodeAfter(from, phone));
      await shopper.getByRole("button", { name: "Sign in" }).click();
      await shopper.waitForLoadState("networkidle");

      await shopper.goto(`/p/${product?.slug ?? ""}`);
      const choose = shopper.getByRole("heading", { name: "Choose your shop" });
      if (await choose.isVisible().catch(() => false))
        await shopper.getByRole("button").filter({ hasText: /\S/ }).first().click();
      await shopper
        .getByRole("button", { name: `Add ${name} to the cart` })
        .first()
        .click();

      await shopper.goto("/checkout");
      await shopper.getByLabel("House and road").fill("House 5, Road 1");
      await shopper.getByLabel("Area or union").fill(area);
      await shopper.getByRole("radio", { name: PAY_ONLINE_NOW }).check();
      await expect(shopper.getByRole("button", { name: "Place order" })).toBeEnabled({
        timeout: ROUND_TRIP_MS,
      });
      await shopper.getByRole("button", { name: "Place order" }).click();

      // Straight to the pay page; paid there, the order says so.
      await expect(shopper).toHaveURL(PAY_PAGE, { timeout: ROUND_TRIP_MS });
      const path = new URL(shopper.url()).pathname;
      await payWithBkash(browser, path);
      await shopper.goto("/my-account");
      await shopper.getByRole("link", { name: ORDER_LINK }).first().click();
      await expect(shopper).toHaveURL(SHOPPER_ORDER);
      await expect(shopper.getByText("Paid online", { exact: true }).first()).toBeVisible();
    } finally {
      await shopperContext.close();
    }
  } finally {
    await api.put("/settings/payments.onlineGateways", { value: [], branchId });
  }
});
