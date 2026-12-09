import { expect, test, type Page } from "@playwright/test";
import type { CourierBookingDto } from "@supershop/shared";
import {
  apiLogMark,
  mapCourierDistrict,
  productWithStock,
  requirePassword,
  signIn,
  smsCodeAfter,
  uuidv7,
  askForCode,
} from "./helpers";
import {
  FIRST_LOAD_MS,
  LONG_TEST_MS,
  ORDER_PAGE,
  PHONE_DIGITS,
  PHONE_ORDER_DIGITS,
  ROUND_TRIP_MS,
  SHOPPER_ORDER,
  takaText,
} from "./online-payment-flow";

/**
 * A remittance's page: "/couriers/remittances/0192f6a0-…" (a UUID) matches, ".../new" does not.
 * https://regex101.com/?regex=%5C%2Fcouriers%5C%2Fremittances%5C%2F%5B0-9a-f-%5D%7B36%7D%24
 */
const REMITTANCE_PAGE = /\/couriers\/remittances\/[0-9a-f-]{36}$/;
/**
 * A booking's page: "/couriers/0192f6a0-…" (a UUID) matches, "/couriers/remittances" does not.
 * https://regex101.com/?regex=%5C%2Fcouriers%5C%2F%5B0-9a-f-%5D%7B36%7D%24
 */
const BOOKING_PAGE = /\/couriers\/[0-9a-f-]{36}$/;
/**
 * The parcel label's file: "parcel-ORD-MN-2627-000004.pdf" matches, "label.pdf" does not.
 * https://regex101.com/?regex=%5Eparcel-.*%5C.pdf%24
 */
const LABEL_FILE = /^parcel-.*\.pdf$/;
/**
 * The tracking tab with its count: "Tracking (2)" matches, "Parcel tracking" does not.
 * https://regex101.com/?regex=%5ETracking
 */
const TRACKING_TAB = /^Tracking/;
/**
 * The courier choice at checkout: "Courier Outside our delivery areas…" matches, "Home delivery"
 * does not. https://regex101.com/?regex=%5ECourier
 */
const COURIER_CHOICE = /^Courier/;
const ZONE_FEE_PAISA = 3_000;
/**
 * Any visible text, to pick a shop button: "Main branch" matches, "" does not.
 * https://regex101.com/?regex=%5CS
 */
const SOMETHING = /\S/;

/**
 * Task 7.19 on 7.9, couriers (ONL-18, INT-03, INT-11, D-171): a phone order outside the delivery
 * areas is sent by courier, its address found on the (development) map; once packed it is booked
 * with the development Pathao, its label printed, the booking cancelled and booked again; the
 * bookings list finds it; Pathao's cash payout is pasted, matched (our parcel is not delivered yet
 * and one line is not ours) and posted with the exceptions accepted. Needs the API started with
 * PATHAO_MODE=fake and MAPS_MODE=fake.
 */
test.skip(({ isMobile }) => isMobile, "Runs once; one courier order is enough");
test.beforeEach(requirePassword);

const CHARGE_PAISA = 7_000;
const UNKNOWN_PAISA = 50_000;
const OPENING_PAISA = 0;
const STAMP_DIGITS = 6;

/** Waits for a dialog to close, so the page behind it can be found by role again. */
const noDialog = (page: Page) => expect(page.getByRole("dialog")).toHaveCount(0);

