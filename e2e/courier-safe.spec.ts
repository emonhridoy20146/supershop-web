import { expect, test, type Page } from "@playwright/test";
import {
  apiLogMark,
  mapCourierDistrict,
  productWithStock,
  requirePassword,
  signIn,
  smsCodeAfter,
  uuidv7,
} from "./helpers";
import {
  FIRST_LOAD_MS,
  LONG_TEST_MS,
  ORDER_PAGE,
  PHONE_DIGITS,
  PHONE_ORDER_DIGITS,
  ROUND_TRIP_MS,
} from "./online-payment-flow";

/**
 * CAT-23 (D-190): liquids, glass, chilled and frozen items stay out of courier parcels unless the
 * branch allows them. Needs the API with PATHAO_MODE=fake and MAPS_MODE=fake (as `couriers`).
 */

test.skip(({ isMobile }) => isMobile, "Runs once; one courier order is enough");
test.beforeEach(requirePassword);

interface ProductRow {
  id: string;
  courierHazards: string[];
  courierBlockedBy: string[];
}

const noDialog = (page: Page) => expect(page.getByRole("dialog")).toHaveCount(0);

test("a liquid is refused by the courier until the branch allows liquids", async ({ page }) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const { api, name, barcode, branchId } = await productWithStock(page, { online: true });
  if (!branchId) throw new Error("The owner has no branch");
  await api.put("/settings/online.enabled", { value: true, branchId });
  await api.put("/settings/online.couriers", { value: ["pathao"], branchId });
  await mapCourierDistrict(api, "pathao", "Bogura");
  await api.put("/settings/online.courierAllowedHazards", { value: [] });
  const [found] = await api.get<ProductRow[]>(`/products?q=${encodeURIComponent(name)}&pageSize=1`);
  if (!found) throw new Error("The product was not made");
  try {
    // A courier order while the product is still courier-safe.
    await page.goto("/online-orders/new");
    await expect(page.getByRole("heading", { name: "Phone order" })).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });
    await page
      .getByLabel("Mobile number")
      .fill(`01799${String(Date.now()).slice(-PHONE_ORDER_DIGITS)}`);
    await page.getByLabel("Name", { exact: true }).fill("E2E Courier-safe buyer");
    await page.locator("#order-add").click();
    await page.keyboard.type(barcode);
    await page.getByRole("option", { name }).click();
    await page.locator("#order-fulfilment").click();
    await page.getByRole("option", { name: "Courier (outside our delivery areas)" }).click();
    await page.locator("#order-map").click();
    await page.keyboard.type("Satmatha");
    await page.getByRole("option", { name: "Satmatha, Bogura" }).click();
    await page.getByLabel("House and road").fill("House 9, Kabi Nazrul Road");
    await page.getByRole("button", { name: "Place the order" }).click();
    await expect(page).toHaveURL(ORDER_PAGE, { timeout: ROUND_TRIP_MS });
    const orderId = page.url().split("/").pop() ?? "";

    // The product is marked liquid on its form.
    await page.goto(`/products/${found.id}?tab=details`);
    const liquid = page.getByRole("checkbox", { name: "Liquid" });
    await expect(liquid).toBeVisible({ timeout: FIRST_LOAD_MS });
    await expect(page.getByText("May go by courier.")).toBeVisible();
    await liquid.check();
    await expect(page.getByText(/Kept out of courier shipments \(Liquid\)/)).toBeVisible();
    await page.getByRole("button", { name: "Save product" }).click();
    await expect
      .poll(async () => (await api.get<ProductRow>(`/products/${found.id}`)).courierHazards, {
        timeout: ROUND_TRIP_MS,
      })
      .toEqual(["liquid"]);
    expect((await api.get<ProductRow>(`/products/${found.id}`)).courierBlockedBy).toEqual([
      "liquid",
    ]);

    await expect(page.getByText("Not by courier", { exact: true }).first()).toBeVisible();

    // The products list says so too, with the reason.
    await page.goto(`/products?q=${encodeURIComponent(name)}`);
    await expect(page.getByText("Not by courier: Liquid").first()).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });

    // A new phone order by courier is refused; the line is marked.
    await page.goto("/online-orders/new");
    await page
      .getByLabel("Mobile number")
      .fill(`01799${String(Date.now()).slice(-PHONE_ORDER_DIGITS)}`);
    await page.getByLabel("Name", { exact: true }).fill("E2E Courier-safe second buyer");
    await page.locator("#order-add").click();
    await page.keyboard.type(barcode);
    await page.getByRole("option", { name }).click();
    await page.locator("#order-fulfilment").click();
    await page.getByRole("option", { name: "Courier (outside our delivery areas)" }).click();
    await page.locator("#order-map").click();
    await page.keyboard.type("Satmatha");
    await page.getByRole("option", { name: "Satmatha, Bogura" }).click();
    await page.getByLabel("House and road").fill("House 9, Kabi Nazrul Road");
    await page.getByRole("button", { name: "Place the order" }).click();
    await expect(page.getByText("The order could not be placed")).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
    await expect(
      page.getByRole("list", { name: "Order lines" }).getByText("Not by courier"),
    ).toBeVisible();

    // Packed, the order cannot be booked: the dialog names the item and why.
    const order = await api.get<{ items: { id: string; qtyMilli: number }[] }>(
      `/orders/${orderId}`,
    );
    await api.post(`/orders/${orderId}/confirm`, {});
    await api.post(`/orders/${orderId}/start-picking`, {});
    await api.post(`/orders/${orderId}/pick`, {
      lines: order.items.map((item) => ({ itemId: item.id, pickedMilli: item.qtyMilli })),
    });
    await api.post(`/orders/${orderId}/pack`, {});
    const book = async () => {
      await page.goto(`/online-orders/${orderId}`);
      await page.getByRole("button", { name: "Book courier" }).click({ timeout: FIRST_LOAD_MS });
      const dialog = page.getByRole("dialog");
      await dialog.locator("#parcel-courier").click();
      await page.getByRole("option", { name: "Pathao" }).click();
      await dialog.getByLabel("Weight (kg)").fill("1");
      await dialog.getByRole("button", { name: "Book courier" }).click();
      return dialog;
    };
    const refused = await book();
    await expect(refused.getByText("A courier may not carry these items")).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
    await expect(refused.getByText(`${name} (Liquid)`)).toBeVisible();
    await refused.getByRole("button", { name: "Cancel" }).click();
    await noDialog(page);

    // The rules page allows liquids; the same booking goes through.
    await page.goto("/settings/rules");
    const allowed = page
      .getByRole("listitem")
      .filter({ has: page.getByText("Courier may carry", { exact: true }) });
    const allowLiquid = allowed.getByRole("checkbox", { name: "Liquid" });
    await expect(allowLiquid).not.toBeChecked({ timeout: FIRST_LOAD_MS });
    await allowLiquid.check();
    await allowed.getByRole("button", { name: "Save" }).click();
    await expect(allowed.getByRole("button", { name: "Save" })).toBeDisabled({
      timeout: ROUND_TRIP_MS,
    });
    await book();
    await noDialog(page);
    await page.getByRole("tab", { name: "Parcel" }).click();
    await expect(page.getByText("Booked, waiting for pickup").first()).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
  } finally {
    await api.put("/settings/online.courierAllowedHazards", { value: [] });
    await api.put("/settings/online.couriers", { value: [], branchId });
  }
});

