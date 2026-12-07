import { expect, test } from "@playwright/test";
import type { BeatDto, SalesOrderDto, VisitDto } from "@supershop/shared";
import { productWithStock, requirePassword, signIn, uuidv7 } from "./helpers";
import { FIRST_LOAD_MS, LONG_TEST_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * Task 7.20 (B2B-06, B2B-07, D-173): the sales rep's phone at `/m/field-sales`. Today's beat lists
 * the customer with what they owe; at the shop the rep takes an order priced by the server at the
 * customer's price and confirms it, takes a payment, and records a later visit to a shut shop.
 * Each visit is kept with the phone's position.
 */
test.skip(({ isMobile }) => isMobile, "Runs once at phone size in its own context");
test.beforeEach(requirePassword);

const STAMP_DIGITS = 6;
const PHONE_WIDTH = 390;
const PHONE_HEIGHT = 844;
const PHONE_SIZE = { width: PHONE_WIDTH, height: PHONE_HEIGHT };
/** Sherpur bazar, Bogura. */
const REP_LAT = 24.6702;
const REP_LNG = 89.4199;
const REP = { latitude: REP_LAT, longitude: REP_LNG };
const COORD_DIGITS = 4;
const CREDIT_LIMIT_PAISA = 5_000_000;
const TERMS_DAYS = 15;
/** Two pieces of the test soap at its shelf price (৳60, no VAT). */
const ORDER_QTY = "2";
const ORDER_TOTAL_PAISA = 12_000;
const ORDER_TOTAL_TEXT = "৳120.00";
const PAYMENT_TAKA = "100";
const PAYMENT_PAISA = 10_000;
const ORDER_QTY_MILLI = 2_000;
const VISITS_RECORDED = 3;

/** Beat weekdays in `Date.getUTCDay()` order. */
const WEEKDAYS_FROM_SUNDAY = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

/** Today's weekday in Dhaka, as a beat names it. */
function todayWeekday() {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());
  return WEEKDAYS_FROM_SUNDAY[new Date(`${today}T00:00:00Z`).getUTCDay()] ?? "sat";
}