test("a courier order is booked, printed, rebooked and its cash remitted", async ({ page }) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const { api, name, barcode, branchId } = await productWithStock(page, { online: true });
  if (!branchId) throw new Error("The owner has no branch");
  const stamp = String(Date.now()).slice(-STAMP_DIGITS);
  await api.put("/settings/online.enabled", { value: true, branchId });
  await api.put("/settings/online.couriers", { value: ["pathao"], branchId });
  await mapCourierDistrict(api, "pathao", "Bogura");
  try {
    // The phone order: courier, the address found on the map.
    await page.goto("/online-orders/new");
    await expect(page.getByRole("heading", { name: "Phone order" })).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });
    await page
      .getByLabel("Mobile number")
      .fill(`01799${String(Date.now()).slice(-PHONE_ORDER_DIGITS)}`);
    await page.getByLabel("Name", { exact: true }).fill("E2E Courier buyer");
    await page.locator("#order-add").click();
    await page.keyboard.type(barcode);
    await page.getByRole("option", { name }).click();
    await page.locator("#order-fulfilment").click();
    await page.getByRole("option", { name: "Courier (outside our delivery areas)" }).click();
    await page.getByRole("button", { name: "Place the order" }).click();
    await expect(page.locator("#order-district-error")).toHaveText("Choose the district");
    await page.locator("#order-map").click();
    await page.keyboard.type("Satmatha");
    await page.getByRole("option", { name: "Satmatha, Bogura" }).click();
    await expect(page.getByText("Filled from the map: Satmatha, Bogura")).toBeVisible();
    await expect(page.getByLabel("Area or union")).toHaveValue("Sadar");
    await page.getByLabel("House and road").fill("House 7, Kabi Nazrul Road");
    await expect(page.locator("#order-slot")).toHaveCount(0);
    await page.getByRole("button", { name: "Place the order" }).click();
    await expect(page).toHaveURL(ORDER_PAGE, { timeout: ROUND_TRIP_MS });
    const orderId = page.url().split("/").pop() ?? "";
    await expect(page.getByText("Courier · Phone")).toBeVisible();
    await expect(page.getByText("Not booked")).toBeVisible();

    // Packed through the API, the order is booked from its page.
    const order = await api.get<{ number: string; items: { id: string; qtyMilli: number }[] }>(
      `/orders/${orderId}`,
    );
    await api.post(`/orders/${orderId}/confirm`, {});
    await api.post(`/orders/${orderId}/start-picking`, {});
    await api.post(`/orders/${orderId}/pick`, {
      lines: order.items.map((item) => ({ itemId: item.id, pickedMilli: item.qtyMilli })),
    });
    await api.post(`/orders/${orderId}/pack`, {});
    await page.reload();
    await expect(page.getByRole("button", { name: "Dispatch" })).toHaveCount(0);
    await page.getByRole("button", { name: "Book courier" }).click();
    const book = page.getByRole("dialog");
    await book.locator("#parcel-courier").click();
    await page.getByRole("option", { name: "Pathao" }).click();
    await book.getByLabel("Weight (kg)").fill("0");
    await book.getByRole("button", { name: "Book courier" }).click();
    await expect(book.getByText("Enter the parcel's weight in kg")).toBeVisible();
    await book.getByLabel("Weight (kg)").fill("1.5");
    await book.getByLabel("Instructions for the rider").fill("Fragile, call first");
    await book.getByRole("button", { name: "Book courier" }).click();
    await noDialog(page);
    await page.getByRole("tab", { name: "Parcel" }).click();
    await expect(page.getByText("Booked, waiting for pickup").first()).toBeVisible();
    await expect(page.getByText("1.5 kg")).toBeVisible();

    // The label, a fresh word from the courier, then cancelled and booked again.
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Print label" }).click();
    expect((await download).suggestedFilename()).toMatch(LABEL_FILE);
    await page.getByRole("button", { name: "Ask the courier now" }).click();
    await expect(page.getByText("Pathao: Booked, waiting for pickup")).toBeVisible();
    await page.getByRole("button", { name: "Cancel booking" }).click();
    const cancel = page.getByRole("dialog");
    await cancel.getByLabel("Reason").fill("E2E: the customer asked for another day");
    await cancel.getByRole("button", { name: "Cancel booking" }).click();
    await noDialog(page);
    await expect(page.getByText("Cancelled", { exact: true }).first()).toBeVisible();
    await page.getByRole("button", { name: "Book again" }).first().click();
    const again = page.getByRole("dialog");
    await expect(again.getByLabel("Weight (kg)")).toHaveValue("1.5");
    await again.getByRole("button", { name: "Book courier" }).click();
    await noDialog(page);
    await expect(page.getByText("Booked, waiting for pickup").first()).toBeVisible();

    const [booking] = await api.get<CourierBookingDto[]>(
      `/couriers/bookings?orderId=${orderId}&status=booked`,
    );
    if (!booking?.consignmentId) throw new Error("The order has no live booking");

    // The bookings list finds it; its page shows the tracking.
    await page.goto("/couriers?courier=pathao&status=booked");
    await expect(page.getByRole("heading", { name: "Courier bookings" })).toBeVisible();
    await page.getByText(order.number).first().click();
    await expect(page).toHaveURL(BOOKING_PAGE);
    await expect(
      page.getByRole("heading", { name: `Parcel of order ${order.number}` }),
    ).toBeVisible();
    await page.getByRole("tab", { name: TRACKING_TAB }).click();
    await expect(page.getByRole("list", { name: "Parcel tracking" })).toBeVisible();

    // Pathao's payout: our parcel (not delivered yet in our records) and one that is not ours.
    const bank = await api.post<{ id: string; name: string }>("/cash-accounts", {
      id: uuidv7(),
      type: "bank",
      name: `E2E Courier Bank ${stamp}`,
      branchId: null,
      bankName: "Test Bank",
      accountNo: `CR-${stamp}`,
      openingBalancePaisa: OPENING_PAISA,
    });
    const reference = `E2E-PATHAO-${stamp}`;
    await page.goto("/couriers/remittances/new");
    await expect(page.getByRole("heading", { name: "New courier remittance" })).toBeVisible();
    await page.locator("#cr-courier").click();
    await page.getByRole("option", { name: "Pathao" }).click();
    await page.getByLabel("Payment reference").fill(reference);
    await page.locator("#cr-account").click();
    await page.getByRole("option", { name: `${bank.name} · company` }).click();
    await page.getByRole("button", { name: "Paste parcels" }).click();
    await page
      .getByRole("dialog")
      .getByLabel("Rows")
      .fill(
        [
          "Consignment\tCOD\tCharge",
          `${booking.consignmentId}\t${takaText(booking.codPaisa)}\t${takaText(CHARGE_PAISA)}`,
          `E2E-NOT-OURS-${stamp}\t${takaText(UNKNOWN_PAISA)}\t0`,
        ].join("\n"),
      );
    await page.getByRole("button", { name: "Add the parcels" }).click();
    await noDialog(page);
    await expect(
      page.getByLabel("Totals of the parcels").getByText("2", { exact: true }),
    ).toBeVisible();
    // The paste says what it added beside the lines, not in a toast over the form's buttons.
    await expect(
      page.getByRole("status").filter({ hasText: "2 parcels added; row 1 skipped" }),
    ).toBeVisible();
    await page.getByLabel("Net paid in").fill("1");
    await page.getByRole("button", { name: "Save and match" }).click();
    await expect(page.getByText("Does not equal the cash less the charges")).toBeVisible();
    const net = booking.codPaisa - CHARGE_PAISA + UNKNOWN_PAISA;
    await page.getByLabel("Net paid in").fill(takaText(net));
    await page.getByRole("button", { name: "Save and match" }).click();
    await expect(page).toHaveURL(REMITTANCE_PAGE, { timeout: ROUND_TRIP_MS });
    await expect(page.getByText("Draft").first()).toBeVisible();

    const parcels = page.getByRole("table", { name: "Remittance parcels" });
    await expect(parcels.getByText("Not delivered in our records")).toBeVisible();
    await expect(parcels.getByText("Not one of our parcels")).toBeVisible();
    await expect(parcels.getByRole("link", { name: booking.consignmentId })).toBeVisible();

    await page.getByRole("button", { name: "Post", exact: true }).click();
    const post = page.getByRole("dialog");
    await post.getByRole("button", { name: "Post remittance" }).click();
    await expect(post.getByText("Parcels still need checking")).toBeVisible();
    await post.getByRole("switch", { name: "Post the parcels that do not match" }).click();
    await post.getByLabel("Note").fill("E2E: the parcel was delivered after the sheet");
    await post.getByRole("button", { name: "Post remittance" }).click();
    await noDialog(page);
    await expect(page.getByText("Posted").first()).toBeVisible();
    await page.getByRole("tab", { name: "Details" }).click();
    await expect(page.getByRole("link", { name: "Open the entry" })).toBeVisible();
  } finally {
    await api.put("/settings/online.couriers", { value: [], branchId });
  }
});

