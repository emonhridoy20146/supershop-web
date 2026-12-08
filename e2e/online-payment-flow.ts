import { expect, type Browser, type Page } from "@playwright/test";
import { productWithStock, signIn, uuidv7 } from "./helpers";

/**
 * Online payment of orders (task 7.19, ONL-14, INT-01, D-170) for the e2e specs: a branch that
 * delivers to a test area and takes bKash online, a phone order paid online, and paying its link
 * on the development (fake) bKash. Needs the API started with BKASH_MODE=fake and
 * PUBLIC_WEB_URL / PUBLIC_API_URL set to this web server.
 */

/**
 * An order page: "/online-orders/0192f6a0-…" (a UUID) matches, "/online-orders/new" does not.
 * https://regex101.com/?regex=%5C%2Fonline-orders%5C%2F%5B0-9a-f-%5D%7B36%7D%24
 */
export const ORDER_PAGE = /\/online-orders\/[0-9a-f-]{36}$/;
/**
 * The shopper's order page: "/orders/0192f6a0-…" (a UUID) matches, "/orders" does not.
 * https://regex101.com/?regex=%5C%2Forders%5C%2F%5B0-9a-f-%5D%7B36%7D%24
 */
export const SHOPPER_ORDER = /\/orders\/[0-9a-f-]{36}$/;
/**
 * The pay page: "/pay/ab12" matches, "/payments" does not.
 * https://regex101.com/?regex=%5C%2Fpay%5C%2F%5B0-9A-Za-z_-%5D%2B
 */
export const PAY_PAGE = /\/pay\/[0-9A-Za-z_-]+/;
/**
 * The pay page's heading: "Order ORD-MN-2627-000001" matches, "Orders" does not.
 * https://regex101.com/?regex=%5EOrder%20
 */
export const ORDER_HEADING = /^Order /;
/**
 * The pay button with its amount: "Pay ৳90.00" matches, "Pay with" does not.
 * https://regex101.com/?regex=%5EPay%20%E0%A7%B3
 */
export const PAY_BUTTON = /^Pay ৳/;
/**
 * The checkout choice: "Pay online now bKash, Nagad or card…" matches, "Cash on delivery" does not.
 * https://regex101.com/?regex=Pay%20online%20now
 */
export const PAY_ONLINE_NOW = /Pay online now/;
/**
 * An order link in the shopper's account: "ORD-MN-2627-000002" matches, "Orders" does not.
 * https://regex101.com/?regex=%5EORD-
 */
export const ORDER_LINK = /^ORD-/;
export const PHONE_DIGITS = 7;
export const PHONE_ORDER_DIGITS = 6;
export const ZONE_FEE_PAISA = 3000;
export const LONG_TEST_MS = 180_000;
export const FIRST_LOAD_MS = 60_000;
export const ROUND_TRIP_MS = 30_000;

const DECIMALS = 2;

/** Paisa as the plain taka a money field takes: 125050 → "1250.50" (whole paisa, not negative). */
export function takaText(amountPaisa: number): string {
  const digits = String(amountPaisa).padStart(DECIMALS + 1, "0");
  return `${digits.slice(0, -DECIMALS)}.${digits.slice(-DECIMALS)}`;
}

export interface Setup {
  readonly name: string;
  readonly barcode: string;
  readonly variantId: string;
  readonly area: string;
  readonly api: Awaited<ReturnType<typeof productWithStock>>["api"];
  readonly branchId: string;
}

/**
 * A product shown online, the branch delivering to a test area and taking bKash online. `hold`
 * (ONL-23, D-206): the fake bKash holds the money and packing takes what was picked; off (the
 * default here), the order is paid in full as before. Each spec says which it tests.
 */
export async function setUp(page: Page, options: { hold?: boolean } = {}): Promise<Setup> {
  await signIn(page);
  const { api, name, barcode, variantId, branchId } = await productWithStock(page, {
    online: true,
  });
  if (!branchId) throw new Error("The owner has no branch");
  await api.put("/settings/online.enabled", { value: true, branchId });
  await api.put("/settings/payments.onlineGateways", { value: ["bkash"], branchId });
  await api.put("/settings/payments.preAuthorise", { value: options.hold ?? false, branchId });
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

/** Pays on the pay page with the fake bKash, which pays (or holds) at once and comes back. */
export async function payWithBkash(
  browser: Browser,
  path: string,
  options: { hold?: boolean } = {},
) {
  const done = options.hold
    ? "Thank you, the amount is held"
    : "Thank you, your payment is received";
  const visitor = await browser.newContext();
  try {
    const payPage = await visitor.newPage();
    await payPage.goto(new URL(path, process.env.E2E_BASE_URL).toString());
    await expect(payPage.getByRole("heading", { name: ORDER_HEADING })).toBeVisible();
    await expect(payPage.getByText("To pay")).toBeVisible();
    await payPage.getByRole("radio", { name: "bKash" }).check();
    await payPage.getByRole("button", { name: PAY_BUTTON }).click();
    await expect(payPage.getByText(done)).toBeVisible({ timeout: ROUND_TRIP_MS });
    // The link keeps saying so.
    await payPage.reload();
    await expect(payPage.getByText(done)).toBeVisible();
  } finally {
    await visitor.close();
  }
}

/** A phone order paid online, placed through the screen; returns the order's id. */
export async function placePhoneOrderPayingOnline(page: Page, setup: Setup): Promise<string> {
  const { name, barcode, area } = setup;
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
  return page.url().split("/").pop() ?? "";
}

/** The order's signed pay link, as the API built it. */
export async function payLinkOf(setup: Setup, orderId: string): Promise<string> {
  const order = await setup.api.get<{ onlinePayment: { payUrl: string | null } | null }>(
    `/orders/${orderId}`,
  );
  const payUrl = order.onlinePayment?.payUrl ?? "";
  expect(payUrl).toMatch(PAY_PAGE);
  return new URL(payUrl).pathname;
}
