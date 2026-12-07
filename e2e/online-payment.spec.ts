import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  apiLogMark,
  productWithStock,
  requirePassword,
  signIn,
  smsCodeAfter,
  uuidv7,
} from "./helpers";

/**
 * Task 7.19, online payment (ONL-14, INT-01, D-170): an order paid online through its signed pay
 * link — a phone order whose link the customer opens, and a shopper's own checkout with "Pay
 * online now" — paid on the development (fake) bKash gateway and shown paid on the order. Needs
 * the API started with BKASH_MODE=fake and PUBLIC_WEB_URL / PUBLIC_API_URL set to this web
 * server; skipped otherwise.
 */
test.skip(({ isMobile }) => isMobile, "Runs once; the shopper part opens its own browser");
test.beforeEach(requirePassword);

/**
 * An order page: "/online-orders/0192f6a0-…" (a UUID) matches, "/online-orders/new" does not.
 * https://regex101.com/?regex=%5C%2Fonline-orders%5C%2F%5B0-9a-f-%5D%7B36%7D%24
 */
const ORDER_PAGE = /\/online-orders\/[0-9a-f-]{36}$/;
/**
 * The shopper's order page: "/orders/0192f6a0-…" (a UUID) matches, "/orders" does not.
 * https://regex101.com/?regex=%5C%2Forders%5C%2F%5B0-9a-f-%5D%7B36%7D%24
 */
const SHOPPER_ORDER = /\/orders\/[0-9a-f-]{36}$/;
/**
 * The pay page: "/pay/ab12" matches, "/payments" does not.
 * https://regex101.com/?regex=%5C%2Fpay%5C%2F%5B0-9A-Za-z_-%5D%2B
 */
const PAY_PAGE = /\/pay\/[0-9A-Za-z_-]+/;
/**
 * The pay page's heading: "Order ORD-MN-2627-000001" matches, "Orders" does not.
 * https://regex101.com/?regex=%5EOrder%20
 */
const ORDER_HEADING = /^Order /;
/**
 * The pay button with its amount: "Pay ৳90.00" matches, "Pay with" does not.
 * https://regex101.com/?regex=%5EPay%20%E0%A7%B3
 */
const PAY_BUTTON = /^Pay ৳/;
/**
 * The checkout choice: "Pay online now bKash, Nagad or card…" matches, "Cash on delivery" does not.
 * https://regex101.com/?regex=Pay%20online%20now
 */
const PAY_ONLINE_NOW = /Pay online now/;
/**
 * An order link in the shopper's account: "ORD-MN-2627-000002" matches, "Orders" does not.
 * https://regex101.com/?regex=%5EORD-
 */
const ORDER_LINK = /^ORD-/;
const PHONE_DIGITS = 7;
const PHONE_ORDER_DIGITS = 6;
const ZONE_FEE_PAISA = 3000;
const LONG_TEST_MS = 180_000;
const FIRST_LOAD_MS = 60_000;
const ROUND_TRIP_MS = 30_000;

interface Setup {
  readonly name: string;
  readonly barcode: string;
  readonly variantId: string;
  readonly area: string;
  readonly api: Awaited<ReturnType<typeof productWithStock>>["api"];
  readonly branchId: string;
}

/** A product shown online, the branch delivering to a test area and taking bKash online. */
async function setUp(page: Page): Promise<Setup | null> {
  await signIn(page);
  const { api, name, barcode, variantId, branchId } = await productWithStock(page, {
    online: true,
  });
  if (!branchId) throw new Error("The owner has no branch");
  await api.put("/settings/online.enabled", { value: true, branchId });
  await api.put("/settings/payments.onlineGateways", { value: ["bkash"], branchId });
  const area = `E2E pay area ${Date.now()}`;
  await api.post("/delivery-zones", {
    id: uuidv7(),
    branchId,
    name: area,
    areas: [area],
    postcodes: [],
    feePaisa: ZONE_FEE_PAISA,
    minOrderPaisa: 0,
  });
  return { api, name, barcode, variantId, area, branchId };
}

/** Pays on the pay page with the fake bKash, which pays at once and comes back. */
async function payWithBkash(browser: Browser, path: string) {
  const visitor = await browser.newContext();
  try {
    const payPage = await visitor.newPage();
    await payPage.goto(new URL(path, process.env.E2E_BASE_URL).toString());
    await expect(payPage.getByRole("heading", { name: ORDER_HEADING })).toBeVisible();
    await expect(payPage.getByText("To pay")).toBeVisible();
    await payPage.getByRole("radio", { name: "bKash" }).check();
    await payPage.getByRole("button", { name: PAY_BUTTON }).click();
    await expect(payPage.getByText("Thank you, your payment is received")).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
    // The link keeps saying so.
    await payPage.reload();
    await expect(payPage.getByText("Thank you, your payment is received")).toBeVisible();
  } finally {
    await visitor.close();
  }
}

test("a phone order is paid through its pay link", async ({ page, browser }) => {
  test.setTimeout(LONG_TEST_MS);
  const setup = await setUp(page);
  if (!setup) return;
  const { api, name, barcode, area, branchId } = setup;
  try {
    await page.goto("/online-orders/new");
    await expect(page.getByRole("heading", { name: "Phone order" })).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });
    await page
      .getByLabel("Mobile number")
      .fill(`01788${String(Date.now()).slice(-PHONE_ORDER_DIGITS)}`);
    await page.getByLabel("Name", { exact: true }).fill("E2E Online payer");
    await page.locator("#order-add").click();
    await page.keyboard.type(barcode);
    await page.getByRole("option", { name: new RegExp(name) }).click();
    await page.getByLabel("House and road").fill("House 9, Road 4");
    await page.getByLabel("Area").fill(area);
    await page.locator("#order-slot").click();
    const slots = page.getByRole("option").filter({ hasNotText: "As soon as ready" });
    if ((await slots.count()) > 0) await slots.first().click();
    else await page.keyboard.press("Escape");
    await page.locator("#order-payment").click();
    await page.getByRole("option", { name: "Pay online (link sent by SMS)" }).click();
    await page.getByRole("button", { name: "Place the order" }).click();
    await expect(page).toHaveURL(ORDER_PAGE, { timeout: ROUND_TRIP_MS });
    await expect(page.getByText("Waiting for payment")).toBeVisible();
    await expect(page.getByText("Cancelled if unpaid at")).toBeVisible();
    await page.getByRole("tab", { name: "Customer and delivery" }).click();
    await expect(page.getByText("Paid online (bKash, Nagad or card)")).toBeVisible();

    const orderId = page.url().split("/").pop() ?? "";
    const order = await api.get<{ onlinePayment: { payUrl: string | null } | null }>(
      `/orders/${orderId}`,
    );
    const payUrl = order.onlinePayment?.payUrl ?? "";
    expect(payUrl).toMatch(PAY_PAGE);
    await payWithBkash(browser, new URL(payUrl).pathname);

    await page.reload();
    await expect(page.getByText("Online payment")).toBeVisible();
    await expect(page.getByText("Waiting for payment")).toHaveCount(0);
    await expect(page.getByText("Cancelled if unpaid at")).toHaveCount(0);
  } finally {
    await api.put("/settings/payments.onlineGateways", { value: [], branchId });
  }
});

test("a shopper chooses Pay online now at checkout and pays", async ({ page, browser }) => {
  test.setTimeout(LONG_TEST_MS);
  const setup = await setUp(page);
  if (!setup) return;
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