test("a branch's couriers and district are set on the rules page", async ({ page }) => {
  await signIn(page);
  const { api } = await productWithStock(page);
  try {
    await page.goto("/settings/rules");
    const couriers = page
      .getByRole("listitem")
      .filter({ has: page.getByText("Couriers for out-of-area orders", { exact: true }) });
    await couriers.getByRole("checkbox", { name: "Steadfast" }).check();
    await couriers.getByRole("checkbox", { name: "Pathao" }).check();
    await expect(couriers.getByText("(first choice)")).toBeVisible();
    await couriers.getByRole("button", { name: "Prefer Pathao over Steadfast" }).click();
    await couriers.getByRole("button", { name: "Save" }).click();
    await expect(couriers.getByRole("button", { name: "Save" })).toBeDisabled();

    const district = page
      .getByRole("listitem")
      .filter({ has: page.getByText("Branch district (courier rates)", { exact: true }) });
    await district.locator("#setting-online-courierHomeDistrict").click();
    await page.getByRole("option", { name: "Bogura", exact: true }).click();
    await district.getByRole("button", { name: "Save" }).click();
    await expect(district.getByRole("button", { name: "Save" })).toBeDisabled();

    const saved = await api.get<{ key: string; value: unknown }[]>("/settings");
    const value = (key: string) => saved.find((setting) => setting.key === key)?.value;
    expect(value("online.couriers")).toEqual(["pathao", "steadfast"]);
    expect(value("online.courierHomeDistrict")).toBe("Bogura");
  } finally {
    await api.put("/settings/online.couriers", { value: [] });
    await api.put("/settings/online.courierHomeDistrict", { value: null });
  }
});

