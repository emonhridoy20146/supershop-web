import { expect, test } from "@playwright/test";
import { productWithStock, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Task 6.E10 on the D-156 API (CLD-01…03): a chiller is registered and read by hand; a warm
 * reading opens a deviation, which is acknowledged, cannot be resolved while the chiller is still
 * warm, and is resolved once a reading is back in range. An order with chilled goods is refused at
 * dispatch until its cool box is checked; the check is recorded from the refusal on the order page
 * and the rider sends it out. The chiller is taken out of use at the end.
 */
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");

test("chiller log, deviation resolved, cool-box check before a cold order leaves", async ({
  page,
}) => {
  requirePassword();
  test.setTimeout(300_000);
  await signIn(page);
  const { api, name, variantId, branchId } = await productWithStock(page, { online: true });
  if (!branchId) throw new Error("The owner has no branch");
  const me = await api.get<{
    user: { id: string };
    branches: { id: string; code: string; name: string }[];
  }>("/auth/me");
  const branch = me.branches.find((entry) => entry.id === branchId);
  if (!branch) throw new Error("No branch");
  // Chillers an earlier failed run left in use go out of use first.
  const leftovers = await api.get<{ id: string; name: string }[]>(
    "/cold-chain/units?active=true&q=Dairy%20chiller&pageSize=100",
  );
  for (const unit of leftovers.filter((entry) => /^Dairy chiller [0-9A-Z]{6}$/.test(entry.name)))
    await api.patch(`/cold-chain/units/${unit.id}`, { isActive: false });
  const stamp = Date.now().toString(36).toUpperCase().slice(-6);
  const code = `CH-${stamp}`;

  // CLD-01: the kind fills in the usual range.
  await page.goto("/cold-chain/units/new");
  await page.locator("#unit-branch").click();
  await page.getByRole("option", { name: `${branch.code} · ${branch.name}` }).click();
  await page.locator("#unit-kind").click();
  await page.getByRole("option", { name: "Chiller", exact: true }).click();
  await expect(page.locator("#unit-max")).not.toHaveValue("");
  await page.locator("#unit-min").fill("0");
  await page.locator("#unit-max").fill("5");
  await page.locator("#unit-code").fill(code);
  await page.locator("#unit-name").fill(`Dairy chiller ${stamp}`);
  await page.locator("#unit-location").fill("Dairy aisle");
  await page.getByRole("button", { name: "Add unit" }).click();
  await expect(page).toHaveURL(/\/cold-chain\/units\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  const unitUrl = page.url();
  await expect(page.getByText("No readings yet").first()).toBeVisible();

  const logReading = async (value: string) => {
    await page.getByRole("button", { name: "Log a reading" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.locator("#reading-temperature").fill(value);
    await dialog.getByRole("button", { name: "Log reading" }).click();
    await expect(dialog).toBeHidden();
  };
  await logReading("3.5");
  await expect(page.getByText("In range").first()).toBeVisible();
  await expect(page.getByRole("table", { name: "Readings" })).toContainText("3.5 °C");

  // CLD-02: a warm reading opens a deviation at once.
  await page.getByRole("button", { name: "Log a reading" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("#reading-temperature").fill("12");
  await expect(dialog.getByText("Outside the safe range")).toBeVisible();
  await dialog.getByRole("button", { name: "Log reading" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Out of range").first()).toBeVisible();

  await page.goto("/cold-chain/deviations");
  await expect(page.getByRole("table", { name: "Deviations" })).toContainText(code);
  const deviations = await api.get<{ id: string; number: string; unit: { code: string } }[]>(
    "/cold-chain/deviations?status=unresolved&pageSize=100",
  );
  const deviation = deviations.find((entry) => entry.unit.code === code);
  if (!deviation) throw new Error("No deviation opened");
  await page.goto(`/cold-chain/deviations/${deviation.id}`);
  await expect(page.getByText("Still out of range")).toBeVisible();
  await expect(page.getByText("Critical").first()).toBeVisible();
  await page.getByRole("button", { name: "Acknowledge" }).click();
  await page.getByRole("dialog").locator("#ack-note").fill("Door was left open; closed it.");
  await page.getByRole("dialog").getByRole("button", { name: "Acknowledge" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByText("Being handled").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Resolve" })).toHaveCount(0);

  // Back in range, it can be resolved with what was done.
  await page.goto(unitUrl);
  await logReading("4");
  await page.goto(`/cold-chain/deviations/${deviation.id}`);
  await page.getByRole("button", { name: "Resolve" }).click();
  const resolve = page.getByRole("dialog");
  await resolve.locator("#resolve-action").fill("Closed the door and checked the seal.");
  await resolve.locator("#resolve-cause").fill("Door left open during restocking");
  await resolve.locator("#resolve-product").click();
  await page.getByRole("option", { name: "Checked and sold first" }).click();
  await resolve.getByRole("button", { name: "Resolve" }).click();
  await expect(resolve).toBeHidden();
  await expect(page.getByText("Resolved").first()).toBeVisible();
  await expect(
    page.getByText("Closed the door and checked the seal.", { exact: true }),
  ).toBeVisible();

  // The day's log sheet shows all three readings.
  await page.goto(unitUrl);
  const sheet = page.getByRole("table", { name: "Readings" });
  await expect(sheet).toContainText("12.0 °C (too warm)");
  await expect(sheet).toContainText("4.0 °C");
  await expect(page.getByRole("list", { name: "Deviations this day" })).toContainText(
    deviation.number,
  );

  // CLD-03: a chilled order cannot leave without a cool-box check.
  const [product] = await api.get<{ id: string }[]>(
    `/products?q=${encodeURIComponent(name)}&pageSize=1`,
  );
  if (!product) throw new Error("No product");
  await api.patch(`/products/${product.id}`, { storageCondition: "chilled" });
  await api.put(`/settings/online.enabled`, { value: true, branchId });
  await api.put(`/settings/online.riderCashLimitPaisa`, { value: 0, branchId });
  const area = `E2E cold ${Date.now()}`;
  await api.post("/delivery-zones", {
    id: uuidv7(),
    branchId,
    name: area,
    areas: [area],
    postcodes: [],
    feePaisa: 3000,
    minOrderPaisa: 0,
  });
  const order = await api.post<{
    id: string;
    number: string;
    items: { id: string; qtyMilli: number }[];
  }>("/orders", {
    id: uuidv7(),
    branchId,
    source: "phone",
    customer: { phone: `01733${String(Date.now()).slice(-6)}`, name: "E2E Cold" },
    fulfilment: "delivery",
    speed: "next_day",
    address: { line: "House 4", area },
    paymentMethod: "cod",
    lines: [{ variantId, qtyMilli: 1000 }],
  });
  await api.post(`/orders/${order.id}/confirm`, {});
  await api.post(`/orders/${order.id}/start-picking`, {});
  await api.post(`/orders/${order.id}/pick`, {
    lines: order.items.map((item) => ({ itemId: item.id, pickedMilli: item.qtyMilli })),
  });
  await api.post(`/orders/${order.id}/pack`, {});
  await api.post(`/orders/${order.id}/assign`, { userId: me.user.id });

  await page.goto(`/online-orders/${order.id}`);
  const panel = page.getByRole("region", { name: "Cool-box check" });
  await expect(panel).toContainText("Check before it leaves");
  await expect(panel).toContainText(name);
  await page.getByRole("button", { name: "Out for delivery" }).click();
  // The refusal opens the check form.
  const check = page.getByRole("dialog");
  await expect(check.getByRole("heading", { name: "Check the cool box" })).toBeVisible();
  await check.locator("#check-temperature").fill("3");
  await check.locator("#check-packs").fill("4");
  await check.getByRole("button", { name: "Record check" }).click();
  await expect(check).toBeHidden();
  await expect(panel).toContainText("Ready to go");

  // The rider sends it out.
  await page.goto("/online-orders/deliveries");
  const card = page.getByRole("listitem").filter({ hasText: order.number });
  await expect(card.getByText("Ready to go")).toBeVisible();
  await card.getByRole("button", { name: "Leaving now" }).click();
  await expect(card.getByRole("button", { name: "Delivered" })).toBeVisible();

  await page.goto("/cold-chain/dispatch-checks");
  await expect(page.getByRole("table", { name: "Cool-box checks" })).toContainText(order.number);
  await page.goto("/cold-chain");
  await expect(page.getByRole("list", { name: "Units now" })).toContainText(code);

  // Leave the shared database tidy: the chiller goes out of use.
  await page.goto(unitUrl);
  const retire = page.getByRole("button", { name: "Take out of use", exact: true });
  if (await retire.isVisible()) await retire.click();
  else {
    await page.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Take out of use" }).click();
  }
  await expect(page.getByText("Not in use").first()).toBeVisible();
});