test("a sales rep works their beat: order, payment and a shut shop", async ({ page, browser }) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const { api, name, variantId, branchId } = await productWithStock(page);
  if (!branchId) throw new Error("The owner has no branch");
  const me = await api.get<{ user: { id: string } }>("/auth/me");
  // A run that failed half-way leaves its beat on the rep's day: retire it.
  const old = await api.get<BeatDto[]>(`/b2b/beats?salesRepId=${me.user.id}&pageSize=100`);
  await Promise.all(
    old
      .filter((entry) => entry.isActive && entry.name.startsWith("E2E beat"))
      .map((entry) => api.patch(`/b2b/beats/${entry.id}`, { isActive: false })),
  );
  const stamp = String(Date.now()).slice(-STAMP_DIGITS);
  const customerId = uuidv7();
  const shop = `E2E Field Store ${stamp}`;
  await api.post("/b2b/customers", {
    newCustomer: { id: customerId, name: shop, phone: `0181${stamp}0` },
    legalName: `${shop} Ltd`,
    branchId,
    salesRepId: me.user.id,
    paymentTermsDays: TERMS_DAYS,
    addresses: [
      {
        id: uuidv7(),
        label: "Shop",
        address: {
          line: "12 Bazar Road",
          area: "Sherpur",
          location: { lat: REP_LAT, lng: REP_LNG },
        },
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
  const beatId = uuidv7();
  const beat = `E2E beat ${stamp}`;
  await api.post("/b2b/beats", {
    id: beatId,
    name: beat,
    branchId,
    salesRepId: me.user.id,
    weekdays: [todayWeekday()],
    customerIds: [customerId],
  });
  const visits = () => api.get<VisitDto[]>(`/b2b/visits?customerId=${customerId}&pageSize=10`);

  const phone = await browser.newContext({
    viewport: PHONE_SIZE,
    geolocation: REP,
    permissions: ["geolocation"],
  });
  const rep = await phone.newPage();
  try {
    await signIn(rep);
    await rep.goto("/m/field-sales");
    const stops = rep.getByRole("list", { name: `Customers on ${beat}` });
    await expect(stops).toContainText(shop, { timeout: FIRST_LOAD_MS });
    await expect(stops).toContainText("Not visited yet");

    // At the shop: an order, priced by the server, then confirmed.
    await rep.getByRole("button", { name: `Record a visit to ${shop}` }).click();
    const dialog = rep.getByRole("dialog");
    await dialog.getByRole("button", { name: "Price the order" }).click();
    await expect(dialog.getByText("Add at least one product")).toBeVisible();
    await dialog.getByRole("combobox", { name: "Add a product" }).click();
    await rep.getByPlaceholder("Search…").fill(name);
    await rep.getByRole("option", { name }).first().click();
    await dialog.getByLabel(`Quantity of ${name}`).fill(ORDER_QTY);
    await dialog.getByRole("button", { name: "Price the order" }).click();
    const priced = dialog.getByRole("region", { name: "Priced order" });
    await expect(priced).toContainText(ORDER_TOTAL_TEXT);
    await dialog.getByLabel("Note").fill("Wants delivery before Friday");
    await dialog.getByRole("button", { name: "Confirm the order" }).click();
    await expect(dialog).toBeHidden({ timeout: ROUND_TRIP_MS });
    await expect(stops.getByText("Visited today")).toBeVisible();
    const [ordered] = await visits();
    expect(ordered?.outcome).toBe("order");
    expect(ordered?.note).toBe("Wants delivery before Friday");
    expect(ordered?.location?.lat ?? 0).toBeCloseTo(REP_LAT, COORD_DIGITS);
    const order = await api.get<SalesOrderDto>(`/b2b/sales-orders/${ordered?.salesOrder?.id}`);
    expect(order).toMatchObject({
      status: "confirmed",
      source: "field",
      totalPaisa: ORDER_TOTAL_PAISA,
    });

    // The goods go out on a challan; its invoice is what the customer owes.
    await api.post("/b2b/challans", {
      id: uuidv7(),
      salesOrderId: order.id,
      lines: [{ variantId, qtyMilli: ORDER_QTY_MILLI }],
    });
    await rep.reload();
    await expect(stops).toContainText(ORDER_TOTAL_TEXT, { timeout: FIRST_LOAD_MS });

    // A payment on the account: a mobile wallet needs its transaction ID.
    await rep.getByRole("button", { name: `Record a visit to ${shop}` }).click();
    await dialog.getByRole("tab", { name: "Payment" }).click();
    await dialog.getByLabel("Amount received").fill(PAYMENT_TAKA);
    await dialog.getByRole("combobox", { name: "Paid by" }).click();
    await rep.getByRole("option", { name: "bKash" }).click();
    await dialog.getByRole("button", { name: "Take the payment" }).click();
    await expect(dialog.getByText("Enter the transaction ID")).toBeVisible();
    await dialog.getByLabel("Transaction ID").fill(`TX${stamp}`);
    await dialog.getByRole("button", { name: "Take the payment" }).click();
    await expect(dialog).toBeHidden({ timeout: ROUND_TRIP_MS });
    await expect(rep.getByText("received", { exact: false }).first()).toBeVisible();
    const [collected] = await visits();
    expect(collected?.outcome).toBe("collection");
    expect(collected?.payment?.amountPaisa).toBe(PAYMENT_PAISA);

    // Later the shop is shut.
    await rep.getByRole("button", { name: `Record a visit to ${shop}` }).click();
    await dialog.getByRole("tab", { name: "No sale" }).click();
    await dialog.getByLabel("Shop closed").check();
    await dialog.getByRole("button", { name: "Record the visit" }).click();
    await expect(dialog).toBeHidden({ timeout: ROUND_TRIP_MS });
    await expect(stops).toContainText("Shop closed");
    const all = await visits();
    expect(all).toHaveLength(VISITS_RECORDED);
    expect(all[0]?.outcome).toBe("closed");
  } finally {
    await phone.close();
    // The beat is retired so later runs list only their own.
    await api.patch(`/b2b/beats/${beatId}`, { isActive: false });
  }
});