test("a shopper outside the delivery areas sends the order by courier", async ({
  page,
  browser,
}) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const { api, name, branchId } = await productWithStock(page, { online: true });
  if (!branchId) throw new Error("The owner has no branch");
  await api.put("/settings/online.enabled", { value: true, branchId });
  await api.put("/settings/online.couriers", { value: ["steadfast"], branchId });
  // Home delivery reaches one area only, so the shopper's area is outside it.
  const stamp = String(Date.now());
  await api.post("/delivery-zones", {
    id: uuidv7(),
    branchId,
    name: `E2E near ${stamp}`,
    areas: [`E2E near ${stamp}`],
    postcodes: [],
    feePaisa: ZONE_FEE_PAISA,
    minOrderPaisa: 0,
  });
  const [product] = await api.get<{ slug: string }[]>(
    `/products?q=${encodeURIComponent(name)}&pageSize=1`,
  );
  const shopperContext = await browser.newContext();
  try {
    const shopper = await shopperContext.newPage();
    const phone = `0178${String(Date.now()).slice(-PHONE_DIGITS)}`;
    await shopper.goto("/sign-in?next=%2F");
    await shopper.getByLabel("Mobile number").fill(phone);
    const from = apiLogMark();
    await askForCode(shopper);
    await shopper.getByLabel("Code").fill(await smsCodeAfter(from, phone));
    await shopper.getByRole("button", { name: "Sign in" }).click();
    await shopper.waitForLoadState("networkidle");
    await shopper.goto(`/p/${product?.slug ?? ""}`);
    const choose = shopper.getByRole("heading", { name: "Choose your shop" });
    if (await choose.isVisible().catch(() => false))
      await shopper.getByRole("button").filter({ hasText: SOMETHING }).first().click();
    await shopper
      .getByRole("button", { name: `Add ${name} to the cart` })
      .first()
      .click();

    // Home delivery does not reach this area; the summary offers the courier.
    await shopper.goto("/checkout");
    await shopper.getByLabel("House and road").fill("House 3, Jhawtola");
    await shopper.getByLabel("Area or union").fill(`E2E far away ${Date.now()}`);
    await shopper.getByRole("button", { name: "Send it by courier instead" }).click({
      timeout: ROUND_TRIP_MS,
    });
    await expect(shopper.getByRole("radio", { name: COURIER_CHOICE })).toBeChecked();
    await expect(shopper.getByText("Choose the district to see your total.")).toBeVisible();
    await shopper.locator("#address-map").click();
    await shopper.keyboard.type("Sat");
    await shopper.getByRole("option", { name: "Satmatha, Bogura" }).click();
    await expect(shopper.getByLabel("House and road")).toHaveValue("House 3, Jhawtola");
    await expect(shopper.getByText("Courier delivery")).toBeVisible({ timeout: ROUND_TRIP_MS });
    await expect(shopper.getByRole("button", { name: "Place order" })).toBeEnabled({
      timeout: ROUND_TRIP_MS,
    });
    await shopper.getByRole("button", { name: "Place order" }).click();
    await expect(shopper).toHaveURL(SHOPPER_ORDER, { timeout: ROUND_TRIP_MS });

    const orderId = new URL(shopper.url()).pathname.split("/").pop() ?? "";
    const order = await api.get<{ fulfilment: string; address: { district?: string } }>(
      `/orders/${orderId}`,
    );
    expect(order).toMatchObject({ fulfilment: "courier", address: { district: "Bogura" } });
  } finally {
    await shopperContext.close();
    await api.put("/settings/online.couriers", { value: [], branchId });
  }
});
