import { expect, test } from "@playwright/test";
import {
  apiLogMark,
  doorCodeAfter,
  openCounter,
  PIXEL_PNG,
  productWithStock,
  requirePassword,
  signIn,
  uuidv7,
} from "./helpers";

/**
 * Task 5.10: an online order from taking it to the door (ONL-05…08). A phone order for home
 * delivery is placed, confirmed, picked, packed (which makes the sale), given to a rider, sent out
 * and delivered with the cash collected. The customer's own checkout needs the SMS sign-in code,
 * so the order is taken by phone here; the storefront spec covers the shopper's side.
 */
test("an online order is picked, packed, sent out and delivered with cash", async ({ page }) => {
  requirePassword();
  test.setTimeout(240_000);
  await signIn(page);
  const { api, name, barcode, branchId } = await productWithStock(page, { online: true });
  if (!branchId) throw new Error("The owner has no branch");

  // The branch takes online orders and delivers to the test area.
  const area = `E2E area ${Date.now()}`;
  await api.put(`/settings/online.enabled`, { value: true, branchId });
  await api.post("/delivery-zones", {
    id: uuidv7(),
    branchId,
    name: area,
    areas: [area],
    postcodes: [],
    feePaisa: 3000,
    minOrderPaisa: 0,
  });

  // Taken by phone for a new caller.
  await page.goto("/online-orders/new");
  await expect(page.getByRole("heading", { name: "Phone order" })).toBeVisible({ timeout: 60_000 });
  const phone = `01788${String(Date.now()).slice(-6)}`;
  await page.getByLabel("Mobile number").fill(phone);
  await page.getByLabel("Name", { exact: true }).fill("E2E Caller");
  await page.locator("#order-add").click();
  await page.keyboard.type(barcode);
  await page.getByRole("option", { name: new RegExp(name) }).click();
  await expect(page.getByRole("list", { name: "Order lines" })).toContainText(name);
  await page.getByLabel("House and road").fill("House 7, Road 2");
  await page.getByLabel("Area").fill(area);
  // A branch with delivery times needs one chosen; take the first open one.
  await page.locator("#order-slot").click();
  const slots = page.getByRole("option").filter({ hasNotText: "As soon as ready" });
  if ((await slots.count()) > 0) await slots.first().click();
  else await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Place the order" }).click();
  await expect(page).toHaveURL(/\/online-orders\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  const heading = page.getByRole("heading", { name: /^Order ORD-/ });
  await expect(heading).toBeVisible();
  const number = ((await heading.textContent()) ?? "").replace(/^Order /, "");

  const step = (label: string) =>
    page.getByRole("button", { name: label, exact: true }).first().click();
  const status = (text: string) =>
    expect(page.getByRole("main").getByText(text, { exact: true }).first()).toBeVisible();

  await step("Confirm");
  await status("Confirmed");
  await step("Start picking");
  await expect(page.getByRole("heading", { name: "Pick the order" })).toBeVisible();

  // Picked in full: one piece of the one line.
  await page.getByLabel("Taken").fill("1");
  await page.getByRole("button", { name: "Save picking" }).last().click();
  await expect(page.getByText("Picking saved")).toBeVisible();
  await page.getByRole("button", { name: "Pack (makes the sale)" }).last().click();
  await expect(page.getByText(/^Packed; sale \S+ made$/)).toBeVisible();
  await status("Packed");

  // The owner may deliver, so the owner is the rider here.
  await step("Assign a rider");
  const dialog = page.getByRole("dialog");
  await dialog.locator("#rider").click();
  await page.getByRole("option").first().click();
  await dialog.getByRole("button", { name: "Assign" }).click();
  await expect(dialog).toBeHidden();
  const sent = apiLogMark();
  await step("Out for delivery");
  await status("Out for delivery");
  // ONL-15: the customer got a door code by SMS with the tracking link.
  const code = await doorCodeAfter(sent, phone);

  // ৳60 for the soap and ৳30 delivery, collected in cash; a wrong amount is refused first.
  await step("Mark delivered");
  await page.getByLabel("Cash taken").fill("80");
  await dialog.getByRole("button", { name: "Delivered" }).click();
  await expect(dialog).toContainText("৳90.00");
  await page.getByLabel("Cash taken").fill("90");
  // A wrong code counts against the five tries; the customer's code is taken.
  await dialog.getByLabel("Customer's code").fill(code === "0000" ? "1111" : "0000");
  await dialog.getByRole("button", { name: "Delivered" }).click();
  await expect(dialog.locator("#deliver-code-error")).toHaveText(
    "That is not the customer's code. 4 tries left.",
  );
  await dialog.getByLabel("Customer's code").fill(code);
  await dialog.getByRole("button", { name: "Delivered" }).click();
  await expect(dialog).toBeHidden();
  await status("Delivered");

  // The board lists it among the delivered orders.
  await page.goto("/online-orders?status=delivered");
  await expect(page.getByText(number).filter({ visible: true }).first()).toBeVisible({
    timeout: 30_000,
  });
});

/**
 * 5.E3 (ONL-31, ONL-32): the customer refuses part of the order at the door, the cash due is
 * worked out again, and the rider's cash is counted into the drawer with the difference shown.
 */
test("goods refused at the door lower the cash, and the rider's cash is counted in", async ({
  page,
}) => {
  requirePassword();
  test.setTimeout(240_000);
  await signIn(page);
  const { api, name, variantId, branchId } = await productWithStock(page, { online: true });
  if (!branchId) throw new Error("The owner has no branch");
  const me = await api.get<{ user: { id: string; name: string } }>("/auth/me");
  const area = `E2E door ${Date.now()}`;
  await api.put(`/settings/online.enabled`, { value: true, branchId });
  // No cash limit, so earlier test runs do not stop this rider (ONL-32).
  await api.put(`/settings/online.riderCashLimitPaisa`, { value: 0, branchId });
  await api.post("/delivery-zones", {
    id: uuidv7(),
    branchId,
    name: area,
    areas: [area],
    postcodes: [],
    feePaisa: 3000,
    minOrderPaisa: 0,
  });

  // Two soaps out with the owner as the rider: ৳120 and ৳30 delivery.
  const order = await api.post<{
    id: string;
    number: string;
    items: { id: string; qtyMilli: number }[];
  }>("/orders", {
    id: uuidv7(),
    branchId,
    source: "phone",
    customer: { phone: `01722${String(Date.now()).slice(-6)}`, name: "E2E Door" },
    fulfilment: "delivery",
    // Next day takes no slot, whatever slots the branch has.
    speed: "next_day",
    address: { line: "House 9", area },
    paymentMethod: "cod",
    lines: [{ variantId, qtyMilli: 2000 }],
  });
  await api.post(`/orders/${order.id}/confirm`, {});
  await api.post(`/orders/${order.id}/start-picking`, {});
  await api.post(`/orders/${order.id}/pick`, {
    lines: order.items.map((item) => ({ itemId: item.id, pickedMilli: item.qtyMilli })),
  });
  await api.post(`/orders/${order.id}/pack`, {});
  await api.post(`/orders/${order.id}/assign`, { userId: me.user.id });
  await api.post(`/orders/${order.id}/dispatch`, {});

  // At the door the customer keeps one soap.
  await page.goto("/online-orders/deliveries");
  const card = page.getByRole("listitem").filter({ hasText: order.number });
  await card.getByRole("button", { name: "Delivered" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("৳150.00");
  await dialog.getByText("The customer did not take everything").click();
  await dialog.getByLabel(`Refused of ${name}`).fill("1");
  // ONL-15: the customer is away from the phone; a photo of the handover proves it.
  await dialog.locator('input[type="file"]').setInputFiles({
    name: "handover.png",
    mimeType: "image/png",
    buffer: PIXEL_PNG,
  });
  await expect(dialog.getByText("Photo ready")).toBeVisible();
  await dialog.getByRole("button", { name: "Delivered" }).click();
  // The API works out the new amount; the dialog fills it in for a second press.
  await expect(dialog.getByText("Cash due worked out again")).toBeVisible();
  await expect(dialog).toContainText("collect ৳90.00");
  await dialog.getByRole("button", { name: "Delivered" }).click();
  await expect(dialog).toBeHidden();
  const delivered = await api.get<{
    status: string;
    codCollectedPaisa: number;
    rejectedPaisa: number;
  }>(`/orders/${order.id}`);
  expect(delivered).toMatchObject({
    status: "delivered",
    codCollectedPaisa: 9000,
    rejectedPaisa: 6000,
  });

  // The owner hands their cash in with ৳10 less than the orders took.
  await openCounter(page);
  await page.goto("/online-orders/cod");
  await page.getByRole("button", { name: `Take ${me.user.name}'s cash` }).click();
  const took = await page.getByText("The orders took").locator("xpath=..").innerText();
  const expected = Number((/৳([\d,]+\.\d\d)/.exec(took)?.[1] ?? "0").replace(/,/g, ""));
  await page.getByLabel("Cash counted").fill(String(expected - 10));
  await expect(page.getByText("Short ৳10.00").first()).toBeVisible();
  await page.getByRole("button", { name: /in my drawer$/ }).click();
  await expect(page.getByText(`Handed in for ${me.user.name}`)).toBeVisible();
  await expect(page.getByRole("main")).toContainText("Short ৳10.00");
});

/**
 * Task 7.19 on 7.10 (ONL-15, D-172): the proof a rider needs is picked from its four choices on
 * the rules page, and the API keeps exactly that value.
 */
test("the proof of delivery is chosen on the rules page", async ({ page, isMobile }) => {
  test.skip(isMobile, "A settings change; once is enough");
  requirePassword();
  await signIn(page);
  const { api } = await productWithStock(page);
  try {
    await page.goto("/settings/rules");
    const proof = page
      .getByRole("listitem")
      .filter({ has: page.getByText("Proof of delivery", { exact: true }) });
    await proof.locator("#setting-online-deliveryProof").click();
    await expect(page.getByRole("option")).toHaveText([
      "The customer's code or a doorstep photo",
      "The customer's code",
      "A doorstep photo",
      "No proof",
    ]);
    await page.getByRole("option", { name: "A doorstep photo", exact: true }).click();
    await proof.getByRole("button", { name: "Save" }).click();
    await expect(proof.getByRole("button", { name: "Save" })).toBeDisabled();
    // The button is disabled while saving too, so wait for the stored value itself.
    await expect
      .poll(async () => {
        const saved = await api.get<{ key: string; value: unknown }[]>("/settings");
        return saved.find((setting) => setting.key === "online.deliveryProof")?.value;
      })
      .toBe("photo");
  } finally {
    await api.put("/settings/online.deliveryProof", { value: "otp_or_photo" });
  }
});