const ZONE_FEE_PAISA = 3_000;
const SOMETHING = /\S/;
const COURIER_CHOICE = /^Courier/;
const DELIVERY_CHOICE = /^Home delivery/;

test("a shopper choosing courier for a liquid is offered home delivery", async ({
  page,
  browser,
}) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const { api, name, branchId } = await productWithStock(page, { online: true });
  if (!branchId) throw new Error("The owner has no branch");
  await api.put("/settings/online.enabled", { value: true, branchId });
  await api.put("/settings/online.couriers", { value: ["steadfast"], branchId });
  await api.put("/settings/online.courierAllowedHazards", { value: [] });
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
  const [product] = await api.get<{ id: string; slug: string }[]>(
    `/products?q=${encodeURIComponent(name)}&pageSize=1`,
  );
  if (!product) throw new Error("The product was not made");
  await api.patch(`/products/${product.id}`, { courierHazards: ["liquid"] });
  const shopperContext = await browser.newContext();
  try {
    const shopper = await shopperContext.newPage();
    const phone = `0178${String(Date.now()).slice(-PHONE_DIGITS)}`;
    await shopper.goto("/sign-in?next=%2F");
    await shopper.getByLabel("Mobile number").fill(phone);
    const from = apiLogMark();
    await shopper.getByRole("button", { name: "Send me a code" }).click();
    await expect(shopper.getByRole("heading", { name: "Enter the code" })).toBeVisible();
    await shopper.getByLabel("Code").fill(await smsCodeAfter(from, phone));
    await shopper.getByRole("button", { name: "Sign in" }).click();
    await shopper.waitForLoadState("networkidle");
    await shopper.goto(`/p/${product.slug}`);
    const choose = shopper.getByRole("heading", { name: "Choose your shop" });
    if (await choose.isVisible().catch(() => false))
      await shopper.getByRole("button").filter({ hasText: SOMETHING }).first().click();
    await shopper
      .getByRole("button", { name: `Add ${name} to the cart` })
      .first()
      .click();

    await shopper.goto("/checkout");
    await shopper.getByRole("radio", { name: COURIER_CHOICE }).check({ timeout: FIRST_LOAD_MS });
    await shopper.getByLabel("House and road").fill("House 3, Jhawtola");
    await shopper.locator("#address-map").click();
    await shopper.keyboard.type("Sat");
    await shopper.getByRole("option", { name: "Satmatha, Bogura" }).click();
    await expect(shopper.getByText("Not by courier")).toBeVisible({ timeout: ROUND_TRIP_MS });
    await expect(shopper.getByRole("button", { name: "Place order" })).toBeDisabled();
    await shopper.getByRole("button", { name: "Deliver it home instead" }).click();
    await expect(shopper.getByRole("radio", { name: DELIVERY_CHOICE })).toBeChecked();
  } finally {
    await shopperContext.close();
    await api.put("/settings/online.couriers", { value: [], branchId });
  }
});
